import { Link } from 'react-router-dom';

import '../styles/auth-centered.css';

export default function AuthCenteredLayout({ title, lede, children }) {
  return (
    <div className="auth-centered-page">
      <header className="auth-centered-header">
        <Link to="/" className="auth-centered-brand" aria-label="NEXORA Home">
          <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <rect width="32" height="32" rx="8" fill="currentColor" />
            <path
              d="M8 16L14 22L24 10"
              stroke="var(--color-bg)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>NEXORA</span>
        </Link>
      </header>

      <main className="auth-centered-main">
        <div className="auth-centered-card">
          <div className="auth-centered-head">
            <h1 className="auth-centered-title">{title}</h1>
            {lede && <p className="auth-centered-lede">{lede}</p>}
          </div>

          <div className="auth-centered-body">
            {children}
          </div>
        </div>
      </main>

      <footer className="auth-centered-footer">
        <p>&copy; {new Date().getFullYear()} NEXORA. Industrial spare parts exchange.</p>
      </footer>
    </div>
  );
}