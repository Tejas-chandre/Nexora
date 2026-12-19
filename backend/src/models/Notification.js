const mongoose = require('mongoose');

const TYPES = [
  'offer_submitted',
  'offer_negotiated',
  'offer_countered',
  'offer_counter_accepted',
  'offer_counter_rejected',
  'offer_accepted',
  'offer_rejected',
  'offer_withdrawn',
  'offer_expired',
  'reservation_created',
  'reservation_approved',
  'reservation_rejected',
  'reservation_cancelled',
  'reservation_expired',
  'purchase_requested',
  'purchase_confirmed',
  'purchase_rejected',
  'purchase_cancelled',
  'purchase_expired',
  'transaction_completed',
  'request_closed',
  'request_new',
];

const notificationSchema = new mongoose.Schema(
  {
    recipient_org_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    actor_org_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    type: { type: String, enum: TYPES, required: true, index: true },
    title: { type: String, required: true },
    message: { type: String, default: '' },
    request_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Request', default: null },
    offer_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Offer', default: null },
    reservation_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Reservation', default: null },
    purchase_order_id: { type: mongoose.Schema.Types.ObjectId, ref: 'PurchaseOrder', default: null },
    transaction_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Transaction', default: null },
    dedupe_key: { type: String, default: null, index: true },
    read: { type: Boolean, default: false, index: true },
    created_at: { type: Date, default: Date.now },
  },
  { timestamps: false, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

notificationSchema.index({ recipient_org_id: 1, dedupe_key: 1 }, { sparse: true });
notificationSchema.index({ recipient_org_id: 1, created_at: -1 });

notificationSchema.virtual('id').get(function () {
  return String(this._id);
});

module.exports = mongoose.model('Notification', notificationSchema);
module.exports.TYPES = TYPES;
