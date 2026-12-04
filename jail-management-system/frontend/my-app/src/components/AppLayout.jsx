import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { clearAuth, getAuth, HOME_BY_ROLE } from '../lib/auth';
import { NAVIGATION, ROLE_LABEL } from './navigation';
import { useToast } from './Toasts';
import logo from '../assets/logo.jpeg';
import '../styles/AppLayout.css';

// The frame around every logged-in page: a sidebar with the role's menu and
// the user's name and logout, and the page itself on the right. On narrow
// screens the sidebar becomes a menu that slides in from a top bar.
//
// Logged out, it renders the page alone: public pages (guidelines,
// first-warden setup) still open, and ProtectedRoute redirects the rest.
const AppLayout = () => {
  const { role, user } = getAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const toast = useToast();

  // Close the mobile menu after moving to another page.
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  const sections = NAVIGATION[role];
  if (!sections) {
    // Logged out: render the page bare. For a protected page that page is
    // ProtectedRoute, which sends the visitor to the login page.
    return <Outlet />;
  }

  const handleLogout = async () => {
    // Send any change still waiting for its Undo to run out while the user is logged in.
    await toast.flush();
    clearAuth();
    navigate('/');
  };

  const initials = (user?.name || ROLE_LABEL[role])
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('');

  return (
    <div className={`app-shell${menuOpen ? ' app-shell--menu-open' : ''}`}>
      <header className="app-topbar">
        <button
          type="button"
          className="app-menu-button"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          aria-controls="app-sidebar"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span aria-hidden="true">{menuOpen ? '✕' : '☰'}</span>
        </button>
        <Link to={HOME_BY_ROLE[role]} className="app-brand">
          <img src={logo} alt="" className="app-brand-logo" />
          <span>Jail Management</span>
        </Link>
      </header>

      <aside id="app-sidebar" className="app-sidebar">
        <Link to={HOME_BY_ROLE[role]} className="app-brand app-sidebar-brand">
          <img src={logo} alt="" className="app-brand-logo" />
          <span>Jail Management</span>
        </Link>

        <nav className="app-nav" aria-label="Main">
          {sections.map((section, index) => (
            <div className="app-nav-section" key={section.title ?? index}>
              {section.title && <p className="app-nav-title">{section.title}</p>}
              <ul>
                {section.items.map((item) => (
                  <li key={item.to}>
                    <NavLink to={item.to} end={item.end} className="app-nav-link">
                      {item.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="app-user">
          <span className="app-user-avatar" aria-hidden="true">{initials}</span>
          <div className="app-user-text">
            <span className="app-user-name">{user?.name || 'Signed in'}</span>
            <span className="app-user-role">{ROLE_LABEL[role]}</span>
          </div>
          <button type="button" className="app-logout" onClick={handleLogout}>
            Log out
          </button>
        </div>
      </aside>

      {menuOpen && <div className="app-backdrop" onClick={() => setMenuOpen(false)} aria-hidden="true" />}

      <main className="app-main">
        <Outlet />
      </main>
    </div>
  );
};

export default AppLayout;
