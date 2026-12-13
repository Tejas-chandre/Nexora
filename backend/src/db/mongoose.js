/**
 * MongoDB Atlas connection.
 *
 * MONGODB_URI in .env points at an Atlas cluster. When it is absent the
 * backend still boots (DEV=1, JSON-file fallback in ../db.js) so the app is
 * runnable before the cluster is provisioned.
 */

const mongoose = require('mongoose');

let connected = false;

async function connectMongo(uri) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  connected = true;
  console.log('[mongo] connected');
}

function isMongoConnected() {
  return connected;
}

module.exports = { connectMongo, isMongoConnected, mongoose };