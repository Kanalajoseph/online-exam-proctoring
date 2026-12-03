import { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import Icon from './Icon.jsx';

const NAV = {
  student: [
    { to: '/student', label: 'My exams', icon: 'book', end: true },
    { to: '/student/guide', label: 'Exam guidelines', icon: 'info' },
  ],
  instructor: [
    { to: '/instructor', label: 'Dashboard', icon: 'home', end: true },
    { to: '/instructor/attempts', label: 'Attempts & reports', icon: 'list' },
  ],
};

export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export function Logo({ light }) {
  return (
    <Link to="/" className={`logo ${light ? 'light' : ''}`}>
      <span className="logo-mark"><Icon name="eye" size={18} /></span>
      <span>Proctor<b>Eye</b></span>
    </Link>
  );
}

/** Application shell: sidebar navigation + content area. */
export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const items = NAV[user.role] || [];

  return (
    <div className={`shell ${open ? 'nav-open' : ''}`}>
      <aside className="sidebar" onClick={() => setOpen(false)}>
        <Logo light />
        <nav>
          <div className="nav-label">{user.role === 'instructor' ? 'Instructor' : 'Student'}</div>
          {items.map((it) => (
            <NavLink key={it.to} to={it.to} end={it.end} className="nav-item">
              <Icon name={it.icon} /> {it.label}
            </NavLink>
          ))}
        </nav>
        <div className="privacy-note">
          <Icon name="lock" size={14} />
          <span>Video is analysed on-device. Only event records reach the server.</span>
        </div>
        <div className="user-card">
          <div className="avatar">{initials(user.name)}</div>
          <div className="user-meta">
            <div className="user-name">{user.name}</div>
            <div className="user-role">{user.role}</div>
          </div>
          <button className="icon-btn" title="Log out" onClick={logout}><Icon name="logout" /></button>
        </div>
      </aside>
      <div className="content">
        <button className="mobile-menu icon-btn" onClick={() => setOpen((o) => !o)} aria-label="Menu"><Icon name="menu" /></button>
        <div key={loc.pathname} className="fade-in">{children}</div>
      </div>
    </div>
  );
}

export function PageHeader({ crumbs = [], title, subtitle, actions }) {
  return (
    <div className="page-header">
      <div>
        {crumbs.length > 0 && (
          <div className="crumbs">
            {crumbs.map((c, i) => (
              <span key={i}>
                {c.to ? <Link to={c.to}>{c.label}</Link> : <span>{c.label}</span>}
                {i < crumbs.length - 1 && <Icon name="chevronRight" size={14} />}
              </span>
            ))}
          </div>
        )}
        <h1>{title}</h1>
        {subtitle && <p className="subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="header-actions">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon = 'info', title, children }) {
  return (
    <div className="empty">
      <div className="empty-icon"><Icon name={icon} size={26} /></div>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}

export function Spinner({ label }) {
  return <div className="spinner-wrap"><span className="spinner" />{label && <span>{label}</span>}</div>;
}
