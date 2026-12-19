const { haversineKm } = require('../utils');

const SEARCH_RADII_KM = [5, 10, 25, 50, 100];

class LocationError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'LocationError';
    this.status = status;
  }
}

function geoPoint(latitude, longitude) {
  if (
    latitude === '' ||
    longitude === '' ||
    latitude == null ||
    longitude == null ||
    !Number.isFinite(Number(latitude)) ||
    !Number.isFinite(Number(longitude))
  ) {
    throw new LocationError('Provide valid latitude and longitude coordinates.');
  }

  const lat = Number(latitude);
  const lng = Number(longitude);
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new LocationError('Coordinates are outside the valid latitude/longitude range.');
  }

  return { type: 'Point', coordinates: [lng, lat] };
}

function coordinatesFromPoint(point) {
  if (
    !point ||
    point.type !== 'Point' ||
    !Array.isArray(point.coordinates) ||
    point.coordinates.length !== 2
  ) {
    return null;
  }

  const [longitude, latitude] = point.coordinates;
  if (
    !Number.isFinite(longitude) ||
    !Number.isFinite(latitude) ||
    longitude < -180 ||
    longitude > 180 ||
    latitude < -90 ||
    latitude > 90
  ) {
    return null;
  }
  return { latitude, longitude };
}

function withoutExactCoordinates(value) {
  const result = { ...value };
  delete result.lat;
  delete result.lng;
  return result;
}

async function nominatimJson(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  let response;
  try {
    response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'SpareX/1.0 (location geocoding)',
      },
      signal: controller.signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new LocationError('Location lookup timed out. Try again or enter the address manually.', 504);
    }
    throw new LocationError('Location lookup is unavailable. Check your connection and try again.', 502);
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    throw new LocationError('Location lookup is unavailable. Try again later.', 502);
  }

  try {
    return await response.json();
  } catch {
    throw new LocationError('The location service returned invalid data. Try again later.', 502);
  }
}

function normalizedAddress(match) {
  const address = match && match.address;
  if (!address || typeof address !== 'object') {
    throw new LocationError('The location service returned incomplete address details.', 422);
  }
  const city = address.city || address.town || address.village ||
    address.municipality || address.hamlet || '';
  const street = [address.house_number, address.road].filter(Boolean).join(' ');
  const locality = address.neighbourhood || address.suburb || address.quarter || '';
  const district = address.city_district || address.district ||
    address.county || address.state_district || '';
  const result = {
    city: String(city).trim(),
    state: String(address.state || '').trim(),
    pincode: String(address.postcode || '').trim(),
    address: String(address.road || match.name || '').trim(),
    unitNumber: String(address.house_number || '').trim(),
    locality: String(locality).trim(),
    district: String(district).trim(),
    country: String(address.country || '').trim(),
    displayName: String(match.display_name || '').trim(),
  };
  if (!result.city && !result.state && !result.pincode && !result.address && !result.locality) {
    throw new LocationError('The location service could not identify this address. Enter it manually.', 422);
  }
  return {
    ...result,
    incomplete: !result.city || !result.state || !/^[1-9]\d{5}$/.test(result.pincode),
  };
}

async function geocodeManualAddress({
  city,
  state,
  pincode,
  country = 'India',
  address: streetAddress,
  locality,
}) {
  const address = [city, state, pincode, country].map((value) => String(value || '').trim());
  if (!address[0] || !address[1] || !/^[1-9]\d{5}$/.test(address[2])) {
    throw new LocationError('Enter a city, state, and valid 6-digit PIN code.');
  }

  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.search = new URLSearchParams({
    format: 'jsonv2',
    limit: '1',
    city: address[0],
    state: address[1],
    postalcode: address[2],
    country: address[3],
  }).toString();
  const street = [streetAddress, locality].map((value) => String(value || '').trim()).filter(Boolean).join(', ');
  if (street) url.searchParams.set('street', street);

  const matches = await nominatimJson(url);
  if (!Array.isArray(matches) || !matches.length) {
    throw new LocationError('We could not find that address. Check the details or use GPS.', 422);
  }

  return geoPoint(matches[0].lat, matches[0].lon);
}

async function reverseGeocodeCoordinates(latitude, longitude) {
  const point = geoPoint(latitude, longitude);
  const [lon, lat] = point.coordinates;
  const url = new URL('https://nominatim.openstreetmap.org/reverse');
  url.search = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    zoom: '18',
    lat: String(lat),
    lon: String(lon),
  }).toString();

  const match = await nominatimJson(url);
  if (!match || typeof match !== 'object') {
    throw new LocationError('The location service returned invalid address data. Enter your address manually.', 422);
  }
  return normalizedAddress(match);
}

function nextRadiusWithResults(results, selectedRadiusKm) {
  return SEARCH_RADII_KM.find(
    (radius) =>
      radius > selectedRadiusKm &&
      results.some(
        (result) =>
          result.distanceKm > selectedRadiusKm &&
          result.distanceKm <= radius
      )
  ) || null;
}

function compareNearest(first, second) {
  return first.exactDistance - second.exactDistance;
}

function distanceKmFromPoint(latitude, longitude, point) {
  const seller = coordinatesFromPoint(point);
  if (!seller) return null;
  return haversineKm(latitude, longitude, seller.latitude, seller.longitude);
}

module.exports = {
  LocationError,
  SEARCH_RADII_KM,
  coordinatesFromPoint,
  compareNearest,
  geoPoint,
  geocodeManualAddress,
  normalizedAddress,
  reverseGeocodeCoordinates,
  nextRadiusWithResults,
  distanceKmFromPoint,
  withoutExactCoordinates,
};
