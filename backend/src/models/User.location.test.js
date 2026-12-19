const test = require('node:test');
const assert = require('node:assert/strict');
const User = require('./User');

test('user locations persist GeoJSON Points in longitude-latitude order', async () => {
  const updatedAt = new Date('2026-12-19T00:00:00.000Z');
  const user = new User({
    profileLocation: {
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      point: { type: 'Point', coordinates: [73.85, 18.52] },
      source: 'gps',
      updatedAt,
    },
    businessLocation: {
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
      point: { type: 'Point', coordinates: [72.88, 19.07] },
      source: 'manual',
      updatedAt,
    },
  });

  await user.validate();
  assert.deepEqual(user.profileLocation.point.coordinates, [73.85, 18.52]);
  assert.deepEqual(user.businessLocation.point.coordinates, [72.88, 19.07]);
  assert.ok(
    User.schema.indexes().some(([keys]) => keys['businessLocation.point'] === '2dsphere')
  );
});

test('user location schema rejects coordinates outside GeoJSON bounds', async () => {
  const user = new User({
    profileLocation: {
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      point: { type: 'Point', coordinates: [181, 18.52] },
      source: 'manual',
      updatedAt: new Date(),
    },
  });

  await assert.rejects(user.validate(), /Location coordinates must be/);
});
