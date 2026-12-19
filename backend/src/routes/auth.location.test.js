const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET ||= 'location-serialization-test-secret';
const { authenticatedUser, publicUser } = require('./auth');

test('exact profile coordinates are returned only in the authenticated user response', () => {
  const user = {
    _id: 'user-1',
    profileLocation: {
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      address: 'Main Road, Pune, Maharashtra, India',
      point: { type: 'Point', coordinates: [73.85, 18.52] },
      source: 'gps',
      updatedAt: new Date('2026-12-19T00:00:00.000Z'),
    },
  };

  const publicLocation = publicUser(user).profileLocation;
  assert.equal(publicLocation.address, user.profileLocation.address);
  assert.equal(publicLocation.latitude, undefined);
  assert.equal(publicLocation.longitude, undefined);

  const privateLocation = authenticatedUser(user).profileLocation;
  assert.equal(privateLocation.latitude, 18.52);
  assert.equal(privateLocation.longitude, 73.85);
});
