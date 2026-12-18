const mongoose = require('mongoose');

const STATUSES = ['pending', 'negotiating', 'countered', 'accepted', 'rejected', 'reserved', 'withdrawn', 'expired'];
const DELIVERY_MODES = ['pickup', 'delivery'];

const originalQuoteSchema = new mongoose.Schema(
  {
    quantity: { type: Number, default: null },
    unit_price: { type: Number, default: null },
    delivery_mode: { type: String, default: '' },
    est_delivery_days: { type: Number, default: null },
    availability: { type: String, default: '' },
    description: { type: String, default: '' },
    captured_at: { type: Date, default: null },
  },
  { _id: false }
);

const negotiationEntrySchema = new mongoose.Schema(
  {
    round: { type: Number, required: true, min: 1 },
    sender_org_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    sender_role: { type: String, enum: ['requester', 'supplier'], required: true },
    sender_name: { type: String, default: '' },
    action: { type: String, enum: ['counter', 'accept', 'reject'], required: true },
    proposed_price: { type: Number, default: null, min: 0 },
    proposed_qty: { type: Number, default: null, min: 1 },
    delivery_mode: { type: String, default: '' },
    est_delivery_days: { type: Number, default: null },
    availability: { type: String, default: '' },
    message: { type: String, default: '' },
    created_at: { type: Date, default: Date.now },
  },
  { _id: true }
);

const offerSchema = new mongoose.Schema(
  {
    request_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Request', required: true, index: true },
    part_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Part', required: true, index: true },
    supplier_org_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    part_name: { type: String, default: '' },
    part_no: { type: String, default: '' },
    oem_no: { type: String, default: '' },
    brand: { type: String, default: '' },
    quantity: { type: Number, required: true, min: 1 },
    unit_price: { type: Number, required: true, min: 0 },
    condition: { type: String, default: '' },
    specifications: { type: String, default: '' },
    warranty: { type: String, default: '' },
    delivery_mode: { type: String, enum: DELIVERY_MODES, default: 'pickup' },
    est_delivery_days: { type: Number, default: null },
    availability: { type: String, default: '' },
    description: { type: String, default: '' },
    photo: { type: String, default: null },
    status: { type: String, enum: STATUSES, default: 'pending', index: true },
    original_quote: { type: originalQuoteSchema, default: null },
    negotiations: { type: [negotiationEntrySchema], default: [] },
    last_negotiation_by: { type: String, enum: ['requester', 'supplier', null], default: null },
    rejection_reason: { type: String, default: '' },
    accepted_at: { type: Date, default: null },
    rejected_at: { type: Date, default: null },
    reserved_at: { type: Date, default: null },
    created_at: { type: Date, default: Date.now },
    updated_at: { type: Date, default: Date.now },
  },
  { timestamps: false, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

offerSchema.index({ request_id: 1, status: 1 });

offerSchema.virtual('id').get(function () {
  return String(this._id);
});

module.exports = mongoose.model('Offer', offerSchema);
module.exports.STATUSES = STATUSES;
module.exports.DELIVERY_MODES = DELIVERY_MODES;
