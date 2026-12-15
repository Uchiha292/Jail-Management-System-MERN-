import { Link } from 'react-router-dom';
import logo from '../assets/logo.jpeg';
import '../styles/public.css';

// The frame for login and registration: the brand, then one centred card.
// `back` = { to, label } shows a link above the card.
const AuthLayout = ({ title, subtitle, back, children, footer }) => (
  <div className="auth-shell">
    <div className="auth-column">
      <Link to="/" className="public-brand auth-brand">
        <img src={logo} alt="" />
        <span>Jail Management</span>
      </Link>
      {back && <Link to={back.to} className="ui-ghost-link auth-back">← {back.label}</Link>}
      <div className="auth-card">
        <h1 className="auth-title">{title}</h1>
        {subtitle && <p className="auth-subtitle">{subtitle}</p>}
        {children}
      </div>
      {footer && <div className="auth-footer">{footer}</div>}
    </div>
  </div>
);

export default AuthLayout;
