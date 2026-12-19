const mongoose = require('mongoose');

const STATUSES = ['pending', 'confirmed', 'rejected', 'cancelled', 'expired'];

const purchaseOrderSchema = new mongoose.Schema(
  {
    part_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Part', required: true, index: true },
    buyer_org_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    supplier_org_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    quantity: { type: Number, required: true, min: 1 },
    unit_price: { type: Number, required: true, min: 0 },
    total_price: { type: Number, required: true, min: 0 },
    status: { type: String, enum: STATUSES, default: 'pending', index: true },
    payment_status: { type: String, enum: ['pending'], default: 'pending' },
    notes: { type: String, default: '' },
    created_at: { type: Date, default: Date.now },
    updated_at: { type: Date, default: Date.now },
    expires_at: { type: Date, required: true, index: true },
  },
  { timestamps: false, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

purchaseOrderSchema.virtual('id').get(function () {
  return String(this._id);
});

purchaseOrderSchema.index({ buyer_org_id: 1, created_at: -1 });
purchaseOrderSchema.index({ supplier_org_id: 1, created_at: -1 });

module.exports = mongoose.model('PurchaseOrder', purchaseOrderSchema);
module.exports.STATUSES = STATUSES;
