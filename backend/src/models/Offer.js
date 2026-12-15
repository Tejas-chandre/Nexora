const mongoose = require('mongoose');

const STATUSES = ['pending', 'accepted', 'rejected', 'withdrawn', 'expired'];
const DELIVERY_MODES = ['pickup', 'delivery'];

const offerSchema = new mongoose.Schema(
  {
    request_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Request', required: true, index: true },
    part_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Part', required: true, index: true },
    supplier_org_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    part_name: { type: String, default: '' },
    part_no: { type: String, default: '' },
    quantity: { type: Number, required: true, min: 1 },
    unit_price: { type: Number, required: true, min: 0 },
    condition: { type: String, default: '' },
    warranty: { type: String, default: '' },
    delivery_mode: { type: String, enum: DELIVERY_MODES, default: 'pickup' },
    est_delivery_days: { type: Number, default: null },
    message: { type: String, default: '' },
    status: { type: String, enum: STATUSES, default: 'pending', index: true },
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
