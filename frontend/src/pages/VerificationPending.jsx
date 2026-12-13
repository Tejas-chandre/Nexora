/**
 * Organisation verification status — shown after onboarding while the
 * platform administrator reviews the organisation. Honest state: no
 * fabricated approval, no fake status.
 */

import { Link } from 'react-router-dom';
import { ShieldQuestion, CheckCircle2, Clock3 } from 'lucide-react';
import AuthLayout from '../layouts/AuthLayout.jsx';

export default function VerificationPending() {
  return (
    <AuthLayout
      title="Verification in review"
      lede="A platform administrator reviews each new organisation before trading begins."
      visual={null}
    >
      <div className="verify-steps">
        <div className="verify-step done">
          <CheckCircle2 size={18} />
          <div>
            <b>Account created</b>
            <p>Email verified with the six-digit code.</p>
          </div>
        </div>
        <div className="verify-step done">
          <CheckCircle2 size={18} />
          <div>
            <b>Details submitted</b>
            <p>Location and contact information saved.</p>
          </div>
        </div>
        <div className="verify-step on">
          <Clock3 size={18} />
          <div>
            <b>Administrator review</b>
            <p>
              An administrator approves your organisation category and location. You'll
              be able to list parts and claim requests once approved.
            </p>
          </div>
        </div>
      </div>

      <div className="ob-hint mt-4">
        <ShieldQuestion size={16} />
        <span className="small muted">
          Verification protects the network — buyers can trust that every listed part
          belongs to a real, reviewed organisation.
        </span>
      </div>

      <div className="auth-links">
        <Link to="/" className="small">
          ← Back to home
        </Link>
      </div>
    </AuthLayout>
  );
}
