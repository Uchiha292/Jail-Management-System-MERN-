import { useState } from 'react';
import { resendVerification } from '../api/visitors';

// "Send the link again" for a visitor whose email is not confirmed yet. Shows
// the server's answer (or why it failed) in place of the button.
const ResendVerification = ({ email }) => {
  const [state, setState] = useState({ sending: false, message: '', failed: false });

  const send = async () => {
    setState({ sending: true, message: '', failed: false });
    try {
      const { message } = await resendVerification(email);
      setState({ sending: false, message, failed: false });
    } catch (err) {
      setState({ sending: false, message: err.response?.data?.message || "Couldn't send a new link. Please try again.", failed: true });
    }
  };

  if (state.message && !state.failed) return <p className="ui-hint" role="status">{state.message}</p>;

  return (
    <p className="ui-hint">
      {state.failed && <span role="alert">{state.message} </span>}
      Didn&apos;t get the email?{' '}
      <button type="button" className="ui-link-button" onClick={send} disabled={state.sending}>
        {state.sending ? 'Sending…' : 'Send the link again'}
      </button>
    </p>
  );
};

export default ResendVerification;
