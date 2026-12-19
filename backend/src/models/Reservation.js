const mongoose = require('mongoose');

const STATUSES = ['pending', 'active', 'picked_up', 'rejected', 'expired', 'cancelled'];

const reservationSchema = new mongoose.Schema(
  {
    request_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Request', required: false, index: true },
    part_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Part', required: true },
    holder_org_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    code: { type: String, default: '' },
    status: { type: String, enum: STATUSES, default: 'active', index: true },
    // Older legacy documents may lack these; all new reservations identify both parties.
    buyer_org_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    supplier_org_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    offer_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Offer', default: null },
    active_key: { type: String, default: undefined },
    reserved_qty: { type: Number, default: null },
    agreed_price: { type: Number, default: null },
    delivery_mode: { type: String, enum: ['pickup', 'delivery'], default: 'pickup' },
    delivery_location: { type: String, default: '' },
    notes: { type: String, default: '' },
    created_at: { type: Date, default: Date.now },
    updated_at: { type: Date, default: Date.now },
    expires_at: { type: Date, required: true },
  },
  { timestamps: false, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

reservationSchema.index({ active_key: 1 }, { unique: true, sparse: true });

reservationSchema.virtual('id').get(function () {
  return String(this._id);
});

module.exports = mongoose.model('Reservation', reservationSchema);
module.exports.STATUSES = STATUSES;
