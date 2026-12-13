/**
 * Organisation registration — email + password + category.
 * Three categories: Factory / Dealer / Repair & Maintenance Workshop.
 * Every registered organisation acts as both buyer and supplier.
 *
 * Calls authApi.registerAccount() — pending backend phase; errors surface
 * honestly. No fake success navigation.
 */

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { UserPlus, Factory, Package, Wrench, ArrowRight } from 'lucide-react';
import AuthLayout from '../layouts/AuthLayout.jsx';
import AuthVisualScene from '../three/AuthVisualScene.jsx';
import Field from '../components/ui/Field.jsx';
import Alert from '../components/ui/Alert.jsx';
import { registerAccount } from '../services/authApi';
import { useAuth } from '../context/AuthContext';
import { usePreview } from '../context/PreviewContext';

const CATEGORIES = [
  {
    value: 'factory',
    label: 'Factory / Manufacturing Unit',
    icon: Factory,
    desc: 'Production spares, dead stock, urgent line-down needs.',
  },
  {
    value: 'dealer',
    label: 'Spare-parts Dealer',
    icon: Package,
    desc: 'Shelf stock with photos, freshness and confirmed-demand buyers.',
  },
  {
    value: 'repair_shop',
    label: 'Repair and Maintenance Workshop',
    icon: Wrench,
    desc: 'Reconditioned parts, repairs, hard-to-find sourcing.',
  },
];

export default function Register() {
  const [form, setForm] = useState({
    orgName: '',
    category: 'factory',
    contactName: '',
    contactPhone: '',
    email: '',
    password: '',
    confirm: '',
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const { setSession } = useAuth();
  const { enablePreview } = usePreview();
  const nav = useNavigate();

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const passwordsMatch = form.password && form.password === form.confirm;
  const valid =
    form.orgName.trim() &&
    form.contactName.trim() &&
    /.+@.+\..+/.test(form.email) &&
    form.password.length >= 8 &&
    passwordsMatch;

  async function submit(e) {
    e.preventDefault();
    if (!valid) return;
    setErr(null);
    setBusy(true);
    try {
      const d = await registerAccount({
        orgName: form.orgName.trim(),
        category: form.category,
        contactName: form.contactName.trim(),
        contactPhone: form.contactPhone.trim(),
        email: form.email.trim(),
        password: form.password,
      });
      // Backend contract: { verificationRequired: true } — user must confirm
      // the six-digit email OTP before a session is issued.
      if (d?.verificationRequired) {
        nav('/verify', { state: { email: form.email.trim() } });
      } else if (d?.token) {
        setSession(d.token, d.user);
        nav('/onboarding');
      }
    } catch (e2) {
      setErr(e2);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Register your organisation"
      lede="One account buys and supplies — every organisation on the platform acts as both buyer and supplier."
      visual={<AuthVisualScene />}
    >
      <form onSubmit={submit} noValidate>
        <Field label="Organisation name" id="reg-org" required>
          <input
            id="reg-org"
            className="input"
            placeholder="e.g. Aakash Precision"
            value={form.orgName}
            onChange={set('orgName')}
            required
          />
        </Field>

        <Field label="Organisation category" required>
          <div className="cat-grid" role="radiogroup" aria-label="Organisation category">
            {CATEGORIES.map((c) => (
              <button
                key={c.value}
                type="button"
                role="radio"
                aria-checked={form.category === c.value}
                className={`cat-card${form.category === c.value ? ' on' : ''}`}
                onClick={() => setForm((f) => ({ ...f, category: c.value }))}
              >
                <c.icon size={20} />
                <span className="cat-label">{c.label}</span>
                <span className="cat-desc">{c.desc}</span>
              </button>
            ))}
          </div>
        </Field>

        <div className="form-grid">
          <Field label="Contact person" id="reg-contact" required>
            <input
              id="reg-contact"
              className="input"
              placeholder="Full name"
              value={form.contactName}
              onChange={set('contactName')}
              required
            />
          </Field>
          <Field label="Contact phone" id="reg-phone">
            <input
              id="reg-phone"
              className="input"
              type="tel"
              inputMode="tel"
              placeholder="10-digit mobile"
              value={form.contactPhone}
              onChange={set('contactPhone')}
            />
          </Field>
        </div>

        <Field label="Work email" id="reg-email" required>
          <input
            id="reg-email"
            className="input"
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            value={form.email}
            onChange={set('email')}
            required
          />
        </Field>

        <div className="form-grid">
          <Field
            label="Password"
            id="reg-pass"
            required
            help="Minimum 8 characters."
          >
            <input
              id="reg-pass"
              className="input"
              type="password"
              autoComplete="new-password"
              value={form.password}
              onChange={set('password')}
              minLength={8}
              required
            />
          </Field>
          <Field
            label="Confirm password"
            id="reg-pass2"
            required
            help={form.confirm && !passwordsMatch ? 'Passwords do not match.' : undefined}
          >
            <input
              id="reg-pass2"
              className="input"
              type="password"
              autoComplete="new-password"
              value={form.confirm}
              onChange={set('confirm')}
              required
            />
          </Field>
        </div>

        {err && (
          <Alert kind="err">
            {err.message}
            {err.pendingBackend && (
              <div className="mt-2">
                <button type="button" className="btn small secondary" onClick={enablePreview}>
                  Open design preview instead
                </button>
              </div>
            )}
          </Alert>
        )}

        <button className="btn block" type="submit" disabled={busy || !valid}>
          <UserPlus size={17} />
          {busy ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <div className="auth-links">
        <span className="small muted">
          Already registered?{' '}
          <Link to="/login">
            Sign in <ArrowRight size={13} style={{ verticalAlign: '-2px' }} />
          </Link>
        </span>
      </div>

      <div className="auth-note">
        <span className="tiny faint">
          After registration you'll confirm a six-digit code sent to your work email.
          A platform administrator approves new organisations before trading begins.
        </span>
      </div>
    </AuthLayout>
  );
}
