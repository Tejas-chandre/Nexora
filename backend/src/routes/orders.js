const express = require('express');
const mongoose = require('mongoose');
const PurchaseOrder = require('../models/PurchaseOrder');
const Part = require('../models/Part');
const Reservation = require('../models/Reservation');
const User = require('../models/User');
const { requireUser } = require('./auth');
const { notify } = require('../services/notify');
const { claimPartStock, releasePartStock } = require('../services/marketplaceStock');

const router = express.Router();
const ORDER_REQUEST_MS = 48 * 60 * 60 * 1000;
const PURCHASE_HOLD_MS = 2 * 60 * 60 * 1000;

router.use((req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});
router.param('id', (req, res, next, id) => {
  if (!mongoose.isValidObjectId(id)) return res.status(400).json({ error: 'Invalid purchase order ID' });
  next();
});

function publicUser(user) {
  if (!user) return null;
  return {
    id: String(user._id),
    org_name: user.org_name,
    org_type: user.org_type,
    city: user.city || '',
    area: user.area || '',
  };
}

async function serializeOrders(orders) {
  const partIds = [...new Set(orders.map((order) => String(order.part_id)))];
  const userIds = [...new Set(orders.flatMap((order) => [
    String(order.buyer_org_id),
    String(order.supplier_org_id),
  ]))];
  const [parts, users] = await Promise.all([
    Part.find({ _id: { $in: partIds } }).select('name part_no brand photo category').lean(),
    User.find({ _id: { $in: userIds } }).select('org_name org_type city area').lean(),
  ]);
  const partById = Object.fromEntries(parts.map((part) => [String(part._id), part]));
  const userById = Object.fromEntries(users.map((user) => [String(user._id), user]));

  return orders.map((order) => {
    const item = order.toJSON ? order.toJSON() : order;
    const part = partById[String(order.part_id)];
    const buyer = userById[String(order.buyer_org_id)];
    const supplier = userById[String(order.supplier_org_id)];
    return {
      ...item,
      id: item.id || String(order._id),
      part: part ? { ...part, id: String(part._id) } : null,
      buyer: publicUser(buyer),
      supplier: publicUser(supplier),
    };
  });
}

async function getOrders(filter) {
  const limit = Math.min(parseInt(filter.limit, 10) || 100, 500);
  const skip = Math.max(parseInt(filter.skip, 10) || 0, 0);
  const query = { ...filter.query };
  if (filter.status) query.status = filter.status;
  const docs = await PurchaseOrder.find(query)
    .sort({ created_at: -1 })
    .skip(skip)
    .limit(limit);
  return serializeOrders(docs);
}

router.get('/mine', requireUser, async (req, res) => {
  try {
    const user = req.user._id;
    const orders = await getOrders({
      query: { $or: [{ buyer_org_id: user }, { supplier_org_id: user }] },
      status: req.query.status,
      limit: req.query.limit,
      skip: req.query.skip,
    });
    res.json({
      orders: orders.map((order) => ({
        ...order,
        role: String(order.buyer_org_id) === String(user) ? 'buyer' : 'supplier',
      })),
    });
  } catch (err) {
    console.error('[orders/mine]', err);
    res.status(500).json({ error: 'Could not load purchase orders.' });
  }
});

router.get('/incoming', requireUser, async (req, res) => {
  try {
    const orders = await getOrders({
      query: { supplier_org_id: req.user._id },
      status: req.query.status,
      limit: req.query.limit,
      skip: req.query.skip,
    });
    res.json({
      orders: orders.map((order) => ({ ...order, role: 'supplier' })),
    });
  } catch (err) {
    console.error('[orders/incoming]', err);
    res.status(500).json({ error: 'Could not load incoming purchase orders.' });
  }
});

