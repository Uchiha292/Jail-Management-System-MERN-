import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { resetPassword } from '../../api/auth';
import Alert from '../../components/Alert';
import AuthLayout from '../../components/AuthLayout';
import { Field } from '../../components/ui';
import { MIN_PASSWORD_LENGTH, PASSWORD_HINT } from '../../lib/passwords';

// Opened from the emailed link (/reset-password?token=…): choose a new password.
const ResetPassword = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (password !== confirm) {
      setError("The two passwords don't match.");
      return;
    }
    setError('');
    setSaving(true);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't change the password. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  if (!token) {
    return (
      <AuthLayout title="Link incomplete" subtitle="This page needs the full link from the reset email. Open the link again, or ask for a new one.">
        <Link to="/forgot-password" className="ui-button ui-button--primary" style={{ width: '100%' }}>Ask for a new link</Link>
      </AuthLayout>
    );
  }

  if (done) {
    return (
      <AuthLayout title="Password changed" subtitle="You can now log in with your new password.">
        <Link to="/login" className="ui-button ui-button--primary" style={{ width: '100%' }}>Log in</Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Choose a new password" back={{ to: '/login', label: 'Back to log in' }}>
      <Alert tone="error">{error}</Alert>
      {error.includes('expired') && (
        <p className="ui-hint" style={{ marginTop: -8, marginBottom: 16 }}>
          <Link to="/forgot-password">Send me a new link</Link>
        </p>
      )}
      <form onSubmit={handleSubmit}>
        <Field id="reset-password" label="New password" hint={PASSWORD_HINT}>
          <input id="reset-password" type="password" autoComplete="new-password" className="ui-input" value={password} onChange={(e) => setPassword(e.target.value)} minLength={MIN_PASSWORD_LENGTH} required autoFocus />
        </Field>
        <Field id="reset-confirm" label="Confirm new password">
          <input id="reset-confirm" type="password" autoComplete="new-password" className="ui-input" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        </Field>
        <button type="submit" className="ui-button ui-button--primary" disabled={saving}>
          {saving ? 'Saving…' : 'Change password'}
        </button>
      </form>
    </AuthLayout>
  );
};

export default ResetPassword;
