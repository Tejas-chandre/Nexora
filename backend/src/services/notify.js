const Notification = require('../models/Notification');
const { isMongoConnected } = require('../db/mongoose');

/**
 * Emit a permanent notification to a recipient org.
 * - Never notifies the actor about their own action (caller passes recipient; if it equals actor, skip).
 * - Dedupes via dedupe_key so identical events don't create duplicate records.
 * Fire-and-forget safe: errors are logged, never thrown to the caller.
 */
async function notify(recipientOrgId, type, fields) {
  try {
    if (!recipientOrgId || !fields || !fields.title || !fields.actorOrgId) return;
    if (String(recipientOrgId) === String(fields.actorOrgId)) return; // no self-notification
    if (!isMongoConnected()) return;

    const dedupeKey = fields.dedupeKey || null;
    if (dedupeKey) {
      const existing = await Notification.findOne({ recipient_org_id: recipientOrgId, dedupe_key: dedupeKey });
      if (existing) return;
    }

    await Notification.create({
      recipient_org_id: recipientOrgId,
      actor_org_id: fields.actorOrgId,
      type,
      title: String(fields.title).slice(0, 140),
      message: String(fields.message || '').slice(0, 500),
      request_id: fields.requestId || null,
      offer_id: fields.offerId || null,
      reservation_id: fields.reservationId || null,
      purchase_order_id: fields.purchaseOrderId || null,
      transaction_id: fields.transactionId || null,
      dedupe_key: dedupeKey,
    });
  } catch (err) {
    console.error('[notify]', err.message);
  }
}

module.exports = { notify };
