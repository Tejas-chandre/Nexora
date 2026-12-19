import { reverseGeocodeLocation } from '../services/authApi.js';

const GEOLOCATION_OPTIONS = {
  enableHighAccuracy: true,
  timeout: 15000,
  maximumAge: 60000,
};

function geolocationError(error) {
  if (error.code === 1) {
    return 'Location permission was denied. Allow location access in your browser settings or enter the address manually.';
  }
  if (error.code === 2) {
    return 'Your device could not determine a location. Check that location services are enabled, or enter the address manually.';
  }
  if (error.code === 3) {
    return 'Getting your location timed out. Try again or enter the address manually.';
  }
  return 'Your location could not be determined. Try again or enter the address manually.';
}

export function getBrowserCoordinates() {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('This browser does not support location access. Enter the address manually.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const { latitude, longitude } = coords;
        if (
          !Number.isFinite(latitude) ||
          !Number.isFinite(longitude) ||
          latitude < -90 ||
          latitude > 90 ||
          longitude < -180 ||
          longitude > 180
        ) {
          reject(new Error('Your device returned invalid coordinates. Try again or enter the address manually.'));
          return;
        }
        resolve({ latitude, longitude });
      },
      (error) => reject(new Error(geolocationError(error))),
      GEOLOCATION_OPTIONS
    );
  });
}

export async function getBrowserLocation() {
  const coordinates = await getBrowserCoordinates();
  try {
    const location = await reverseGeocodeLocation(coordinates);
    return { coordinates, location };
  } catch (error) {
    return {
      coordinates,
      location: null,
      reverseGeocodeError: error?.message || 'The address could not be looked up.',
    };
  }
}
