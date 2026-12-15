import { useState } from 'react';
import { requestPasswordReset } from '../../api/auth';
import Alert from '../../components/Alert';
import AuthLayout from '../../components/AuthLayout';
import { Field } from '../../components/ui';

// Asks for a reset link. The answer is the same whether or not the email has
// an account, so this page does not reveal who is registered.
const ForgotPassword = () => {
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSending(true);
    try {
      const data = await requestPasswordReset(email);
      setSent(data.message);
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't send the email. Please try again.");
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <AuthLayout title="Check your email" subtitle={sent} back={{ to: '/login', label: 'Back to log in' }}>
        <p className="ui-hint">No email? Check your spam folder, or <button type="button" className="ui-link-button" onClick={() => setSent('')}>try again</button>.</p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter the email you log in with and we'll send you a link to choose a new password."
      back={{ to: '/login', label: 'Back to log in' }}
      footer={<>Jailers can also ask a warden to set a new password for them.</>}
    >
      <Alert tone="error">{error}</Alert>
      <form onSubmit={handleSubmit}>
        <Field id="forgot-email" label="Email">
          <input id="forgot-email" type="email" autoComplete="email" className="ui-input" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </Field>
        <button type="submit" className="ui-button ui-button--primary" disabled={sending}>
          {sending ? 'Sending…' : 'Send reset link'}
        </button>
      </form>
    </AuthLayout>
  );
};

export default ForgotPassword;
