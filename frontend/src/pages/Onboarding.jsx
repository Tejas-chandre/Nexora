/**
 * Organisation onboarding — profile location + contact details after verification.
 */

import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Building2, MapPin, LocateFixed } from 'lucide-react';
import AuthLayout from '../layouts/AuthLayout.jsx';
import Field from '../components/ui/Field.jsx';
import Alert from '../components/ui/Alert.jsx';
import { submitOnboarding } from '../services/authApi';
import { useAuth } from '../context/AuthContext';
import { getBrowserCoordinates } from '../lib/location';

export default function Onboarding() {
  const { user, refreshUser } = useAuth();
  const nav = useNavigate();
  const [form, setForm] = useState({
    orgName: user?.org_name || '',
    city: user?.profileLocation?.city || '',
    area: '',
    address: '',
    state: user?.profileLocation?.state || '',
    pincode: user?.profileLocation?.pincode || '',
  });
  const [locationSource, setLocationSource] = useState('manual');
  const [coordinates, setCoordinates] = useState(null);
  const [locationMessage, setLocationMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  if (user?.onboarded) return <Navigate to="/dashboard" replace />;

  const set = (key) => (event) => {
    setForm((current) => ({ ...current, [key]: event.target.value }));
    if (['city', 'state', 'pincode'].includes(key)) {
      setLocationSource('manual');
      setCoordinates(null);
    }
  };

  async function useGps() {
    setLocationMessage('');
    try {
      const currentCoordinates = await getBrowserCoordinates();
      setCoordinates(currentCoordinates);
      setLocationSource('gps');
      setLocationMessage('GPS location captured. Your coordinates are saved privately to your profile.');
    } catch (error) {
      setLocationSource('manual');
      setCoordinates(null);
      setLocationMessage(error.message);
    }
  }

  const locationValid =
    form.city.trim() &&
    form.state.trim() &&
    /^[1-9]\d{5}$/.test(form.pincode.trim()) &&
    (locationSource !== 'gps' || Boolean(coordinates));

  async function submit(event) {
    event.preventDefault();
    if (!form.orgName.trim() || !locationValid) return;
    setErr(null);
    setBusy(true);
    try {
      await submitOnboarding({
        orgName: form.orgName.trim(),
        city: form.city.trim(),
        area: form.area.trim(),
        address: form.address.trim(),
        state: form.state.trim(),
        pincode: form.pincode.trim(),
        country: 'India',
        locationSource,
        ...(locationSource === 'gps'
          ? { lat: coordinates.latitude, lng: coordinates.longitude }
          : {}),
      });
      await refreshUser();
      nav('/dashboard');
    } catch (error) {
      setErr(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Where are you located?"
      lede="Save your profile location once. Discover will use it for nearby searches without asking for GPS again."
      visual={null}
    >
      <form onSubmit={submit} noValidate>
        <Field label="Organisation name" id="ob-org" required>
          <input id="ob-org" className="input" value={form.orgName} onChange={set('orgName')} required />
        </Field>

        <div className="panel-tight">
          <p className="small">
            You choose whether to share device location. Pressing this button asks your browser for GPS permission.
          </p>
          <button className="btn small secondary mt-2" type="button" onClick={useGps} disabled={busy}>
            <LocateFixed size={16} /> Use my current location
          </button>
          {locationMessage && <p className="small muted mt-2" role="status">{locationMessage}</p>}
        </div>

        <p className="small muted mt-3">
          Or enter your city, state, and PIN code. We send these details to OpenStreetMap Nominatim to find
          approximate coordinates; GPS coordinates are not sent to that service. Geocoding by{' '}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
            OpenStreetMap contributors
          </a>.
        </p>
        <div className="form-grid mt-2">
          <Field label="City" id="ob-city" required>
            <input id="ob-city" className="input" value={form.city} onChange={set('city')} required />
          </Field>
          <Field label="State" id="ob-state" required>
            <input id="ob-state" className="input" value={form.state} onChange={set('state')} required />
          </Field>
        </div>

        <div className="form-grid">
          <Field label="PIN code" id="ob-pincode" required help="6-digit Indian PIN code.">
            <input
              id="ob-pincode"
              className="input"
              inputMode="numeric"
              autoComplete="postal-code"
              maxLength={6}
              value={form.pincode}
              onChange={set('pincode')}
              required
            />
          </Field>
          <Field label="Industrial area / zone" id="ob-area">
            <input id="ob-area" className="input" placeholder="e.g. MIDC Phase 1" value={form.area} onChange={set('area')} />
          </Field>
        </div>

        <Field label="Address / landmark" id="ob-addr">
          <input
            id="ob-addr"
            className="input"
            placeholder="Plot no, gate, landmark"
            value={form.address}
            onChange={set('address')}
          />
        </Field>

        <div className="ob-hint">
          <MapPin size={16} />
          <span className="small muted">
            Your exact profile coordinates are never shared in Discover. Sellers show only their business city and state.
          </span>
        </div>

        {err && <Alert kind="err">{err.message}</Alert>}

        <button className="btn block" type="submit" disabled={busy || !form.orgName.trim() || !locationValid}>
          <Building2 size={17} />
          {busy ? 'Saving…' : 'Save and continue'}
        </button>
      </form>
    </AuthLayout>
  );
}
