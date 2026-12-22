import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { verifyEmail } from '../../api/visitors';
import AuthLayout from '../../components/AuthLayout';
import { setAuth } from '../../lib/auth';

// Opened from the link emailed at sign-up (/verify-email?token=…): confirms
// the email and logs the visitor in.
const VerifyEmail = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const navigate = useNavigate();
  const [error, setError] = useState('');
  // The link works once: in development React runs effects twice, and the
  // second call would be refused after the first succeeded.
  const sent = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    verifyEmail(token)
      .then((data) => {
        setAuth({ token: data.token, role: 'visitor', user: data.user });
        navigate('/home', { replace: true });
      })
      .catch((err) => setError(err.response?.data?.message || "Couldn't confirm your email. Please try again."));
  }, [token, navigate]);

  if (!token || error) {
    return (
      <AuthLayout
        title="Email not confirmed"
        subtitle={error || 'This page needs the full link from the email. Open the link again.'}
        back={{ to: '/', label: 'Home' }}
      >
        <Link to="/login" className="ui-button ui-button--primary" style={{ width: '100%' }}>Go to log in</Link>
        <p className="ui-hint" style={{ marginTop: 12 }}>
          Link expired? <Link to="/register/visitor">Sign up again</Link>.
        </p>
      </AuthLayout>
    );
  }

  return <AuthLayout title="Confirming your email" subtitle="One moment…" />;
};

export default VerifyEmail;