router.post('/', requireUser, async (req, res) => {
  try {
    const user = req.user;
    const body = req.body || {};
    if (!mongoose.isValidObjectId(body.part_id)) {
      return res.status(400).json({ error: 'A valid part_id is required' });
    }
    const part = await Part.findById(body.part_id);
    if (!part || part.is_public === false || part.status !== 'available') {
      return res.status(404).json({ error: 'Public listing is not available' });
    }
    if (String(part.owner_id) === String(user._id)) {
      return res.status(403).json({ error: 'You cannot purchase your own listing' });
    }

    const quantity = Number(body.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) {
      return res.status(400).json({ error: 'Quantity must be a whole number greater than 0' });
    }
    const trackedQty = !part.qty_unknown && part.qty != null;
    if (trackedQty && quantity > part.qty) {
      return res.status(409).json({ error: 'Not enough available stock', available_qty: part.qty });
    }
    if (part.price == null || !Number.isFinite(Number(part.price)) || Number(part.price) < 0) {
      return res.status(409).json({ error: 'The seller has not set a purchase price' });
    }
    const totalPrice = Number(part.price) * quantity;
    if (!Number.isFinite(totalPrice)) {
      return res.status(400).json({ error: 'Purchase total is outside the supported range' });
    }

    const duplicate = await PurchaseOrder.findOne({
      part_id: part._id,
      buyer_org_id: user._id,
      status: 'pending',
    }).lean();
    if (duplicate) return res.status(409).json({ error: 'You already have a pending purchase request for this listing' });

    const now = new Date();
    const order = await PurchaseOrder.create({
      part_id: part._id,
      buyer_org_id: user._id,
      supplier_org_id: part.owner_id,
      quantity,
      unit_price: Number(part.price),
      total_price: totalPrice,
      status: 'pending',
      payment_status: 'pending',
      notes: String(body.notes || '').trim().slice(0, 500),
      created_at: now,
      updated_at: now,
      expires_at: new Date(now.getTime() + ORDER_REQUEST_MS),
    });

    await notify(part.owner_id, 'purchase_requested', {
      actorOrgId: user._id,
      title: `Purchase request for ${part.name}`,
      message: `${user.org_name || 'A buyer'} requested ${quantity} × ${part.name}. Review it in Inventory.`,
      purchaseOrderId: order._id,
      dedupeKey: `purchase-requested:${order._id}`,
    });
    res.status(201).json({ ok: true, order: (await serializeOrders([order]))[0] });
  } catch (err) {
    console.error('[orders/create]', err);
    res.status(500).json({ error: 'Could not create purchase request.' });
  }
});

router.post('/:id/confirm', requireUser, async (req, res) => {
  try {
    const user = req.user._id;
    const order = await PurchaseOrder.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Purchase order not found' });
    if (String(order.supplier_org_id) !== String(user)) {
      return res.status(403).json({ error: 'Only the supplier can confirm this purchase request' });
    }
    if (order.status !== 'pending') {
      return res.status(409).json({ error: `Purchase request is already ${order.status}` });
    }
    const now = new Date();
    if (order.expires_at <= now) {
      await PurchaseOrder.updateOne(
        { _id: order._id, status: 'pending' },
        { $set: { status: 'expired', updated_at: now } }
      );
      return res.status(409).json({ error: 'Purchase request has expired' });
    }

    const part = await Part.findById(order.part_id);
    if (
      !part ||
      String(part.owner_id) !== String(user) ||
      part.is_public === false ||
      part.status !== 'available'
    ) {
      return res.status(409).json({ error: 'The listing is no longer available' });
    }
    const claimed = await claimPartStock(Part, part, order.quantity);
    if (!claimed) return res.status(409).json({ error: 'There is not enough available stock' });
    if (claimed.qty != null && !claimed.qty_unknown && claimed.qty <= 0) {
      await Part.updateOne(
        { _id: claimed._id, qty: { $lte: 0 }, status: 'available' },
        { $set: { status: 'reserved' } }
      );
    }

    const confirmed = await PurchaseOrder.findOneAndUpdate(
      {
        _id: order._id,
        supplier_org_id: user,
        status: 'pending',
        expires_at: { $gt: now },
      },
      {
        $set: {
          status: 'confirmed',
          updated_at: now,
          expires_at: new Date(now.getTime() + PURCHASE_HOLD_MS),
        },
      },
      { new: true }
    );
    if (!confirmed) {
      await releasePartStock(Part, Reservation, part._id, order.quantity);
      return res.status(409).json({ error: 'Purchase request was already updated' });
    }

    await notify(confirmed.buyer_org_id, 'purchase_confirmed', {
      actorOrgId: user,
      title: 'Purchase request accepted',
      message: `${part.name} × ${confirmed.quantity} was accepted. Payment is still pending; no payment was processed.`,
      purchaseOrderId: confirmed._id,
      dedupeKey: `purchase-confirmed:${confirmed._id}`,
    });
    res.json({
      ok: true,
      order: (await serializeOrders([confirmed]))[0],
      payment_status: 'pending',
    });
  } catch (err) {
    console.error('[orders/confirm]', err);
    res.status(500).json({ error: 'Could not confirm purchase request.' });
  }
});

