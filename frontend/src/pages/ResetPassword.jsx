/**
 * Reset password — consumes the emailed reset token.
 * Token arrives via ?token=… in the emailed link.
 * Calls authApi.resetPassword(); backend pending, errors honest.
 */

import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import AuthCenteredLayout from '../layouts/AuthCenteredLayout.jsx';
import Field from '../components/ui/Field.jsx';
import Alert from '../components/ui/Alert.jsx';
import { resetPassword } from '../services/authApi';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const nav = useNavigate();

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState(null);

  const match = password && password === confirm;

  async function submit(e) {
    e.preventDefault();
    if (!match) return;
    setErr(null);
    setBusy(true);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (e2) {
      setErr(e2);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCenteredLayout
      title="Choose a new password"
      lede="Pick a strong password — at least 8 characters."
    >
      {!token && !done && (
        <Alert kind="warn">
          This page needs a reset token from the email link.{' '}
          <Link to="/forgot-password">Request a new reset link</Link>.
        </Alert>
      )}

      {done ? (
        <>
          <Alert kind="ok">Password updated. You can sign in with your new password now.</Alert>
          <Link className="btn block" to="/login">
            Sign in
          </Link>
        </>
      ) : (
        <form onSubmit={submit} noValidate>
          <Field label="New password" id="rp-pass" required>
            <input
              id="rp-pass"
              className="input"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
          </Field>
          <Field
            label="Confirm new password"
            id="rp-pass2"
            required
            help={confirm && !match ? 'Passwords do not match.' : undefined}
          >
            <input
              id="rp-pass2"
              className="input"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
            />
          </Field>

          {err && (
            <Alert kind="err">
              {err.message}
              {err.pendingBackend && (
                <div className="tiny faint mt-2">
                  This flow needs the authentication backend phase.
                </div>
              )}
            </Alert>
          )}

          <button className="btn block" type="submit" disabled={busy || !match || !token}>
            <ShieldCheck size={17} />
            {busy ? 'Updating…' : 'Update password'}
          </button>
        </form>
      )}
    </AuthCenteredLayout>
  );
}
