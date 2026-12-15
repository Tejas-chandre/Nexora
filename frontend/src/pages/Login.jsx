/**
 * Login — email + password interface.
 *
 * The authentication backend (JWT issuance) is a separate phase. This page
 * calls authApi.loginWithPassword(), which currently raises a clear
 * "pending backend" error. No demo credentials, no fake success.
 */

import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { LogIn, ArrowRight } from 'lucide-react';
import AuthCenteredLayout from '../layouts/AuthCenteredLayout.jsx';
import Field from '../components/ui/Field.jsx';
import Alert from '../components/ui/Alert.jsx';
import { loginWithPassword } from '../services/authApi';
import { useAuth } from '../context/AuthContext';
import { usePreview } from '../context/PreviewContext';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const { setSession } = useAuth();
  const { enablePreview } = usePreview();
  const nav = useNavigate();
  const location = useLocation();

  const from = location.state?.from || '/dashboard';

  async function submit(e) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      const d = await loginWithPassword(email.trim(), password);
      setSession(d.token, d.user);
      const dest = d.next === 'onboarding' || d.user?.onboarded === false ? '/onboarding' : from;
      nav(dest, { replace: true });
    } catch (e2) {
      setErr(e2);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCenteredLayout
      title="Sign in"
      lede="Access your organisation's inventory, requests and reservations."
    >
      <form onSubmit={submit} noValidate>
        <Field label="Work email" id="login-email" required>
          <input
            id="login-email"
            className="input"
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </Field>
        <Field label="Password" id="login-password" required>
          <input
            id="login-password"
            className="input"
            type="password"
            autoComplete="current-password"
            placeholder="Your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>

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

        <button className="btn block" type="submit" disabled={busy || !email || !password}>
          <LogIn size={17} />
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

      <div className="auth-links">
        <Link to="/forgot-password" className="small">
          Forgot password?
        </Link>

        <span className="faint">·</span>

        <span className="small muted organisation-link">
          New organisation?{" "}
          <Link to="/register">
            Register <ArrowRight size={13} />
          </Link>
        </span>
      </div>

      <div className="auth-note">
        <span className="tiny faint">
          Administrator accounts sign in here and reach the admin console — there is no
          public admin registration.
        </span>
      </div>
    </AuthCenteredLayout>
  );
}
