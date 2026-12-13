const mongoose = require('mongoose');

const knowledgeArticleSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, maxlength: 200 },
    body: { type: String, required: true, maxlength: 4000 },
    tags: { type: [String], default: [] },
    source: { type: String, default: 'verified' },
    created_at: { type: Date, default: Date.now },
  },
  { timestamps: false, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

knowledgeArticleSchema.virtual('id').get(function () {
  return String(this._id);
});

module.exports = mongoose.model('KnowledgeArticle', knowledgeArticleSchema);
