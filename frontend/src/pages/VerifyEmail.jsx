import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { MailCheck } from 'lucide-react';

import AuthLayout from '../layouts/AuthLayout.jsx';
import OtpInput from '../components/ui/OtpInput.jsx';
import Alert from '../components/ui/Alert.jsx';

import {
  confirmVerificationOtp,
  requestVerificationOtp,
} from '../services/authApi';

import { useAuth } from '../context/AuthContext';
import { usePreview } from '../context/PreviewContext';

export default function VerifyEmail() {
  const location = useLocation();
  const nav = useNavigate();

  const { setSession } = useAuth();
  const { enablePreview } = usePreview();

  const email = location.state?.email || '';

  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const [err, setErr] = useState(null);

  async function submit(e) {
    e?.preventDefault();

    if (code.length !== 6 || busy) return;

    setErr(null);
    setBusy(true);

    try {
      const data = await confirmVerificationOtp(email, code);

      if (data?.token) {
        setSession(data.token, data.user);
        nav('/onboarding');
      } else {
        setErr(new Error('Verification response was incomplete. Please try again.'));
      }
    } catch (error) {
      setErr(error);
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (!email || resending) return;

    setErr(null);
    setResending(true);
    setResent(false);

    try {
      await requestVerificationOtp(email);
      setResent(true);
    } catch (error) {
      setErr(error);
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthLayout
      title="Verify your email"
      lede={
        email
          ? `Enter the six-digit code sent to ${email}. The code expires in a few minutes.`
          : 'Enter the six-digit code sent to your work email.'
      }
    >
      {!email && (
        <Alert kind="info">
          Opened this page directly?{' '}
          <Link to="/register">Register first</Link> — verification starts after
          registration.
        </Alert>
      )}

      <form onSubmit={submit}>
        <OtpInput
          value={code}
          onChange={setCode}
          disabled={busy}
        />

        {code.length === 6 && (
          <button
            className="btn block mt-3"
            type="submit"
            disabled={busy}
          >
            <MailCheck size={17} />
            {busy ? 'Verifying…' : 'Verify email'}
          </button>
        )}
      </form>

      {err && (
        <Alert kind="err">
          {err.message || 'Something went wrong. Please try again.'}

          {err.pendingBackend && (
            <div className="mt-2">
              <button
                type="button"
                className="btn small secondary"
                onClick={enablePreview}
              >
                Open design preview instead
              </button>
            </div>
          )}
        </Alert>
      )}

      {resent && !err && (
        <Alert kind="ok">
          A new code is on its way. Check your inbox.
        </Alert>
      )}

      <div className="auth-links">
        <button
          type="button"
          className="btn-link"
          onClick={resend}
          disabled={resending || !email}
        >
          {resending ? 'Sending…' : 'Resend code'}
        </button>

        <span className="faint">·</span>

        <Link className="small" to="/register">
          Change email / re-register
        </Link>
      </div>
    </AuthLayout>
  );
}