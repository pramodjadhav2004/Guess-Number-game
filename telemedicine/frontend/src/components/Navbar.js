import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import './Navbar.css';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate          = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const roleHome = { patient: '/patient', doctor: '/doctor', admin: '/admin' };

  const navLinks = {
    patient: [
      { to: '/patient',       label: 'Dashboard' },
      { to: '/patient/queue', label: 'Queue Status' },
    ],
    doctor: [
      { to: '/doctor', label: 'Dashboard' },
    ],
    admin: [
      { to: '/admin', label: 'Dashboard' },
    ],
  };

  const links = navLinks[user?.role] || [];

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <nav className="navbar">
      <div className="navbar-inner">
        {/* Brand */}
        <NavLink to={roleHome[user?.role] || '/'} className="navbar-brand">
          🏥 <span>TeleMed</span>
        </NavLink>

        {/* Desktop nav links */}
        <ul className="navbar-links">
          {links.map(({ to, label }) => (
            <li key={to}>
              <NavLink
                to={to}
                className={({ isActive }) =>
                  `navbar-link ${isActive ? 'navbar-link-active' : ''}`
                }
                end={to === '/patient' || to === '/doctor' || to === '/admin'}
              >
                {label}
              </NavLink>
            </li>
          ))}
        </ul>

        {/* User + logout */}
        <div className="navbar-right">
          <div className="navbar-user">
            <span className="navbar-user-name">{user?.name}</span>
            <span className={`navbar-role-badge role-${user?.role}`}>{user?.role}</span>
          </div>
          <button className="btn btn-sm navbar-logout-btn" onClick={handleLogout}>
            Logout
          </button>
          {/* Hamburger */}
          <button
            className="navbar-hamburger"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Toggle menu"
          >
            {menuOpen ? '✕' : '☰'}
          </button>
        </div>
      </div>

      {/* Mobile dropdown */}
      {menuOpen && (
        <div className="navbar-mobile-menu">
          {links.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              className="navbar-mobile-link"
              onClick={() => setMenuOpen(false)}
              end={to === '/patient' || to === '/doctor' || to === '/admin'}
            >
              {label}
            </NavLink>
          ))}
          <button className="navbar-mobile-logout" onClick={handleLogout}>
            Logout
          </button>
        </div>
      )}
    </nav>
  );
}
