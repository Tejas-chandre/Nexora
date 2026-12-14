import { Bell, Moon, Sun } from 'lucide-react';

export default function Header({ onThemeToggle, theme }) {
  return (
    <header className="header">
      <div className="header-left">
        <h2 className="header-title">NEXORA Administration</h2>
      </div>

      <div className="header-right">
        <button
          className="btn btn-icon"
          onClick={onThemeToggle}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>

        <button className="btn btn-icon" title="Notifications">
          <Bell size={18} />
        </button>

        <div className="avatar">
          A
        </div>
      </div>
    </header>
  );
}