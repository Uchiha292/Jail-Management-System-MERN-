import { Link } from 'react-router-dom';
import logo from '../assets/logo.jpeg';
import '../styles/public.css';

// The frame for pages open to everyone (landing, guidelines when logged out):
// a top bar with the brand and Log in / Register.
const PublicLayout = ({ children }) => (
  <div className="public-shell">
    <header className="public-topbar">
      <Link to="/" className="public-brand">
        <img src={logo} alt="" />
        <span>Jail Management</span>
      </Link>
      <nav className="public-nav" aria-label="Account">
        <Link to="/login" className="ui-button">Log in</Link>
        <Link to="/register" className="ui-button ui-button--primary">Register</Link>
      </nav>
    </header>
    <main className="public-main">{children}</main>
  </div>
);

export default PublicLayout;
