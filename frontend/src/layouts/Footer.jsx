import { Link } from 'react-router-dom';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div className="foot-brand">
            <div className="nav-brand">
              <svg width="24" height="24" viewBox="0 0 30 30" fill="none" aria-hidden="true">
                <rect x="1" y="1" width="28" height="28" rx="6" fill="var(--accent-dim)" stroke="var(--accent-line)" strokeWidth="1.2" />
                <circle cx="15" cy="15" r="5.2" stroke="var(--accent)" strokeWidth="2" fill="none" />
                <path d="M15 4.5v3M15 22.5v3M4.5 15h3M22.5 15h3" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
              </svg>
              NEXORA
            </div>
            <p>
              A hyper-local network where factories, dealers and repair workshops list,
              discover and hand over spare parts — so a line that stops at noon restarts
              the same afternoon.
            </p>
          </div>
          <div>
            <h4>Platform</h4>
            <Link to="/discover">Part discovery</Link>
            <Link to="/requests">Emergency requests</Link>
            <Link to="/inventory">Inventory</Link>
            <Link to="/reservations">Reservations</Link>
          </div>
          <div>
            <h4>For organisations</h4>
            <Link to="/register">Register</Link>
            <Link to="/login">Sign in</Link>
            <Link to="/register">Verification process</Link>
            <Link to="/login">Admin console</Link>
          </div>
          <div>
            <h4>Resources</h4>
            <a href="#how-it-works">How it works</a>
            <a href="#ecosystem">Ecosystem</a>
            <a href="#trust">Trust &amp; verification</a>
            <a href="#impact">Impact</a>
          </div>
        </div>
        <div className="footer-bottom">
          <span>NEXORA — industrial spare parts exchange.</span>
          <span>Search · Broadcast · Reserve · Hand over</span>
        </div>
      </div>
    </footer>
  );
}
