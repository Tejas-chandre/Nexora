import { Link } from 'react-router-dom';

import '../styles/auth-centered.css';

export default function AuthCenteredLayout({ title, lede, children }) {
  return (
    <div className="auth-centered-page">
      <header className="auth-centered-header">
        <Link to="/" className="auth-centered-brand" aria-label="NEXORA Home">
          <img src="/sparex-logo.jpeg" alt="" width="36" height="36" />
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