const mongoose = require('mongoose');

const KINDS = ['topic', 'preference', 'fact'];

const assistantMemorySchema = new mongoose.Schema(
  {
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    kind: { type: String, enum: KINDS, default: 'topic' },
    content: { type: String, required: true, maxlength: 200 },
    times_used: { type: Number, default: 1 },
    created_at: { type: Date, default: Date.now },
  },
  { timestamps: false, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

assistantMemorySchema.virtual('id').get(function () {
  return String(this._id);
});

module.exports = mongoose.model('AssistantMemory', assistantMemorySchema);
module.exports.KINDS = KINDS;
