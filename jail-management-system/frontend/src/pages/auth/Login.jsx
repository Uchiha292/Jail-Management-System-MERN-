import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { GoogleLogin, GoogleOAuthProvider } from '@react-oauth/google';
import { login } from '../../api/auth';
import { googleSignIn } from '../../api/visitors';
import Alert from '../../components/Alert';
import ResendVerification from '../../components/ResendVerification';
import AuthLayout from '../../components/AuthLayout';
import { Field } from '../../components/ui';
import { getAuth, HOME_BY_ROLE, setAuth } from '../../lib/auth';

// Google sign-in shows only when a client ID is configured (frontend .env).
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

const ROLE_CHOICES = {
  warden: { title: 'Warden', text: 'Transfers, staff, guidelines and reports' },
  jailer: { title: 'Jailer', text: 'Prisoners, cells, visit requests and incidents' },
  visitor: { title: 'Visitor', text: 'Your visit requests' },
};

// One login page for wardens, jailers and visitors: the server finds the
// account by email. If the email has more than one kind of account, the user
// picks which one to use.
const Login = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [submitting, setSubmitting] = useState(false);
  const [roles, setRoles] = useState(null); // set when the server asks which account to use
  // Set when the visitor account has not confirmed its email: offers a new link.
  const [unconfirmedEmail, setUnconfirmedEmail] = useState('');
  // Set when lib/auth.js logged the user out, to say why.
  const [errorMessage, setErrorMessage] = useState(
    {
      deactivated: 'Your account has been deactivated. Contact a warden.',
      'password-changed': 'Your password was changed, so you were logged out. Log in with the new password.',
      'session-ended': 'You were logged out because your password or your access changed. Log in again.',
    }[searchParams.get('reason')] ?? ''
  );

  // Already logged in: nothing to do here.
  const current = getAuth();
  if (current.token) return <Navigate to={HOME_BY_ROLE[current.role] ?? '/'} replace />;

  // The page a logged-out user was sent here from, if any.
  const from = location.state?.from;

  const finish = ({ token, role, user }) => {
    setAuth({ token, role, user });
    navigate(from || HOME_BY_ROLE[role], { replace: true });
  };

  const submit = async (role) => {
    setErrorMessage('');
    setUnconfirmedEmail('');
    setSubmitting(true);
    try {
      finish(await login({ ...formData, role }));
    } catch (error) {
      const data = error.response?.data;
      if (error.response?.status === 409 && data?.code === 'CHOOSE_ROLE') {
        setRoles(data.roles);
      } else if (data?.code === 'EMAIL_NOT_VERIFIED') {
        setErrorMessage(data.message);
        setUnconfirmedEmail(data.email);
      } else {
        setErrorMessage(data?.message || "Couldn't reach the server. Check your connection and try again.");
      }
      setSubmitting(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    submit();
  };

  // Google signs in existing visitor accounts. A Google email with no account
  // goes to registration with the name and email filled in; the credential
  // goes along too, so the new account's email counts as confirmed.
  const handleGoogle = async ({ credential }) => {
    setErrorMessage('');
    setUnconfirmedEmail('');
    try {
      const data = await googleSignIn(credential);
      finish({ token: data.token, role: 'visitor', user: data.visitor });
    } catch (error) {
      const data = error.response?.data;
      if (error.response?.status === 404 && data?.email) {
        navigate('/register/visitor', { state: { google: { email: data.email, name: data.name, credential } } });
      } else if (data?.code === 'EMAIL_NOT_VERIFIED') {
        setErrorMessage(data.message);
        setUnconfirmedEmail(data.email);
      } else {
        setErrorMessage(data?.message || 'Google sign-in failed. Please try again.');
      }
    }
  };

  if (roles) {
    return (
      <AuthLayout title="Choose an account" subtitle={`${formData.email} has more than one kind of account. Which do you want to use?`}>
        <Alert tone="error">{errorMessage}</Alert>
        <div className="role-options">
          {roles.map((role) => (
            <button key={role} type="button" className="role-option" onClick={() => submit(role)} disabled={submitting}>
              <span>
                <span className="role-option-title">{ROLE_CHOICES[role]?.title ?? role}</span>
                <span className="role-option-text">{ROLE_CHOICES[role]?.text}</span>
              </span>
              <span className="role-option-arrow" aria-hidden="true">→</span>
            </button>
          ))}
        </div>
        <button type="button" className="ui-link-button" style={{ marginTop: 16 }} onClick={() => setRoles(null)}>
          ← Use a different email
        </button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Log in"
      subtitle="Visitors, jailers and wardens all log in here."
      back={{ to: '/', label: 'Home' }}
      footer={<>New visitor? <Link to="/register/visitor">Create an account</Link></>}
    >
      <Alert tone="error">{errorMessage}</Alert>
      {unconfirmedEmail && <ResendVerification key={unconfirmedEmail} email={unconfirmedEmail} />}

      {GOOGLE_CLIENT_ID && (
        <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
          <div className="auth-google">
            <GoogleLogin text="continue_with" onSuccess={handleGoogle} onError={() => setErrorMessage('Google sign-in failed. Please try again.')} />
          </div>
          <p className="auth-divider">or log in with email</p>
        </GoogleOAuthProvider>
      )}

      <form onSubmit={handleSubmit}>
        <Field id="login-email" label="Email">
          <input
            id="login-email"
            type="email"
            name="email"
            autoComplete="email"
            className="ui-input"
            value={formData.email}
            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            required
            autoFocus
          />
        </Field>
        <div className="ui-field">
          <div className="auth-label-row">
            <label className="ui-label" htmlFor="login-password">Password</label>
            <Link to="/forgot-password" className="auth-small-link">Forgot password?</Link>
          </div>
          <input
            id="login-password"
            type="password"
            name="password"
            autoComplete="current-password"
            className="ui-input"
            value={formData.password}
            onChange={(e) => setFormData({ ...formData, password: e.target.value })}
            required
          />
        </div>
        <button type="submit" className="ui-button ui-button--primary" disabled={submitting}>
          {submitting ? 'Logging in…' : 'Log in'}
        </button>
      </form>
    </AuthLayout>
  );
};

export default Login;
