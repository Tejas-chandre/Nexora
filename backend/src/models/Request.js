const mongoose = require('mongoose');

const URGENCIES = ['critical', 'high', 'normal'];
const STATUSES = ['pending', 'reserved', 'picked_up', 'closed'];
const CONDITIONS = ['any', 'new', 'used_good', 'used_fair', 'reconditioned'];

const requestSchema = new mongoose.Schema(
  {
    org_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true },
    part_no: { type: String, default: '' },
    brand: { type: String, default: '' },
    urgency: { type: String, enum: URGENCIES, default: 'normal' },
    quantity: { type: Number, default: 1, min: 1 },
    specifications: { type: String, default: '' },
    condition_preference: { type: String, enum: CONDITIONS, default: 'any' },
    city: { type: String, default: '' },
    area: { type: String, default: '' },
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    description: { type: String, default: '' },
    deadline_hours: { type: Number, default: 4 },
    photo: { type: String, default: null },
    status: { type: String, enum: STATUSES, default: 'pending', index: true },
    reserved_part_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Part', default: null },
    reserved_at: { type: Date, default: null },
    found_at: { type: Date, default: null },
    picked_up_at: { type: Date, default: null },
    closed_at: { type: Date, default: null },
    created_at: { type: Date, default: Date.now },
  },
  { timestamps: false, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

requestSchema.virtual('id').get(function () {
  return String(this._id);
});

module.exports = mongoose.model('Request', requestSchema);
module.exports.URGENCIES = URGENCIES;
module.exports.STATUSES = STATUSES;
module.exports.CONDITIONS = CONDITIONS;
