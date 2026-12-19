const test = require('node:test');
const assert = require('node:assert/strict');
const {
  LocationError,
  compareNearest,
  coordinatesFromPoint,
  distanceKmFromPoint,
  geoPoint,
  geocodeManualAddress,
  nextRadiusWithResults,
  reverseGeocodeCoordinates,
  withoutExactCoordinates,
} = require('./location');

test('GeoJSON points validate ranges and store longitude before latitude', () => {
  assert.deepEqual(geoPoint(18.52, 73.85), {
    type: 'Point',
    coordinates: [73.85, 18.52],
  });
  assert.deepEqual(geoPoint(0, 0).coordinates, [0, 0]);
  assert.throws(() => geoPoint(91, 73.85), LocationError);
  assert.throws(() => geoPoint(18.52, -181), LocationError);
  assert.equal(coordinatesFromPoint({ type: 'Point', coordinates: [181, 18] }), null);
});

test('seller distance uses the saved GeoJSON business point', () => {
  const distance = distanceKmFromPoint(18.52, 73.85, {
    type: 'Point',
    coordinates: [74.85, 18.52],
  });
  assert.ok(distance > 100 && distance < 110);
  assert.equal(distanceKmFromPoint(18.52, 73.85, null), null);
});

test('nearest-first sorting orders sellers by buyer-to-business distance', () => {
  const results = [{ exactDistance: 19 }, { exactDistance: 3 }, { exactDistance: 7 }];
  assert.deepEqual(results.sort(compareNearest).map((result) => result.exactDistance), [3, 7, 19]);
});

test('public location serializers can omit exact coordinates without mutating stored data', () => {
  const stored = { city: 'Pune', lat: 18.52, lng: 73.85 };
  assert.deepEqual(withoutExactCoordinates(stored), { city: 'Pune' });
  assert.equal(stored.lat, 18.52);
  assert.equal(stored.lng, 73.85);
});

test('radius expansion chooses the nearest configured radius with matching inventory', () => {
  const results = [{ distanceKm: 8.2 }, { distanceKm: 31 }];
  assert.equal(nextRadiusWithResults(results, 5), 10);
  assert.equal(nextRadiusWithResults(results, 10), 50);
  assert.equal(nextRadiusWithResults(results, 50), null);
  assert.equal(nextRadiusWithResults([], 5), null);
});

test('manual address geocoding requests only entered address and preserves coordinate order', async () => {
  const originalFetch = global.fetch;
  let requestUrl;
  let requestHeaders;
  global.fetch = async (url, options) => {
    requestUrl = new URL(url);
    requestHeaders = options.headers;
    return {
      ok: true,
      json: async () => [{ lat: '18.52', lon: '73.85' }],
    };
  };

  try {
    const point = await geocodeManualAddress({
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
    });
    assert.deepEqual(point, { type: 'Point', coordinates: [73.85, 18.52] });
    assert.equal(requestUrl.searchParams.get('city'), 'Pune');
    assert.equal(requestUrl.searchParams.get('postalcode'), '411001');
    assert.equal(requestUrl.searchParams.has('lat'), false);
    assert.equal(requestUrl.searchParams.has('lon'), false);
    assert.match(requestHeaders['User-Agent'], /^SpareX\//);
  } finally {
    global.fetch = originalFetch;
  }
});

test('manual address geocoding rejects invalid PIN codes and unmatched addresses', async () => {
  await assert.rejects(
    geocodeManualAddress({ city: 'Pune', state: 'Maharashtra', pincode: 'bad' }),
    { name: 'LocationError', status: 400 }
  );

  const originalFetch = global.fetch;
  global.fetch = async () => ({ ok: true, json: async () => [] });
  try {
    await assert.rejects(
      geocodeManualAddress({ city: 'Pune', state: 'Maharashtra', pincode: '411001' }),
      { name: 'LocationError', status: 422 }
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test('manual geocoding includes street details when provided', async () => {
  const originalFetch = global.fetch;
  let requestUrl;
  global.fetch = async (url) => {
    requestUrl = new URL(url);
    return { ok: true, json: async () => [{ lat: '18.52', lon: '73.85' }] };
  };
  try {
    await geocodeManualAddress({
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      address: '12 Main Road',
      locality: 'Camp',
    });
    assert.equal(requestUrl.searchParams.get('street'), '12 Main Road, Camp');
  } finally {
    global.fetch = originalFetch;
  }
});

test('reverse geocoding validates GPS coordinates and maps available address fields', async () => {
  const originalFetch = global.fetch;
  let requestUrl;
  global.fetch = async (url) => {
    requestUrl = new URL(url);
    return {
      ok: true,
      json: async () => ({
        name: 'Main Road',
        display_name: '12 Main Road, Pune, Maharashtra, India',
        address: {
          house_number: '12',
          road: 'Main Road',
          suburb: 'Camp',
          city: 'Pune',
          state_district: 'Pune',
          state: 'Maharashtra',
          postcode: '411001',
          country: 'India',
        },
      }),
    };
  };
  try {
    const location = await reverseGeocodeCoordinates(18.52, 73.85);
    assert.equal(requestUrl.pathname, '/reverse');
    assert.equal(requestUrl.searchParams.get('lat'), '18.52');
    assert.equal(requestUrl.searchParams.get('lon'), '73.85');
    assert.equal(location.city, 'Pune');
    assert.equal(location.state, 'Maharashtra');
    assert.equal(location.pincode, '411001');
    assert.equal(location.address, 'Main Road');
    assert.equal(location.unitNumber, '12');
    assert.equal(location.locality, 'Camp');
    assert.equal(location.incomplete, false);
  } finally {
    global.fetch = originalFetch;
  }
});

test('reverse geocoding rejects invalid coordinates and reports incomplete results', async () => {
  await assert.rejects(reverseGeocodeCoordinates(91, 73.85), LocationError);

  const originalFetch = global.fetch;
  global.fetch = async () => ({
    ok: true,
    json: async () => ({ address: { country: 'India' } }),
  });
  try {
    await assert.rejects(reverseGeocodeCoordinates(18.52, 73.85), {
      name: 'LocationError',
      status: 422,
    });
  } finally {
    global.fetch = originalFetch;
  }
});
