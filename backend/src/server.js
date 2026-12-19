
require('dotenv').config({
  path: require('path').join(__dirname, '..', '.env'),
});
// Use Google DNS for MongoDB Atlas SRV lookups in local development.
if (process.env.NODE_ENV !== 'production') {
  require('node:dns').setServers(['8.8.8.8', '8.8.4.4']);
}

const express = require('express');
const cors = require('cors');
const path = require('path');

const {
  connectMongo,
  isMongoConnected,
} = require('./db/mongoose');

const { router: authRouter } = require('./routes/auth');
const { router: partsRouter } = require('./routes/parts');
const { router: requestsRouter } = require('./routes/requests');
const { router: adminRouter } = require('./routes/admin');
const { router: chatRouter } = require('./routes/chat');
const { router: offersRouter } = require('./routes/offers');
const { router: notificationsRouter } = require('./routes/notifications');
const { router: reservationsRouter } = require('./routes/reservations');
const { router: transactionsRouter } = require('./routes/transactions');
const { router: ordersRouter } = require('./routes/orders');

const app = express();

const PORT = Number(process.env.PORT) || 5051;

app.disable('x-powered-by');

// --------------------------------------------------
// CORS CONFIGURATION
// --------------------------------------------------

const allowedOrigins = (
  process.env.CORS_ORIGINS || 'http://localhost:5174'
)
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      // Allow requests without an Origin header
      // (for example, local health checks).
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error('Origin not allowed by CORS'));
    },
    credentials: true,
  })
);

// --------------------------------------------------
// BODY PARSING
// --------------------------------------------------

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// --------------------------------------------------
// API RATE LIMITER (tiered, in-memory)
//
// Strict tier for auth endpoints (brute-force / OTP spam defense),
// generous tier for authenticated application traffic, health exempt.
// --------------------------------------------------

const hits = new Map();

const RATE_LIMIT_WINDOW = 60 * 1000;
const AUTH_STRICT_MAX = 10; // per 60s, per IP — login/register/OTP/reset
const API_MAX = 120; // per 60s, per IP — all other /api routes

const STRICT_AUTH_PATHS = [
  '/api/auth/register',
  '/api/auth/login',
  '/api/auth/verify/request',
  '/api/auth/verify/confirm',
  '/api/auth/password/forgot',
  '/api/auth/password/reset',
];

// Tier-prefixed keys keep strict-auth and app budgets independent.
function countHit(key, max, res) {
  const now = Date.now();

  let record = hits.get(key);

  if (!record || now - record.windowStart >= RATE_LIMIT_WINDOW) {
    record = { count: 0, windowStart: now };
  }

  record.count += 1;
  hits.set(key, record);

  if (record.count > max) {
    const retryAfter = Math.ceil(
      (record.windowStart + RATE_LIMIT_WINDOW - now) / 1000
    );

    res.setHeader('Retry-After', String(retryAfter));

    return res.status(429).json({
      success: false,
      retryAfter,
      error: `Rate limit reached. Please try again in ${retryAfter}s.`,
    });
  }

  return null;
}

app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const pathOnly = req.originalUrl.split('?')[0];

  // Health pings never consume rate budget.
  if (pathOnly === '/api/health') return next();

  const ip = req.ip || req.socket.remoteAddress;
  const strict = STRICT_AUTH_PATHS.includes(pathOnly);
  const key = `${strict ? 'auth' : 'api'}:${ip}`;
  const max = strict ? AUTH_STRICT_MAX : API_MAX;

  if (countHit(key, max, res)) return;

  next();
});

// Remove expired IP records periodically.
const rateLimitCleanup = setInterval(() => {
  const now = Date.now();

  for (const [key, record] of hits.entries()) {
    if (now - record.windowStart >= RATE_LIMIT_WINDOW) {
      hits.delete(key);
    }
  }
}, RATE_LIMIT_WINDOW);

rateLimitCleanup.unref();

// --------------------------------------------------
// STATIC UPLOADS
// --------------------------------------------------

app.use(
  '/uploads',
  express.static(path.join(__dirname, '..', 'uploads'), {
    maxAge: '7d',
    setHeaders(res) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'"
      );
    },
  })
);

// --------------------------------------------------
// HEALTH CHECK
// --------------------------------------------------

