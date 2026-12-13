const mongoose = require('mongoose');

const searchLogSchema = new mongoose.Schema({
  q: { type: String, default: '' },
  brand: { type: String, default: '' },
  at: { type: Date, default: Date.now },
});

module.exports = mongoose.model('SearchLog', searchLogSchema);
