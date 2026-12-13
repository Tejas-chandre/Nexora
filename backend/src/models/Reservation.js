const mongoose = require('mongoose');

const STATUSES = ['active', 'picked_up', 'expired'];

const reservationSchema = new mongoose.Schema(
  {
    request_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Request', required: true, index: true },
    part_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Part', required: true },
    holder_org_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    code: { type: String, required: true },
    status: { type: String, enum: STATUSES, default: 'active', index: true },
    created_at: { type: Date, default: Date.now },
    expires_at: { type: Date, required: true },
  },
  { timestamps: false, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

reservationSchema.virtual('id').get(function () {
  return String(this._id);
});

module.exports = mongoose.model('Reservation', reservationSchema);
module.exports.STATUSES = STATUSES;