app.get('/api/health', (req, res) => {
  const mongoConnected = isMongoConnected();

  res.status(mongoConnected ? 200 : 503).json({
    success: mongoConnected,
    service: 'NEXORA API',
    status: mongoConnected ? 'healthy' : 'database_disconnected',
    mongo: mongoConnected,
    timestamp: new Date().toISOString(),
  });
});

// --------------------------------------------------
// API ROUTES
// --------------------------------------------------

app.use('/api/auth', authRouter);
app.use('/api/parts', partsRouter);
app.use('/api/requests', requestsRouter);
app.use('/api/admin', adminRouter);
app.use('/api/chat', chatRouter);
app.use('/api/offers', offersRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/reservations', reservationsRouter);
app.use('/api/transactions', transactionsRouter);
app.use('/api/orders', ordersRouter);

// --------------------------------------------------
// 404 HANDLER
// --------------------------------------------------

app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: 'API endpoint not found',
  });
});

// --------------------------------------------------
// GLOBAL ERROR HANDLER
// --------------------------------------------------

app.use((err, req, res, next) => {
  console.error('[nexora] Request error:', err.message);

  if (res.headersSent) {
    return next(err);
  }

  const status = err.status || 500;

  const safeMessage =
    status >= 500
      ? 'An internal server error occurred.'
      : err.message || 'Request failed';

  res.status(status).json({
    success: false,
    error: safeMessage,
  });
});

// --------------------------------------------------
// EXPIRED RESERVATION CLEANUP
// --------------------------------------------------

async function sweepExpired() {
  if (!isMongoConnected()) {
    return;
  }

  try {
    const Reservation = require('./models/Reservation');
    const Request = require('./models/Request');
    const Part = require('./models/Part');
    const Offer = require('./models/Offer');
    const PurchaseOrder = require('./models/PurchaseOrder');
    const { notify } = require('./services/notify');
    const { releasePartStock } = require('./services/marketplaceStock');

    const now = new Date();

    const expiredReservations = await Reservation.find({
      status: 'active',
      expires_at: { $lte: now },
    }).select('_id request_id part_id offer_id reserved_qty');
    const expiredRequests = await Reservation.find({
      status: 'pending',
      expires_at: { $lte: now },
    }).select('_id buyer_org_id supplier_org_id');

    for (const reservation of expiredRequests) {
      const result = await Reservation.updateOne(
        { _id: reservation._id, status: 'pending', expires_at: { $lte: now } },
        { $set: { status: 'expired', updated_at: now }, $unset: { active_key: 1 } }
      );
      if (result.modifiedCount === 0) continue;
      await notify(reservation.buyer_org_id, 'reservation_expired', {
        actorOrgId: reservation.supplier_org_id,
        title: 'Reservation request expired',
        message: 'The seller did not respond before the request expired.',
        reservationId: reservation._id,
        dedupeKey: `reservation-expired:${reservation._id}:buyer`,
      });
      await notify(reservation.supplier_org_id, 'reservation_expired', {
        actorOrgId: reservation.buyer_org_id,
        title: 'Reservation request expired',
        message: 'A pending reservation request expired.',
        reservationId: reservation._id,
        dedupeKey: `reservation-expired:${reservation._id}:supplier`,
      });
    }

    const expiredOrders = await PurchaseOrder.find({
      status: 'pending',
      expires_at: { $lte: now },
    }).select('_id buyer_org_id supplier_org_id');
    for (const order of expiredOrders) {
      const result = await PurchaseOrder.updateOne(
        { _id: order._id, status: 'pending', expires_at: { $lte: now } },
        { $set: { status: 'expired', updated_at: now } }
      );
      if (result.modifiedCount === 0) continue;
      await notify(order.buyer_org_id, 'purchase_expired', {
        actorOrgId: order.supplier_org_id,
        title: 'Purchase request expired',
        message: 'The seller did not respond before the request expired.',
        purchaseOrderId: order._id,
        dedupeKey: `purchase-expired:${order._id}:buyer`,
      });
      await notify(order.supplier_org_id, 'purchase_expired', {
        actorOrgId: order.buyer_org_id,
        title: 'Purchase request expired',
        message: 'A pending purchase request expired.',
        purchaseOrderId: order._id,
        dedupeKey: `purchase-expired:${order._id}:supplier`,
      });
    }

    const expiredConfirmedOrders = await PurchaseOrder.find({
      status: 'confirmed',
      payment_status: 'pending',
      expires_at: { $lte: now },
    }).select('_id part_id quantity buyer_org_id supplier_org_id');
    for (const order of expiredConfirmedOrders) {
      const result = await PurchaseOrder.updateOne(
        {
          _id: order._id,
          status: 'confirmed',
          payment_status: 'pending',
          expires_at: { $lte: now },
        },
        { $set: { status: 'expired', updated_at: now } }
      );
      if (result.modifiedCount === 0) continue;
      await releasePartStock(Part, Reservation, order.part_id, order.quantity);
      await notify(order.buyer_org_id, 'purchase_expired', {
        actorOrgId: order.supplier_org_id,
        title: 'Purchase hold expired',
        message: 'The payment-pending purchase hold expired and stock was released.',
        purchaseOrderId: order._id,
        dedupeKey: `purchase-hold-expired:${order._id}:buyer`,
      });
      await notify(order.supplier_org_id, 'purchase_expired', {
        actorOrgId: order.buyer_org_id,
        title: 'Purchase hold expired',
        message: 'The payment-pending purchase hold expired and stock was released.',
        purchaseOrderId: order._id,
        dedupeKey: `purchase-hold-expired:${order._id}:supplier`,
      });
    }

    for (const reservation of expiredReservations) {
      // Update only if the reservation is still active.
      const result = await Reservation.updateOne(
        {
          _id: reservation._id,
          status: 'active',
          expires_at: { $lte: now },
        },
        {
          $set: { status: 'expired', updated_at: now },
          $unset: { active_key: 1 },
        }
      );

      if (result.modifiedCount === 0) {
        continue;
      }

      await Request.updateOne(
        {
          _id: reservation.request_id,
          status: 'reserved',
        },
        {
          $set: { status: 'pending', reserved_part_id: null, reserved_at: null },
        }
      );

      if (reservation.offer_id) {
        await Offer.updateOne(
          { _id: reservation.offer_id, status: 'reserved' },
          { $set: { status: 'expired', updated_at: now } }
        );
      }

      const releasedQty =
        reservation.offer_id || !reservation.request_id
          ? Number(reservation.reserved_qty) || 0
          : 0;
      await releasePartStock(Part, Reservation, reservation.part_id, releasedQty);
    }

    if (expiredReservations.length > 0) {
      console.log(
        `[nexora] Processed ${expiredReservations.length} expired reservation(s).`
      );
    }
  } catch (err) {
    console.error('[nexora] Reservation cleanup failed:', err.message);
  }
}

