/**
 * Organisation onboarding — location + contact details after verification.
 * Calls authApi.submitOnboarding(); backend pending, errors honest.
 */

import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Building2, MapPin } from 'lucide-react';
import AuthLayout from '../layouts/AuthLayout.jsx';
import Field from '../components/ui/Field.jsx';
import Alert from '../components/ui/Alert.jsx';
import { submitOnboarding } from '../services/authApi';
import { useAuth } from '../context/AuthContext';

export default function Onboarding() {
  const { user, refreshUser } = useAuth();
  const nav = useNavigate();

  if (user?.onboarded) return <Navigate to="/dashboard" replace />;

  const [form, setForm] = useState({
    orgName: user?.org_name || '',
    city: 'Nagpur',
    area: '',
    address: '',
    lat: '',
    lng: '',
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      await submitOnboarding({
        orgName: form.orgName.trim(),
        city: form.city.trim(),
        area: form.area.trim(),
        address: form.address.trim(),
        lat: form.lat === '' ? undefined : Number(form.lat),
        lng: form.lng === '' ? undefined : Number(form.lng),
      });
      await refreshUser();
      nav('/dashboard');
    } catch (e2) {
      setErr(e2);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Where are you located?"
      lede="Distance powers search, broadcasts and handovers. Set your site location so nearby organisations can find you."
      visual={null}
    >
      <form onSubmit={submit} noValidate>
        <Field label="Organisation name" id="ob-org" required>
          <input id="ob-org" className="input" value={form.orgName} onChange={set('orgName')} required />
        </Field>

        <div className="form-grid">
          <Field label="City" id="ob-city" required>
            <input id="ob-city" className="input" value={form.city} onChange={set('city')} required />
          </Field>
          <Field label="Industrial area / zone" id="ob-area" help="e.g. MIDC Phase 1, MIHAN Gate 2">
            <input id="ob-area" className="input" value={form.area} onChange={set('area')} />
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

        <div className="form-grid">
          <Field label="Latitude" id="ob-lat" help="Optional — improves distance accuracy">
            <input id="ob-lat" className="input" inputMode="decimal" placeholder="21.129" value={form.lat} onChange={set('lat')} />
          </Field>
          <Field label="Longitude" id="ob-lng">
            <input id="ob-lng" className="input" inputMode="decimal" placeholder="79.079" value={form.lng} onChange={set('lng')} />
          </Field>
        </div>

        <div className="ob-hint">
          <MapPin size={16} />
          <span className="small muted">
            Without coordinates you can still browse — distance simply shows as
            unavailable on listings and broadcasts.
          </span>
        </div>

        {err && (
          <Alert kind="err">
            {err.message}
            {err.pendingBackend && (
              <div className="tiny faint mt-2">
                Onboarding persistence needs the auth/org backend phase.
              </div>
            )}
          </Alert>
        )}

        <button className="btn block" type="submit" disabled={busy || !form.orgName.trim()}>
          <Building2 size={17} />
          {busy ? 'Saving…' : 'Save and continue'}
        </button>
      </form>
    </AuthLayout>
  );
}
