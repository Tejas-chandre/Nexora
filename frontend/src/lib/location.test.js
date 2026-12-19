import test from 'node:test';
import assert from 'node:assert/strict';
import { getBrowserCoordinates, getBrowserLocation } from './location.js';

async function withNavigator(value, run) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value,
  });
  try {
    await run();
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete globalThis.navigator;
  }
}

test('GPS coordinates resolve only when the browser geolocation API reports success', async () => {
  await withNavigator({
    geolocation: {
      getCurrentPosition(success, failure, options) {
        assert.equal(typeof failure, 'function');
        assert.equal(options.enableHighAccuracy, true);
        assert.equal(options.timeout, 15000);
        assert.equal(options.maximumAge, 60000);
        success({ coords: { latitude: 18.52, longitude: 73.85 } });
      },
    },
  }, async () => {
    assert.deepEqual(await getBrowserCoordinates(), {
      latitude: 18.52,
      longitude: 73.85,
    });
  });
});

test('GPS denial and unavailable browser APIs direct users to manual entry', async () => {
  await withNavigator({
    geolocation: {
      getCurrentPosition(success, failure) {
        failure({ code: 1, PERMISSION_DENIED: 1 });
      },
    },
  }, async () => {
    await assert.rejects(getBrowserCoordinates(), /permission was denied/i);
  });

  await withNavigator({}, async () => {
    await assert.rejects(getBrowserCoordinates(), /does not support location access/i);
  });
});

test('location service errors explain disabled services, timeout, and invalid device coordinates', async () => {
  for (const [code, expected] of [
    [2, /location services are enabled/i],
    [3, /timed out/i],
  ]) {
    await withNavigator({
      geolocation: {
        getCurrentPosition(success, failure) {
          failure({ code });
        },
      },
    }, async () => {
      await assert.rejects(getBrowserCoordinates(), expected);
    });
  }

  await withNavigator({
    geolocation: {
      getCurrentPosition(success) {
        success({ coords: { latitude: 91, longitude: 0 } });
      },
    },
  }, async () => {
    await assert.rejects(getBrowserCoordinates(), /invalid coordinates/i);
  });
});

test('browser GPS flow reverse geocodes the resolved position', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (path, options) => {
    assert.equal(path, '/api/auth/location/reverse');
    assert.deepEqual(JSON.parse(options.body), { latitude: 18.52, longitude: 73.85 });
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        location: { city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      }),
    };
  };
  try {
    await withNavigator({
      geolocation: {
        getCurrentPosition(success) {
          success({ coords: { latitude: 18.52, longitude: 73.85 } });
        },
      },
    }, async () => {
      const result = await getBrowserLocation();
      assert.deepEqual(result, {
        coordinates: { latitude: 18.52, longitude: 73.85 },
        location: { city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      });
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('browser GPS remains available when reverse geocoding fails', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: false,
    status: 502,
    text: async () => JSON.stringify({ error: 'Location lookup is unavailable.' }),
    headers: { get: () => null },
  });
  try {
    await withNavigator({
      geolocation: {
        getCurrentPosition(success) {
          success({ coords: { latitude: 18.52, longitude: 73.85 } });
        },
      },
    }, async () => {
      const result = await getBrowserLocation();
      assert.deepEqual(result.coordinates, { latitude: 18.52, longitude: 73.85 });
      assert.equal(result.location, null);
      assert.match(result.reverseGeocodeError, /lookup is unavailable/i);
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