// Run reservation cleanup every hour.
const reservationSweep = setInterval(sweepExpired, 60 * 60 * 1000);
reservationSweep.unref();

// --------------------------------------------------
// START SERVER
// --------------------------------------------------

async function startServer() {
  try {
    const uri = process.env.MONGODB_URI;

    if (!uri) {
      throw new Error(
        'MONGODB_URI is missing. Configure it in backend/.env.'
      );
    }

    console.log('[nexora] Connecting to MongoDB Atlas...');

    await connectMongo(uri);

    console.log('[nexora] MongoDB connected successfully.');

    // Process expired reservations during startup.
    await sweepExpired();

    const server = app.listen(PORT, () => {
      console.log('----------------------------------------');
      console.log('[nexora] Backend started successfully.');
      console.log(`[nexora] API: http://localhost:${PORT}`);
      console.log(`[nexora] Health: http://localhost:${PORT}/api/health`);
      console.log('[nexora] MongoDB: Connected');
      console.log('----------------------------------------');
    });

    // Graceful shutdown.
    async function shutdown(signal) {
      console.log(`[nexora] ${signal} received. Shutting down...`);

      server.close(async () => {
        try {
          const mongoose = require('mongoose');
          await mongoose.disconnect();
          console.log('[nexora] MongoDB disconnected.');
          process.exit(0);
        } catch (err) {
          console.error('[nexora] Shutdown error:', err.message);
          process.exit(1);
        }
      });
    }

    process.once('SIGINT', () => shutdown('SIGINT'));
    process.once('SIGTERM', () => shutdown('SIGTERM'));

  } catch (err) {
    console.error('[nexora] Backend startup failed:', err.message);
    process.exit(1);
  }
}

// --------------------------------------------------
// MODULE EXPORT
// --------------------------------------------------

if (require.main === module) {
  startServer();
}

module.exports = app;
