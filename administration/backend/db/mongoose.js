const mongoose = require('mongoose');

let cachedConnection = null;

async function connectMongo(uri) {
  if (cachedConnection) {
    return cachedConnection;
  }

  mongoose.set('strictQuery', true);

  const conn = await mongoose.connect(uri, {
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
  });

  cachedConnection = conn;
  console.log('[nexora-admin] MongoDB connected successfully.');
  return conn;
}

function isMongoConnected() {
  return mongoose.connection.readyState === 1;
}

module.exports = { connectMongo, isMongoConnected };