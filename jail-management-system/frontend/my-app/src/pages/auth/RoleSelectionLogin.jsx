import { Link } from 'react-router-dom';
import AuthLayout from '../../components/AuthLayout';

const ROLES = [
  { to: '/login/visitor', title: 'Visitor', text: 'Request visits and follow their status' },
  { to: '/login/jailer', title: 'Jailer', text: 'Prisoners, cells, visit requests and incidents' },
  { to: '/login/warden', title: 'Warden', text: 'Transfers, staff, guidelines and reports' },
];

const RoleSelectionLogin = () => (
  <AuthLayout
    title="Log in"
    subtitle="Who are you logging in as?"
    back={{ to: '/', label: 'Home' }}
    footer={<>New visitor? <Link to="/register/visitor">Create an account</Link></>}
  >
    <div className="role-options">
      {ROLES.map((role) => (
        <Link key={role.to} to={role.to} className="role-option">
          <span>
            <span className="role-option-title">{role.title}</span>
            <span className="role-option-text">{role.text}</span>
          </span>
          <span className="role-option-arrow" aria-hidden="true">→</span>
        </Link>
      ))}
    </div>
  </AuthLayout>
);

export default RoleSelectionLogin;
