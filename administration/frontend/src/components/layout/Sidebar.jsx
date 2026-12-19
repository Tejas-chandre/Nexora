import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Building,
  FileText,
  Settings as SettingsIcon,
  LogOut,
  Users,
} from 'lucide-react';

export default function Sidebar({ onLogout }) {
  const navigate = useNavigate();
  const menuItems = [
    { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
    { name: 'Organizations', href: '/organizations', icon: Building },
    { name: 'Applications', href: '/applications', icon: FileText },
    { name: 'Administrators', href: '/administrators', icon: Users },
    { name: 'Settings', href: '/settings', icon: SettingsIcon },
  ];

  function handleLogout() {
    localStorage.removeItem('adminToken');
    localStorage.removeItem('adminUser');
    onLogout?.();
    navigate('/login', { replace: true });
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <img className="sidebar-logo" src="/sparex-logo.jpeg" alt="NEXORA" width="36" height="36" />
        <h1 className="sidebar-title">NEXORA</h1>
        <span className="sidebar-tag">Admin</span>
      </div>

      <nav className="sidebar-nav">
        {menuItems.map(item => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.name}
              to={item.href}
              className={({ isActive }) =>
                `sidebar-item ${isActive ? 'sidebar-item-active' : ''}`}
            >
              <Icon size={18} />
              <span>{item.name}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="sidebar-footer">
        <button className="sidebar-logout" onClick={handleLogout}>
          <LogOut size={18} />
          <span>Logout</span>
        </button>
      </div>
    </aside>
  );
}