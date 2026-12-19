import { Link } from 'react-router-dom';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div className="foot-brand">
            <div className="nav-brand">
              <img className="brand-logo" src="/sparex-logo.jpeg" alt="" width="24" height="24" />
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
            <a href="#features">Key features</a>
            <a href="#get-started">Get started</a>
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