router.post('/:id/reject', requireUser, async (req, res) => {
  try {
    const user = req.user._id;
    const pending = await PurchaseOrder.findById(req.params.id);
    if (!pending) return res.status(404).json({ error: 'Purchase order not found' });
    if (String(pending.supplier_org_id) !== String(user)) {
      return res.status(403).json({ error: 'Only the supplier can reject this purchase request' });
    }
    if (pending.status !== 'pending') {
      return res.status(409).json({ error: `Purchase request is already ${pending.status}` });
    }
    const now = new Date();
    if (pending.expires_at <= now) {
      await PurchaseOrder.updateOne(
        { _id: pending._id, status: 'pending' },
        { $set: { status: 'expired', updated_at: now } }
      );
      return res.status(409).json({ error: 'Purchase request has expired' });
    }
    const rejected = await PurchaseOrder.findOneAndUpdate(
      { _id: req.params.id, supplier_org_id: user, status: 'pending' },
      { $set: { status: 'rejected', updated_at: now } },
      { new: true }
    );
    if (!rejected) {
      return res.status(409).json({ error: 'Purchase request was already updated' });
    }
    await notify(rejected.buyer_org_id, 'purchase_rejected', {
      actorOrgId: user,
      title: 'Purchase request declined',
      message: 'The seller declined your purchase request.',
      purchaseOrderId: rejected._id,
      dedupeKey: `purchase-rejected:${rejected._id}`,
    });
    res.json({ ok: true, order: (await serializeOrders([rejected]))[0] });
  } catch (err) {
    console.error('[orders/reject]', err);
    res.status(500).json({ error: 'Could not reject purchase request.' });
  }
});

router.post('/:id/cancel', requireUser, async (req, res) => {
  try {
    const user = req.user._id;
    const order = await PurchaseOrder.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Purchase order not found' });
    if (String(order.buyer_org_id) !== String(user)) {
      return res.status(403).json({ error: 'Only the buyer can cancel this purchase request' });
    }
    if (!['pending', 'confirmed'].includes(order.status)) {
      return res.status(409).json({ error: `Purchase request is already ${order.status}` });
    }
    const previousStatus = order.status;
    const cancelled = await PurchaseOrder.findOneAndUpdate(
      { _id: order._id, buyer_org_id: user, status: previousStatus },
      { $set: { status: 'cancelled', updated_at: new Date() } },
      { new: true }
    );
    if (!cancelled) return res.status(409).json({ error: 'Purchase request was already updated' });

    if (previousStatus === 'confirmed') {
      await releasePartStock(Part, Reservation, order.part_id, order.quantity);
    }
    await notify(order.supplier_org_id, 'purchase_cancelled', {
      actorOrgId: user,
      title: 'Purchase request cancelled',
      message: 'The buyer cancelled the purchase request.',
      purchaseOrderId: order._id,
      dedupeKey: `purchase-cancelled:${order._id}`,
    });
    res.json({ ok: true, order: (await serializeOrders([cancelled]))[0] });
  } catch (err) {
    console.error('[orders/cancel]', err);
    res.status(500).json({ error: 'Could not cancel purchase request.' });
  }
});

module.exports = { router };
