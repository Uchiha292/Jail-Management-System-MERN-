// components/RoleSelectionRegister.jsx
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import '../styles/RoleSelection.css';

// Only visitors can sign themselves up. Staff accounts are created by a warden:
// jailers from "Manage Jailers", wardens from "Add Warden". The one exception is
// first-time setup, when no warden exists yet and the first one must be created here.
const RoleSelectionRegister = () => {
  const [needsFirstWarden, setNeedsFirstWarden] = useState(false);

  useEffect(() => {
    axios
      .get('http://localhost:5000/api/warden/setup-status')
      .then((response) => setNeedsFirstWarden(response.data.needsFirstWarden))
      .catch(() => setNeedsFirstWarden(false));
  }, []);

  return (
    <div className="role-selection-page">
      <div className="role-selection-container">
        <h1>Register as...</h1>
        <div className="role-buttons">
          <Link to="/register/visitor" className="role-btn visitor-btn">
            <h2>Visitor</h2>
            <p>Request visits to prisoners</p>
          </Link>
          {needsFirstWarden && (
            <Link to="/register/warden" className="role-btn warden-btn">
              <h2>Warden</h2>
              <p>First-time setup: create the first warden account</p>
            </Link>
          )}
        </div>
        <p>Jailer and warden accounts are created by a warden.</p>
        <div className="back-link">
          <Link to="/">Back to Home</Link>
        </div>
      </div>
    </div>
  );
};

export default RoleSelectionRegister;
