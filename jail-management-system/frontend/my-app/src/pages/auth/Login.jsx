import { useState } from 'react';
import { loginVisitor } from '../../api/visitors';
import { loginJailer } from '../../api/jailers';
import { loginWarden } from '../../api/wardens';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Alert from '../../components/Alert';
import AuthLayout from '../../components/AuthLayout';
import { Field } from '../../components/ui';
import { setAuth } from '../../lib/auth';

// Per-role login request, where to go afterwards, and which key of the
// response holds the user's details.
const LOGIN_CONFIG = {
  warden: {
    login: loginWarden,
    redirectPath: '/warden/home',
    userKey: 'warden',
    title: 'Warden login',
  },
  jailer: {
    login: loginJailer,
    redirectPath: '/jailer/home',
    userKey: 'jailer',
    title: 'Jailer login',
  },
  visitor: {
    login: loginVisitor,
    redirectPath: '/home',
    userKey: 'visitor',
    title: 'Visitor login',
  },
};

const Login = () => {
  const { userType } = useParams();
  const navigate = useNavigate();
  // Hooks must run on every render, so they come before the early return below.
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [submitting, setSubmitting] = useState(false);
  // Set when lib/auth.js logged the user out because the account was deactivated.
  const [searchParams] = useSearchParams();
  const [errorMessage, setErrorMessage] = useState(
    searchParams.get('reason') === 'deactivated' ? 'Your account has been deactivated. Contact a warden.' : ''
  );

  const config = LOGIN_CONFIG[userType];

  if (!config) {
    return (
      <AuthLayout title="Page not found" subtitle="That login page doesn't exist." back={{ to: '/login', label: 'Choose your role' }}>
        <Link to="/login" className="ui-button ui-button--primary" style={{ width: '100%' }}>Choose your role</Link>
      </AuthLayout>
    );
  }

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSubmitting(true);

    try {
      const data = await config.login(formData);
      setAuth({
        token: data.token,
        role: userType,
        user: data[config.userKey],
      });
      navigate(config.redirectPath);
    } catch (error) {
      setErrorMessage(error.response?.data?.message || 'Wrong email or password, or the server could not be reached.');
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title={config.title}
      subtitle="Welcome back. Log in to continue."
      back={{ to: '/login', label: 'Choose another role' }}
      footer={userType === 'visitor' && <>New here? <Link to="/register/visitor">Create a visitor account</Link></>}
    >
      <Alert tone="error">{errorMessage}</Alert>
      <form onSubmit={handleSubmit}>
        <Field id="login-email" label="Email">
          <input id="login-email" type="email" name="email" autoComplete="email" className="ui-input" value={formData.email} onChange={handleChange} required autoFocus />
        </Field>
        <Field id="login-password" label="Password">
          <input id="login-password" type="password" name="password" autoComplete="current-password" className="ui-input" value={formData.password} onChange={handleChange} required />
        </Field>
        <button type="submit" className="ui-button ui-button--primary" disabled={submitting}>
          {submitting ? 'Logging in…' : 'Log in'}
        </button>
      </form>
    </AuthLayout>
  );
};

export default Login;
