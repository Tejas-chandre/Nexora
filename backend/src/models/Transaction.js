const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema(
  {
    reference: { type: String, required: true, unique: true },
    request_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Request', required: true, index: true },
    reservation_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Reservation', required: true, unique: true },
    offer_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Offer', default: null },
    buyer_org_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    supplier_org_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    part_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Part', required: true },
    part_name: { type: String, default: '' },
    part_no: { type: String, default: '' },
    quantity: { type: Number, required: true, min: 1 },
    unit_price: { type: Number, default: 0, min: 0 },
    total: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ['completed'], default: 'completed' },
    completed_at: { type: Date, required: true },
    created_at: { type: Date, default: Date.now },
  },
  { timestamps: false, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

transactionSchema.index({ buyer_org_id: 1, completed_at: -1 });
transactionSchema.index({ supplier_org_id: 1, completed_at: -1 });

transactionSchema.virtual('id').get(function () {
  return String(this._id);
});

module.exports = mongoose.model('Transaction', transactionSchema);
