import { useState } from 'react';
import { registerVisitor, googleSignIn } from '../../api/visitors';
import { GoogleOAuthProvider, GoogleLogin } from '@react-oauth/google';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { setAuth } from '../../lib/auth';
import Alert from '../../components/Alert';
import ResendVerification from '../../components/ResendVerification';
import AuthLayout from '../../components/AuthLayout';
import { Field } from '../../components/ui';
import { MIN_PASSWORD_LENGTH, PASSWORD_HINT } from '../../lib/passwords';

// Google sign-in shows only when a client ID is configured (frontend .env).
// It must be the same ID as GOOGLE_CLIENT_ID in backend/.env.
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

const RegisterVisitor = () => {
  // Sent here by "Continue with Google" on the login page for an email with no
  // account yet: start with Google's name and email filled in. Google's
  // credential is sent with the form: for the same email, the server then
  // counts the email as confirmed and logs the visitor in at once.
  const google = useLocation().state?.google;
  const [googleCredential, setGoogleCredential] = useState(google?.credential ?? '');
  // Set once the account is made and waits for the emailed link: { email, message }
  const [sent, setSent] = useState(null);
  const [formData, setFormData] = useState({
    name: google?.name ?? '',
    email: google?.email ?? '',
    contact: '',
    password: '',
    confirmPassword: '',
    cnic: ''
  });

  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState(
    google ? 'Google account recognised. Fill in the rest of the form to finish registering.' : ''
  );
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.name || !formData.email || !formData.contact || !formData.password || !formData.confirmPassword || !formData.cnic) {
      setErrorMessage('Please fill in every field.');
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await registerVisitor({ ...formData, ...(googleCredential ? { googleCredential } : {}) });
      setErrorMessage('');
      if (data.token) {
        // Email confirmed by Google: logged in already
        setAuth({ token: data.token, role: 'visitor', user: data.user ?? data.visitor });
        navigate('/home');
        return;
      }
      setSent({ email: data.email, message: data.message });
    } catch (error) {
      setErrorMessage(error.response?.data?.message || "Couldn't create your account. Please try again.");
      setSuccessMessage('');
      setSubmitting(false);
    }
  };

  // Google can sign in an existing visitor, but cannot create an account:
  // registration needs a CNIC and contact number. For a new email, the backend
  // answers 404 with the Google name and email, which we put into the form.
  const handleGoogleSuccess = async ({ credential }) => {
    try {
      const signedIn = await googleSignIn(credential);
      setAuth({ token: signedIn.token, role: 'visitor', user: signedIn.visitor });
      navigate('/home');
    } catch (error) {
      const data = error.response?.data;
      if (error.response?.status === 404 && data?.email) {
        setGoogleCredential(credential);
        setFormData((current) => ({ ...current, name: current.name || data.name || '', email: data.email }));
        setErrorMessage('');
        setSuccessMessage('Google account recognised. Fill in the rest of the form to finish registering.');
      } else {
        setErrorMessage(data?.message || 'Google sign-in failed. Please try again.');
        setSuccessMessage('');
      }
    }
  };

  const field = (name, label, props = {}, hint) => (
    <Field id={`register-${name}`} label={label} hint={hint}>
      <input
        id={`register-${name}`}
        name={name}
        className="ui-input"
        value={formData[name]}
        onChange={handleChange}
        required
        {...props}
      />
    </Field>
  );

  if (sent) {
    return (
      <AuthLayout title="Check your email" subtitle={sent.message} back={{ to: '/', label: 'Home' }}>
        <ResendVerification email={sent.email} />
        <Link to="/login" className="ui-button ui-button--primary" style={{ width: '100%', marginTop: 12 }}>Go to log in</Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Create a visitor account"
      subtitle="Register once, then request visits and follow their status online."
      back={{ to: '/', label: 'Home' }}
      footer={<>Already registered? <Link to="/login">Log in</Link></>}
    >
      <Alert tone="error">{errorMessage}</Alert>
      <Alert tone="success">{successMessage}</Alert>

      {GOOGLE_CLIENT_ID && (
        <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
          <div className="auth-google">
            <GoogleLogin
              text="continue_with"
              onSuccess={handleGoogleSuccess}
              onError={() => {
                setErrorMessage('Google sign-in failed. Please try again.');
                setSuccessMessage('');
              }}
            />
          </div>
          <p className="auth-divider">or register with email</p>
        </GoogleOAuthProvider>
      )}

      <form onSubmit={handleSubmit}>
        {field('name', 'Full name', { autoComplete: 'name' })}
        {field('email', 'Email', { type: 'email', autoComplete: 'email' })}
        {/* The server checks these formats too (backend/services/validation.js) and has the final say. */}
        {field('contact', 'Mobile number', {
          type: 'tel',
          autoComplete: 'tel',
          placeholder: '0300-1234567',
          pattern: '\\s*(\\+92|0092|0)[\\s\\-]*3[\\d\\s\\-]{9,12}\\s*',
          title: 'A Pakistani mobile number, such as 0300-1234567 or +92 300 1234567',
        }, 'A Pakistani mobile number, such as 0300-1234567.')}
        {field('cnic', 'CNIC', {
          placeholder: '35202-1234567-1',
          inputMode: 'numeric',
          pattern: '\\s*\\d{5}[\\s\\-]?\\d{7}[\\s\\-]?\\d\\s*',
          title: '13 digits, such as 35202-1234567-1',
        }, 'Your national ID card number: 13 digits. Staff check it when you arrive.')}
        {field('password', 'Password', { type: 'password', autoComplete: 'new-password', minLength: MIN_PASSWORD_LENGTH }, PASSWORD_HINT)}
        {field('confirmPassword', 'Confirm password', { type: 'password', autoComplete: 'new-password' })}
        <button type="submit" className="ui-button ui-button--primary" disabled={submitting}>
          {submitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>
    </AuthLayout>
  );
};

export default RegisterVisitor;
