import { useEffect, useState } from 'react';
import { getSetupStatus, addWarden } from '../../api/wardens';
import { Link, useNavigate } from 'react-router-dom';
import Alert from '../../components/Alert';
import AuthLayout from '../../components/AuthLayout';
import { Field, PageHeader } from '../../components/ui';
import { getAuth } from '../../lib/auth';
import { MIN_PASSWORD_LENGTH, PASSWORD_HINT } from '../../lib/passwords';

const RegisterWarden = () => {
  const [formData, setFormData] = useState({
    name: '', // unique among wardens
    email: '',
    password: '',
    confirmPassword: '',
    setupToken: '', // first-time setup only: SETUP_TOKEN from the server's .env
  });

  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();

  // A logged-in warden can always add a colleague. Anyone else may only use
  // this page for first-time setup, while no warden exists yet.
  const isWarden = getAuth().role === 'warden';
  const [canRegister, setCanRegister] = useState(isWarden ? true : null); // null = checking
  // False when the server has no SETUP_TOKEN, so setup cannot work yet.
  const [setupEnabled, setSetupEnabled] = useState(true);

  useEffect(() => {
    if (isWarden) return;
    getSetupStatus()
      .then((data) => {
        setCanRegister(data.needsFirstWarden);
        setSetupEnabled(data.setupEnabled !== false);
      })
      .catch(() => setCanRegister(false));
  }, [isWarden]);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.name || !formData.email || !formData.password || !formData.confirmPassword) {
      setErrorMessage('Please fill in every field.');
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      // Send everything except confirmPassword
      const wardenData = { name: formData.name, email: formData.email, password: formData.password };
      if (!isWarden) wardenData.setupToken = formData.setupToken.trim();

      // Allowed without a login only for the very first warden; after that the
      // logged-in warden's token (added automatically) is required.
      const data = await addWarden(wardenData);

      setSuccessMessage(isWarden ? `${wardenData.name} can now log in as a warden.` : data.message);
      setErrorMessage('');

      setFormData({
        name: '',
        email: '',
        password: '',
        confirmPassword: '',
        setupToken: '',
      });

      // First-time setup: the new warden now logs in. A warden adding a
      // colleague stays on this page, still logged in as themselves.
      if (!isWarden) {
        navigate('/login');
      }
    } catch (error) {
      console.error("Warden registration error:", error);
      setErrorMessage(error.response?.data?.message || "Couldn't create the warden account.");
      setSuccessMessage('');
    } finally {
      setSubmitting(false);
    }
  };

  const form = (
    <form onSubmit={handleSubmit}>
      {!isWarden && (
        <Field id="warden-setup-token" label="Setup token" hint="The SETUP_TOKEN value from the server's .env file.">
          <input id="warden-setup-token" type="password" name="setupToken" autoComplete="off" className="ui-input" value={formData.setupToken} onChange={handleChange} required />
        </Field>
      )}
      <Field id="warden-name" label="Full name" hint="Must be different from every other warden's name.">
        <input id="warden-name" name="name" className="ui-input" value={formData.name} onChange={handleChange} required />
      </Field>
      <Field id="warden-email" label="Email">
        <input id="warden-email" type="email" name="email" autoComplete="off" className="ui-input" value={formData.email} onChange={handleChange} required />
      </Field>
      <Field id="warden-password" label="Password" hint={PASSWORD_HINT}>
        <input id="warden-password" type="password" name="password" autoComplete="new-password" className="ui-input" value={formData.password} onChange={handleChange} minLength={MIN_PASSWORD_LENGTH} required />
      </Field>
      <Field id="warden-confirm" label="Confirm password">
        <input id="warden-confirm" type="password" name="confirmPassword" autoComplete="new-password" className="ui-input" value={formData.confirmPassword} onChange={handleChange} required />
      </Field>
      <div className="ui-actions" style={{ marginTop: 0 }}>
        <button type="submit" className="ui-button ui-button--primary" disabled={submitting}>
          {submitting ? 'Creating…' : isWarden ? 'Add warden' : 'Create warden account'}
        </button>
      </div>
    </form>
  );

  // A logged-in warden adds a colleague inside the app.
  if (isWarden) {
    return (
      <div className="ui-page ui-page--narrow">
        <PageHeader title="Add a warden" subtitle="Wardens can manage staff, transfers, guidelines and reports." />
        <Alert tone="error" onDismiss={() => setErrorMessage('')}>{errorMessage}</Alert>
        <Alert tone="success" onDismiss={() => setSuccessMessage('')}>{successMessage}</Alert>
        <div className="ui-card">{form}</div>
      </div>
    );
  }

  if (canRegister === null) {
    return <AuthLayout title="Warden setup" subtitle="Checking…" />;
  }

  if (!canRegister) {
    return (
      <AuthLayout
        title="Warden accounts"
        subtitle="Warden accounts are created by an existing warden, from Add warden in the app."
        back={{ to: '/', label: 'Home' }}
      >
        <Link to="/login" className="ui-button ui-button--primary" style={{ width: '100%' }}>Go to log in</Link>
      </AuthLayout>
    );
  }

  if (!setupEnabled) {
    return (
      <AuthLayout
        title="Warden setup is turned off"
        subtitle="Whoever runs the server sets SETUP_TOKEN (at least 16 characters) in its .env file and restarts it. Then come back here with that token."
        back={{ to: '/register', label: 'Back' }}
      />
    );
  }

  return (
    <AuthLayout
      title="Create the first warden"
      subtitle="First-time setup. This account can then add jailers and other wardens."
      back={{ to: '/register', label: 'Back' }}
      footer={<>Already set up? <Link to="/login">Log in</Link></>}
    >
      <Alert tone="error">{errorMessage}</Alert>
      <Alert tone="success">{successMessage}</Alert>
      {form}
    </AuthLayout>
  );
};

export default RegisterWarden;
