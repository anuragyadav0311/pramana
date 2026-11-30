import React, { useState, useEffect } from 'react';
import { useAccessibility } from '../../lib/AccessibilityProvider';
import {
  Home,
  LayoutGrid,
  Sparkles,
  Sun,
  Moon,
  Settings,
  User,
  Menu,
  X,
  GraduationCap,
  School,
} from 'lucide-react';

function readStoredUser() {
  try {
    return JSON.parse(localStorage.getItem('pramana-auth-user') || 'null');
  } catch {
    return null;
  }
}

/**
 * LandingNavbar Component
 * Responsive glassmorphic navigation bar for Pramana.
 * Provides direct access to Home, All Puzzles, and Explore,
 * with integrated theme toggle, accessibility settings, and account menu.
 */
export default function LandingNavbar({
  currentView = 'landing',
  onViewChange = () => {},
  theme = 'dark',
  toggleTheme = () => {},
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [user, setUser] = useState(readStoredUser);
  const { setIsOpen: setA11yOpen } = useAccessibility();

  useEffect(() => {
    const sync = () => setUser(readStoredUser());
    window.addEventListener('pramana-auth-change', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('pramana-auth-change', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const isTeacher = user && (user.role === 'teacher' || user.role === 'admin');
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');

  const handleNavClick = (sectionId) => {
    setMobileOpen(false);
    if (sectionId === 'explore') {
      onViewChange('explore');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (sectionId === 'puzzles') {
      onViewChange('puzzles');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (currentView !== 'landing') {
      onViewChange('landing');
      setTimeout(() => {
        const el = document.getElementById(sectionId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }, 50);
    } else {
      const el = document.getElementById(sectionId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const handleOpenAuth = () => {
    setMobileOpen(false);
    window.dispatchEvent(new CustomEvent('pramana:openAuth'));
  };

  const handleOpenA11y = () => {
    setMobileOpen(false);
    if (setA11yOpen) {
      setA11yOpen(true);
    }
  };

  return (
    <header className="landing-navbar">
      <div className="landing-navbar-inner">
        {/* Brand Group */}
        <button
          type="button"
          className="landing-nav-brand"
          onClick={() => handleNavClick('hero')}
          aria-label="Pramana Home"
        >
          <img
            src="/logo.png"
            alt="Pramana Logo"
            className="landing-nav-logo"
            onError={(e) => {
              e.target.style.display = 'none';
            }}
          />
          <div className="landing-nav-title-group">
            <span className="landing-nav-title">Pramana</span>
            <span className="landing-nav-badge">v1.1 Adaptive</span>
          </div>
        </button>

        {/* Primary navigation */}
        <nav aria-label="Main Navigation">
          <ul className="landing-nav-links">
            <li>
              <button
                type="button"
                className={`landing-nav-link-btn ${currentView === 'landing' ? 'active' : ''}`}
                aria-current={currentView === 'landing' ? 'page' : undefined}
                onClick={() => handleNavClick('hero')}
              >
                <Home size={16} />
                <span>Home</span>
              </button>
            </li>
            <li>
              <button
                type="button"
                className={`landing-nav-link-btn ${currentView === 'puzzles' ? 'active' : ''}`}
                aria-current={currentView === 'puzzles' ? 'page' : undefined}
                onClick={() => handleNavClick('puzzles')}
              >
                <LayoutGrid size={16} />
                <span>All Puzzles</span>
              </button>
            </li>
            <li>
              <button
                type="button"
                className={`landing-nav-link-btn ${currentView === 'explore' ? 'active' : ''}`}
                aria-current={currentView === 'explore' ? 'page' : undefined}
                onClick={() => handleNavClick('explore')}
              >
                <Sparkles size={16} />
                <span>Explore</span>
              </button>
            </li>
            {isTeacher && (
              <li>
                <button
                  type="button"
                  className="landing-nav-link-btn"
                  onClick={() => { window.location.href = `${base}/teacher`; }}
                >
                  <GraduationCap size={16} />
                  <span>Teacher Dashboard</span>
                </button>
              </li>
            )}
            {user && !isTeacher && (
              <li>
                <button
                  type="button"
                  className="landing-nav-link-btn"
                  onClick={() => { window.location.href = `${base}/classrooms`; }}
                >
                  <School size={16} />
                  <span>My Classrooms</span>
                </button>
              </li>
            )}
          </ul>
        </nav>

        {/* Right Actions: Theme Toggle, Settings (Gear), and Account Menu */}
        <div className="landing-nav-actions">
          <button
            type="button"
            className="landing-icon-btn"
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label="Toggle Theme"
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>

          <button
            type="button"
            className="landing-icon-btn"
            onClick={handleOpenA11y}
            title="Accessibility & Language Settings"
            aria-label="Settings"
          >
            <Settings size={18} />
          </button>

          <button
            type="button"
            className="landing-icon-btn"
            onClick={handleOpenAuth}
            title={user ? `${user.displayName || user.username} (${user.role})` : 'Account & Login'}
            aria-label="Account"
            style={user ? { width: 'auto', padding: '0 12px', borderRadius: 999, gap: 6, fontSize: '0.82rem', fontWeight: 600 } : undefined}
          >
            <User size={16} />
            {user && <span>{user.displayName || user.username}</span>}
          </button>

          {/* Mobile hamburger toggle */}
          <button
            type="button"
            className="landing-mobile-toggle"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Toggle mobile menu"
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      <div className={`landing-mobile-menu ${mobileOpen ? 'open' : ''}`}>
        <button
          type="button"
          className={`landing-nav-link-btn ${currentView === 'landing' ? 'active' : ''}`}
          aria-current={currentView === 'landing' ? 'page' : undefined}
          onClick={() => handleNavClick('hero')}
        >
          <Home size={16} />
          <span>Home Overview</span>
        </button>
        <button
          type="button"
          className={`landing-nav-link-btn ${currentView === 'puzzles' ? 'active' : ''}`}
          aria-current={currentView === 'puzzles' ? 'page' : undefined}
          onClick={() => handleNavClick('puzzles')}
        >
          <LayoutGrid size={16} />
          <span>All Puzzles & Games</span>
        </button>
        <button
          type="button"
          className={`landing-nav-link-btn ${currentView === 'explore' ? 'active' : ''}`}
          onClick={() => handleNavClick('explore')}
        >
          <Sparkles size={16} />
          <span>Explore learning tools</span>
        </button>
        <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
          <button
            type="button"
            className="landing-nav-link-btn"
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={handleOpenA11y}
          >
            <Settings size={16} />
            <span>Settings</span>
          </button>
          <button
            type="button"
            className="landing-nav-link-btn"
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={handleOpenAuth}
          >
            <User size={16} />
            <span>Account</span>
          </button>
        </div>
      </div>
    </header>
  );
}
