const mongoose = require('mongoose');

const assistantFeedbackSchema = new mongoose.Schema(
  {
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    question: { type: String, required: true, maxlength: 500 },
    answer: { type: String, required: true, maxlength: 2000 },
    helpful: { type: Boolean, required: true },
    note: { type: String, default: '', maxlength: 300 },
    created_at: { type: Date, default: Date.now },
  },
  { timestamps: false, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

assistantFeedbackSchema.virtual('id').get(function () {
  return String(this._id);
});

module.exports = mongoose.model('AssistantFeedback', assistantFeedbackSchema);
