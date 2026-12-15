// When a login expires mid-session, lib/auth.js asks here for the password
// again instead of leaving the page, so a half-filled form keeps what was
// typed. Logging in again sends the refused request once more.
import { useEffect, useRef, useState } from 'react';
import { login } from '../api/auth';
import { onSessionExpired, setAuth } from '../lib/auth';
import Alert from './Alert';
import { Dialog, Field } from './ui';

const SessionExpiredDialog = () => {
  const [session, setSession] = useState(null); // { role, user } while asking
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const answer = useRef(null); // { resolve, reject } of the waiting requests

  useEffect(
    () =>
      onSessionExpired(
        (expired) =>
          new Promise((resolve, reject) => {
            answer.current = { resolve, reject };
            setPassword('');
            setError('');
            setSession(expired);
          })
      ),
    []
  );

  const close = (outcome) => {
    setSession(null);
    outcome(answer.current);
    answer.current = null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      // The same account as before: same email, same role.
      const data = await login({ email: session.user.email, password, role: session.role });
      setAuth({ token: data.token, role: data.role, user: data.user });
      close((a) => a?.resolve());
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't reach the server. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={!!session} title="Log in again to continue" onClose={() => close((a) => a?.reject())}>
      <form onSubmit={handleSubmit}>
        <p className="ui-hint" style={{ marginTop: 0 }}>
          Your login expired. Enter your password to carry on where you were; nothing you typed is lost.
        </p>
        <Alert tone="error">{error}</Alert>
        <Field id="relogin-email" label="Email">
          <input id="relogin-email" className="ui-input" value={session?.user?.email ?? ''} readOnly />
        </Field>
        <Field id="relogin-password" label="Password">
          <input
            id="relogin-password"
            type="password"
            className="ui-input"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        <div className="ui-actions">
          <button type="submit" className="ui-button ui-button--primary" disabled={submitting}>
            {submitting ? 'Logging in…' : 'Log in'}
          </button>
          <button type="button" className="ui-button" onClick={() => close((a) => a?.reject())}>
            Log out
          </button>
        </div>
      </form>
    </Dialog>
  );
};

export default SessionExpiredDialog;
