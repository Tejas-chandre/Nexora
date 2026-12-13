const mongoose = require('mongoose');

const ratingSchema = new mongoose.Schema(
  {
    request_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Request', required: true },
    rater_org_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    stars: { type: Number, min: 1, max: 5, required: true },
    comment: { type: String, default: '' },
    created_at: { type: Date, default: Date.now },
  },
  { timestamps: false, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

ratingSchema.virtual('id').get(function () {
  return String(this._id);
});

module.exports = mongoose.model('Rating', ratingSchema);
