import { Outlet, Link } from 'react-router-dom';

/**
 * Split-screen shell for authentication pages: form on the left, quiet
 * industrial visual panel on the right (hidden on small screens).
 */
export default function AuthLayout({ title, lede, visual, children }) {
  return (
    <div className="auth-wrap">
      <div className="auth-form-side">
        <div className="auth-form-box">
          <Link to="/" className="auth-back faint small">
            ← Back to home
          </Link>
          <h1 className="auth-title">{title}</h1>
          {lede && <p className="auth-lede">{lede}</p>}
          {children}
        </div>
      </div>
      <div className="auth-visual-side">
        <div className="auth-grid-overlay grid-overlay" />
        {visual}
      </div>
    </div>
  );
}
