require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const path = require('path');

const { connectMongo, isMongoConnected } = require('./db/mongoose');

const authRoutes = require('./routes/auth');
const organizationsRoutes = require('./routes/organizations');
const dashboardRoutes = require('./routes/dashboard');
const applicationsRoutes = require('./routes/applications');
const settingsRoutes = require('./routes/settings');

const app = express();

const PORT = Number(process.env.PORT) || 5052;

app.use(cors({ origin: ['http://localhost:5175', 'http://localhost:5176'] }));
app.use(express.json({ limit: '1mb' }));

app.use('/api/auth', authRoutes);
app.use('/api/organizations', organizationsRoutes);
app.use('/api/admin/dashboard', dashboardRoutes);
app.use('/api/admin/applications', applicationsRoutes);
app.use('/api/admin/settings', settingsRoutes);

app.get('/api/health', (req, res) => {
  const mongoConnected = isMongoConnected();
  res.status(mongoConnected ? 200 : 503).json({
    success: mongoConnected,
    service: 'NEXORA Admin API',
    status: mongoConnected ? 'healthy' : 'database_disconnected',
    mongo: mongoConnected,
    timestamp: new Date().toISOString(),
  });
});

async function startServer() {
  try {
    const uri = process.env.MONGODB_URI;

    if (!uri) {
      throw new Error('MONGODB_URI is missing. Configure it in administration/backend/.env.');
    }

    console.log('[nexora-admin] Connecting to MongoDB Atlas...');
    await connectMongo(uri);
    console.log('[nexora-admin] MongoDB connected successfully.');

    const server = app.listen(PORT, () => {
      console.log('----------------------------------------');
      console.log('[nexora-admin] Admin Backend started successfully.');
      console.log(`[nexora-admin] API: http://localhost:${PORT}`);
      console.log(`[nexora-admin] Health: http://localhost:${PORT}/api/health`);
      console.log('[nexora-admin] MongoDB: Connected');
      console.log('----------------------------------------');
    });

    async function shutdown(signal) {
      console.log(`[nexora-admin] ${signal} received. Shutting down...`);
      server.close(async () => {
        try {
          const mongoose = require('mongoose');
          await mongoose.disconnect();
          console.log('[nexora-admin] MongoDB disconnected.');
          process.exit(0);
        } catch (err) {
          console.error('[nexora-admin] Shutdown error:', err.message);
          process.exit(1);
        }
      });
    }

    process.once('SIGINT', () => shutdown('SIGINT'));
    process.once('SIGTERM', () => shutdown('SIGTERM'));

  } catch (err) {
    console.error('[nexora-admin] Backend startup failed:', err.message);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = app;