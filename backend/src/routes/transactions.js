const express = require('express');
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const { requireUser } = require('./auth');

const router = express.Router();

function publicUser(u) {
  if (!u) return null;
  const p = u.toJSON ? u.toJSON() : u;
  return { id: p.id || String(p._id), phone: p.phone, org_name: p.org_name, org_type: p.org_type, city: p.city, area: p.area };
}

function parseDate(v) {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function buildFilter(req, roleField) {
  const filter = { [roleField]: req.user._id, status: 'completed' };
  if (req.query.status && req.query.status !== 'completed') return null; // only completed exists
  if (req.query.q) {
    const rx = new RegExp(String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ part_name: rx }, { part_no: rx }, { reference: rx }];
  }
  const from = parseDate(req.query.from);
  const to = parseDate(req.query.to);
  if (from || to) {
    filter.completed_at = {};
    if (from) filter.completed_at.$gte = from;
    if (to) filter.completed_at.$lte = to;
  }
  return filter;
}

function withParties(tx) {
  const p = tx.toJSON ? tx.toJSON() : tx;
  return p;
}

async function attachParties(transactions, user) {
  const ids = [
    ...new Set(transactions.flatMap((t) => [String(t.buyer_org_id), String(t.supplier_org_id)])),
  ];
  const docs = ids.length ? await User.find({ _id: { $in: ids } }).lean() : [];
  const byId = Object.fromEntries(docs.map((u) => [String(u._id), u]));
  return transactions.map((t) => {
    const x = withParties(t);
    const buyer = String(t.buyer_org_id) === String(user) ? null : publicUser(byId[String(t.buyer_org_id)]);
    const supplier = String(t.supplier_org_id) === String(user) ? null : publicUser(byId[String(t.supplier_org_id)]);
    return { ...x, counterparty_role: buyer ? 'buyer' : 'supplier', counterparty: buyer || supplier };
  });
}

// GET /api/transactions — buyer view, with q / from / to / limit / skip.
router.get('/', requireUser, async (req, res) => {
  try {
    const filter = buildFilter(req, 'buyer_org_id');
    if (!filter) return res.json({ transactions: [], total: 0 });
    const limit = Math.min(parseInt(req.query.limit, 10) || 20, 100);
    const skip = Math.max(parseInt(req.query.skip, 10) || 0, 0);
    const [rows, total] = await Promise.all([
      Transaction.find(filter).sort({ completed_at: -1 }).skip(skip).limit(limit),
      Transaction.countDocuments(filter),
    ]);
    res.json({ transactions: await attachParties(rows, req.user._id), total, limit, skip });
  } catch (err) {
    console.error('[transactions/buyer]', err);
    res.status(500).json({ error: 'Could not load transactions.' });
  }
});

// GET /api/transactions/supplier — supplier view, same filters.
router.get('/supplier', requireUser, async (req, res) => {
  try {
    const filter = buildFilter(req, 'supplier_org_id');
    if (!filter) return res.json({ transactions: [], total: 0 });
    const limit = Math.min(parseInt(req.query.limit, 10) || 20, 100);
    const skip = Math.max(parseInt(req.query.skip, 10) || 0, 0);
    const [rows, total] = await Promise.all([
      Transaction.find(filter).sort({ completed_at: -1 }).skip(skip).limit(limit),
      Transaction.countDocuments(filter),
    ]);
    res.json({ transactions: await attachParties(rows, req.user._id), total, limit, skip });
  } catch (err) {
    console.error('[transactions/supplier]', err);
    res.status(500).json({ error: 'Could not load transactions.' });
  }
});

module.exports = { router };
