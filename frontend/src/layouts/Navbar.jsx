import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  LayoutDashboard, Search, AlertOctagon, Box, ListChecks, Radio, LogOut, Menu, X, Bell, UserCog, User,
} from 'lucide-react';

const LINKS = (role) => [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/inventory', icon: Box, label: 'Inventory' },
  { to: '/discover', icon: Search, label: 'Discover' },
  { to: '/requests', icon: AlertOctagon, label: 'Requests' },
  { to: '/broadcasts', icon: Radio, label: 'Broadcasts' },
  { to: '/reservations', icon: ListChecks, label: 'Reservations' },
  ...(role === 'admin' ? [{ to: '/admin', icon: UserCog, label: 'Admin' }] : []),
];

/** Top bar — public and shared between landing and app. */
export default function Navbar({ isPublic }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <nav className="nav" role="navigation" aria-label="Main">
      <div className="nav-inner">
        <Link to="/" className="nav-brand">
          <svg width="26" height="26" viewBox="0 0 26 26" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <rect width="26" height="26" rx="5" fill="var(--accent-dim)" stroke="var(--accent-line)" strokeWidth="1"/>
            <path d="M7 13h4m-2-4v8m8-4h-4m2-4v8" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round"/>
          </svg>
          NEXORA
        </Link>

        <button className="btn small ghost nav-burger" onClick={() => setOpen(!open)} aria-label="Toggle navigation" aria-expanded={open}>
          {open ? <X size={18} /> : <Menu size={18} />}
        </button>

        <div className={`nav-links${open ? ' open' : ''}`} id="navLinks">
          {isPublic ? (
            <>
              <a className="nav-link" href="#problem">Problem</a>
              <a className="nav-link" href="#how-it-works">How it works</a>
              <a className="nav-link" href="#ecosystem">Ecosystem</a>
              <a className="nav-link" href="#discovery">Discovery</a>
              <a className="nav-link" href="#trust">Trust</a>
              <a className="nav-link" href="#impact">Impact</a>
            </>
          ) : (
            LINKS(user?.role).map((item) => (
              <NavLink key={item.to} to={item.to}>
                <item.icon size={16} />
                {item.label}
              </NavLink>
            ))
          )}
        </div>

        <div className="nav-right">
          {isPublic || !user ? (
            <>
              <Link to="/login" className="btn small ghost nav-auth">Sign in</Link>
              <Link to="/register" className="btn small nav-auth">Register</Link>
            </>
          ) : (
            <>
              {user?.org_name && (
                <div className="nav-user">
                  <span className="org">{user.org_name}</span>
                  <span className="meta">{user.org_type || 'Organisation'}{user.role === 'admin' ? ' · Admin' : ''}</span>
                </div>
              )}
              <Link to="/profile" className="btn small ghost" title="Profile">
                <User size={17} />
              </Link>
              <Link to="/notifications" className="btn small ghost" title="Notifications">
                <Bell size={17} />
              </Link>
              <button className="btn small ghost" onClick={logout} title="Sign out">
                <LogOut size={17} />
              </button>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}

/* ── Internal NavLink wrapper ──────────────────────────────────────────── */
function NavLink({ to, icon, children, label }) {
  return (
    <Link
      to={to}
      className="nav-link"
      style={{ fontWeight: 500 }}
    >
      {icon}
      <span>{children}</span>
    </Link>
  );
}
