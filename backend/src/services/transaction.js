const crypto = require('crypto');
const Transaction = require('../models/Transaction');
const Part = require('../models/Part');
const { notify } = require('./notify');

function makeReference() {
  return `SP-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

/**
 * Idempotently record a completed transaction for a marketplace deal reservation.
 * - Only for deal reservations (have buyer_org_id + supplier_org_id + offer_id).
 * - The UNIQUE index on reservation_id guarantees one transaction per reservation.
 * Returns { transaction, created } or { transaction: null, created: false } if not applicable.
 */
async function finalizeReservation(reservation) {
  if (!reservation) return { transaction: null, created: false };
  if (!reservation.offer_id || !reservation.buyer_org_id || !reservation.supplier_org_id) {
    return { transaction: null, created: false };
  }
  if (String(reservation.buyer_org_id) === String(reservation.supplier_org_id)) {
    return { transaction: null, created: false };
  }

  // Idempotency: if a transaction already exists for this reservation, return it.
  const existing = await Transaction.findOne({ reservation_id: reservation._id }).lean();
  if (existing) return { transaction: existing, created: false };

  const quantity = Math.max(1, Number(reservation.reserved_qty) || 1);
  const unitPrice = Math.max(0, Number(reservation.agreed_price) || 0);
  const part = await Part.findById(reservation.part_id).lean();
  const completedAt = new Date();

  let tx;
  try {
    tx = await Transaction.create({
      reference: makeReference(),
      request_id: reservation.request_id,
      reservation_id: reservation._id,
      offer_id: reservation.offer_id,
      buyer_org_id: reservation.buyer_org_id,
      supplier_org_id: reservation.supplier_org_id,
      part_id: reservation.part_id,
      part_name: part ? part.name : '',
      part_no: part ? part.part_no : '',
      quantity,
      unit_price: unitPrice,
      total: quantity * unitPrice,
      status: 'completed',
      completed_at: completedAt,
      created_at: completedAt,
    });
  } catch (err) {
    // UNIQUE constraint on reservation_id (or reference) already guards duplicates.
    if (err && err.code === 11000) {
      const race = await Transaction.findOne({ reservation_id: reservation._id }).lean();
      return { transaction: race, created: false };
    }
    throw err;
  }

  const txn = tx.toJSON();
  await Promise.all([
    notify(reservation.buyer_org_id, 'transaction_completed', {
      actorOrgId: reservation.supplier_org_id,
      title: 'Handover completed',
      message: `${txn.part_name} × ${txn.quantity} · ${txn.reference}`,
      requestId: reservation.request_id,
      offerId: reservation.offer_id,
      reservationId: reservation._id,
      transactionId: tx._id,
      dedupeKey: `txn-done:${reservation._id}:buyer`,
    }),
    notify(reservation.supplier_org_id, 'transaction_completed', {
      actorOrgId: reservation.buyer_org_id,
      title: 'Handover completed',
      message: `${txn.part_name} × ${txn.quantity} · ${txn.reference}`,
      requestId: reservation.request_id,
      offerId: reservation.offer_id,
      reservationId: reservation._id,
      transactionId: tx._id,
      dedupeKey: `txn-done:${reservation._id}:supplier`,
    }),
  ]);

  return { transaction: txn, created: true };
}

module.exports = { finalizeReservation, makeReference };
