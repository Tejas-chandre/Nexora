/**
 * Forgot password — requests a reset link/code for the account email.
 * Calls authApi.requestPasswordReset(); backend pending, errors honest.
 */

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import AuthCenteredLayout from '../layouts/AuthCenteredLayout.jsx';
import Field from '../components/ui/Field.jsx';
import Alert from '../components/ui/Alert.jsx';
import { requestPasswordReset } from '../services/authApi';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      await requestPasswordReset(email.trim());
      setSent(true);
    } catch (e2) {
      setErr(e2);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCenteredLayout
      title="Reset your password"
      lede="Enter your work email and we'll send a reset link."
    >
      {sent ? (
        <Alert kind="ok">
          If an account exists for {email}, a reset link is on its way. Check your inbox
          — the link expires shortly.
        </Alert>
      ) : (
        <form onSubmit={submit} noValidate>
          <Field label="Work email" id="fp-email" required>
            <input
              id="fp-email"
              className="input"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </Field>

          {err && (
            <Alert kind="err">
              {err.message}
              {err.pendingBackend && (
                <div className="tiny faint mt-2">
                  This flow needs the authentication backend phase. The interface is ready
                  and will connect without changes.
                </div>
              )}
            </Alert>
          )}

          <button className="btn block" type="submit" disabled={busy || !email}>
            <KeyRound size={17} />
            {busy ? 'Sending…' : 'Send reset link'}
          </button>
        </form>
      )}

      <div className="auth-links">
        <Link to="/login" className="small">
          ← Back to sign in
        </Link>
      </div>
    </AuthCenteredLayout>
  );
}
