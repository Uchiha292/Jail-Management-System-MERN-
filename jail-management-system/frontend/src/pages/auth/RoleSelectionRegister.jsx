import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { getSetupStatus } from '../../api/wardens';
import AuthLayout from '../../components/AuthLayout';

// Only visitors can sign themselves up. Staff accounts are created by a warden:
// jailers from "Jailers", wardens from "Add warden". The one exception is
// first-time setup, when no warden exists yet and the first one must be created here.
const RoleSelectionRegister = () => {
  // null while checking; then whether the first warden still has to be created
  const [needsFirstWarden, setNeedsFirstWarden] = useState(null);

  useEffect(() => {
    getSetupStatus()
      .then((data) => setNeedsFirstWarden(data.needsFirstWarden))
      .catch(() => setNeedsFirstWarden(false));
  }, []);

  // Visitors are the only ones who can register, so there is nothing to choose.
  if (needsFirstWarden === false) return <Navigate to="/register/visitor" replace />;

  return (
    <AuthLayout title="Register" subtitle="Set up an account." back={{ to: '/', label: 'Home' }}>
      {needsFirstWarden && (
        <div className="role-options">
          <Link to="/register/visitor" className="role-option">
            <span>
              <span className="role-option-title">Visitor</span>
              <span className="role-option-text">Request visits to a prisoner</span>
            </span>
            <span className="role-option-arrow" aria-hidden="true">→</span>
          </Link>
          <Link to="/register/warden" className="role-option">
            <span>
              <span className="role-option-title">First warden</span>
              <span className="role-option-text">First-time setup: no warden account exists yet</span>
            </span>
            <span className="role-option-arrow" aria-hidden="true">→</span>
          </Link>
        </div>
      )}
    </AuthLayout>
  );
};

export default RoleSelectionRegister;
