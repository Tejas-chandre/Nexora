import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import {
  LayoutDashboard, Boxes, Search, Siren, Inbox, Handshake, ReceiptText,
  Bell, Building2, ShieldCheck, Menu, X, Radio,
} from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { usePreview } from '../context/PreviewContext';
import { useApiRequest } from '../hooks/useApiRequest';
import { getHealth, getUnreadCount } from '../services/catalogApi';
import { Alert } from '../components/ui/Alert.jsx';
import { Badge } from '../components/ui/Badge.jsx';
import { Spinner } from '../components/ui/Spinner.jsx';

const NAV = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/inventory', icon: Boxes, label: 'Inventory' },
  { to: '/broadcasts', icon: Radio, label: 'Broadcast' },
  { to: '/discover', icon: Search, label: 'Discover' },
  { to: '/requests', icon: Siren, label: 'Requests' },
  { to: '/offers', icon: Inbox, label: 'Offers' },
  { to: '/reservations', icon: Handshake, label: 'Reservations' },
  { to: '/transactions', icon: ReceiptText, label: 'Transactions' },
  { to: '/notifications', icon: Bell, label: 'Notifications' },
  { to: '/profile', icon: Building2, label: 'Profile' },
];

/**
 * Authenticated application shell: fixed sidebar on desktop, slide-in
 * drawer + bottom bar on mobile. Shows backend connectivity honestly.
 */
export default function AppLayout() {
  const { user, logout } = useAuth();
  const { preview, disablePreview } = usePreview();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();

  // Close drawer on navigation
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  const health = useApiRequest(getHealth);
  const unread = useApiRequest(getUnreadCount, { skip: !user || preview });

  // Poll the unread count so the topbar badge tracks activity across pages.
  useEffect(() => {
    if (!user || preview) return undefined;
    const t = setInterval(() => unread.reload(), 30000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, preview]);

  const unreadCount = unread.data?.count ?? 0;

  return (
    <div className="app-shell">
      {preview && (
        <div className="preview-banner">
          <div className="row between grow">
            <span>
              <strong>Design preview.</strong> Layout review mode — no live data, no simulated
              success responses. Sign-in and registration need the authentication backend.
            </span>
            <button className="btn small secondary" onClick={disablePreview}>
              Exit preview
            </button>
          </div>
        </div>
      )}

      {/* Desktop sidebar */}
      <aside className="sidebar">
        <div className="sidebar-brand">
          <BrandMark />
          <div>
            <div className="brand-name">NEXORA</div>
            <div className="brand-sub">Platform</div>
          </div>
        </div>
        <nav className="sidebar-nav" aria-label="Application">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} className="side-link">
              <item.icon size={17} strokeWidth={1.9} />
              {item.label}
            </NavLink>
          ))}
          {user?.role === 'admin' && (
            <NavLink to="/admin" className="side-link admin">
              <ShieldCheck size={17} strokeWidth={1.9} />
              Admin console
            </NavLink>
          )}
        </nav>
        <div className="sidebar-foot">
          <BackendStatus health={health} />
          <div className="org-chip">
            <div className="org-avatar" aria-hidden="true">
              {(user?.org_name || user?.email || '?').slice(0, 1).toUpperCase()}
            </div>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="org-name clamp-1">{user?.org_name || user?.email || 'Signed in'}</div>
              <div className="org-role">{roleLabel(user)}</div>
            </div>
          </div>
          <button className="btn small secondary block" onClick={logout}>
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <>
          <div className="drawer-scrim" onClick={() => setDrawerOpen(false)} />
          <aside className="drawer" role="dialog" aria-label="Navigation menu">
            <div className="drawer-head">
              <BrandMark />
              <button className="btn small ghost" onClick={() => setDrawerOpen(false)} aria-label="Close menu">
                <X size={18} />
              </button>
            </div>
            <nav className="drawer-nav">
              {NAV.map((item) => (
                <NavLink key={item.to} to={item.to} className="side-link">
                  <item.icon size={17} strokeWidth={1.9} />
                  {item.label}
                </NavLink>
              ))}
              {user?.role === 'admin' && (
                <NavLink to="/admin" className="side-link admin">
                  <ShieldCheck size={17} strokeWidth={1.9} />
                  Admin console
                </NavLink>
              )}
            </nav>
            <button className="btn small secondary block" onClick={logout}>
              Sign out
            </button>
          </aside>
        </>
      )}

      {/* Main column */}
      <div className="app-main-col">
        <header className="app-topbar">
          <button
            className="btn small ghost burger"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open menu"
          >
            <Menu size={18} />
          </button>
          <div className="app-topbar-org clamp-1">{user?.org_name || user?.email || '—'}</div>
          <NavLink to="/notifications" className="btn small ghost" style={{ position: 'relative' }} aria-label="Notifications">
            <Bell size={17} />
            {unreadCount > 0 && (
              <span
                className="notif-count"
                style={{
                  position: 'absolute', top: 2, right: 2,
                  background: 'var(--accent)', color: '#0b0d12',
                  fontSize: 10, fontWeight: 700, lineHeight: 1,
                  padding: '2px 5px', borderRadius: 999,
                }}
              >
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </NavLink>
        </header>

        <main className="app-main">
          {health.error && !preview && (
            <Alert kind="warn">
              Backend not reachable — pages will show empty states until the server on
              port 5051 is running. <span className="faint">({health.error.message})</span>
            </Alert>
          )}
          <Outlet />
        </main>

        {/* Mobile bottom bar — primary destinations only */}
        <nav className="bottombar" aria-label="Primary">
          {NAV.slice(0, 4).map((item) => (
            <NavLink key={item.to} to={item.to} className="bottom-link">
              <item.icon size={19} strokeWidth={1.9} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}

function BrandMark() {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="28" height="28" rx="6" fill="var(--accent-dim)" stroke="var(--accent-line)" strokeWidth="1.2" />
      <circle cx="15" cy="15" r="5.2" stroke="var(--accent)" strokeWidth="2" fill="none" />
      <path d="M15 4.5v3M15 22.5v3M4.5 15h3M22.5 15h3" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function BackendStatus({ health }) {
  if (health.loading) {
    return (
      <div className="backend-status">
        <Spinner label="" />
        <span>Checking server…</span>
      </div>
    );
  }
  if (health.error) {
    return (
      <div className="backend-status offline">
        <Badge kind="bad">offline</Badge>
        <span className="tiny faint">API on :5051 not reachable</span>
      </div>
    );
  }
  return (
    <div className="backend-status online">
      <Badge kind="ok">online</Badge>
      <span className="tiny faint">API connected</span>
    </div>
  );
}

function roleLabel(user) {
  if (!user) return '';
  if (user.role === 'admin') return 'Administrator';
  const cat = {
    factory: 'Factory / Manufacturing',
    dealer: 'Spare-parts Dealer',
    repair_shop: 'Repair & Maintenance',
  }[user.org_category || user.org_type];
  return cat || 'Organisation';
}
