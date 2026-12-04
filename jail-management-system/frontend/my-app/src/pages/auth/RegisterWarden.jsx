import { useEffect, useState } from 'react';
import { getSetupStatus, addWarden } from '../../api/wardens';
import { useNavigate } from 'react-router-dom';
import '../../styles/RegisterVisitor.css';
import BackButton from '../../components/BackButton';
import { getAuth } from '../../lib/auth';

const RegisterWarden = () => {
  const [formData, setFormData] = useState({
    name: '', // Assuming name is unique for wardens based on your model
    email: '',
    password: '',
    confirmPassword: ''
  });

  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const navigate = useNavigate();

  // A logged-in warden can always add a colleague. Anyone else may only use
  // this page for first-time setup, while no warden exists yet.
  const isWarden = getAuth().role === 'warden';
  const [canRegister, setCanRegister] = useState(isWarden ? true : null); // null = checking

  useEffect(() => {
    if (isWarden) return;
    getSetupStatus()
      .then((data) => setCanRegister(data.needsFirstWarden))
      .catch(() => setCanRegister(false));
  }, [isWarden]);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.name || !formData.email || !formData.password || !formData.confirmPassword) {
      setErrorMessage('Please fill in all fields.');
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    try {
      // Send everything except confirmPassword
      const wardenData = { name: formData.name, email: formData.email, password: formData.password };

      // Allowed without a login only for the very first warden; after that the
      // logged-in warden's token (added automatically) is required.
      const data = await addWarden(wardenData);

      setSuccessMessage(data.message);
      setErrorMessage('');

      setFormData({
        name: '',
        email: '',
        password: '',
        confirmPassword: ''
      });

      // First-time setup: the new warden now logs in. A warden adding a
      // colleague stays on this page, still logged in as themselves.
      if (!isWarden) {
        navigate('/login/warden');
      }
    } catch (error) {
      console.error("Warden registration error:", error);
      setErrorMessage(error.response?.data?.message || 'An error occurred during registration.');
      setSuccessMessage('');
    }
  };

  // A logged-in warden sees this page inside the app frame, without the
  // full-screen gradient of the logged-out setup page.
  const pageClass = isWarden ? 'register-page register-page--in-app' : 'register-page';

  if (canRegister === null) {
    return <div className={pageClass}><div className="register-box">Loading...</div></div>;
  }

  if (!canRegister) {
    return (
      <div className={pageClass}>
        <div className="register-box">
          {!isWarden && <BackButton />}
          <h2 className="register-title">Warden Registration</h2>
          <p className="error-message">
            Warden accounts can only be created by an existing warden. Please log in as a warden and use &quot;Add Warden&quot;.
          </p>
          <div className="login-link">
            <p><span className="login-btn" onClick={() => navigate('/login/warden')}>Go to warden login</span></p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={pageClass}>
      <div className="register-box">
        {!isWarden && <BackButton />}
        <h2 className="register-title">{isWarden ? 'Add Warden' : 'Create the First Warden'}</h2>
        {errorMessage && <p className="error-message">{errorMessage}</p>}
        {successMessage && <p className="success-message">{successMessage}</p>}

        <form className="register-form" onSubmit={handleSubmit}>
          <input
            type="text"
            name="name"
            placeholder="Warden Name (Unique)"
            value={formData.name}
            onChange={handleChange}
            className="form-input"
            required
          />
          <input
            type="email"
            name="email"
            placeholder="Email Address"
            value={formData.email}
            onChange={handleChange}
            className="form-input"
            required
          />
          <input
            type="password"
            name="password"
            placeholder="Password"
            value={formData.password}
            onChange={handleChange}
            className="form-input"
            required
          />
          <input
            type="password"
            name="confirmPassword"
            placeholder="Confirm Password"
            value={formData.confirmPassword}
            onChange={handleChange}
            className="form-input"
            required
          />
          <button type="submit" className="register-btn">Register Warden</button>
        </form>

        {!isWarden && (
          <div className="login-link">
            <p>Already registered? <span className="login-btn" onClick={() => navigate('/login/warden')}>Login here</span></p>
          </div>
        )}
      </div>
    </div>
  );
};

export default RegisterWarden;