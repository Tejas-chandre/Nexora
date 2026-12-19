const mongoose = require('mongoose');

const CONDITIONS = ['new', 'used_good', 'used_fair', 'reconditioned'];
const STATUSES = ['available', 'reserved', 'unavailable'];

const partSchema = new mongoose.Schema(
  {
    owner_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true },
    part_no: { type: String, default: '' },
    brand: { type: String, default: '' },
    compatibility: { type: String, default: '' },
    description: { type: String, default: '' },
    category: { type: String, default: '', index: true },
    price: { type: Number, min: 0, default: null },
    is_public: { type: Boolean, default: true, index: true },
    qty: { type: Number, default: null },
    qty_unknown: { type: Boolean, default: false },
    call_to_confirm: { type: Boolean, default: false },
    condition: { type: String, enum: CONDITIONS, default: 'used_good' },
    photo: { type: String, default: null },
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    last_verified_at: { type: Date, default: Date.now },
    status: { type: String, enum: STATUSES, default: 'available', index: true },
    created_at: { type: Date, default: Date.now },
  },
  { timestamps: false, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

partSchema.virtual('id').get(function () {
  return String(this._id);
});

partSchema.index({ name: 'text', part_no: 'text', brand: 'text' });

module.exports = mongoose.model('Part', partSchema);
module.exports.CONDITIONS = CONDITIONS;
module.exports.STATUSES = STATUSES;
