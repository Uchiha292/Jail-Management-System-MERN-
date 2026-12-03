import { useState } from 'react';
import axios from 'axios';
import { GoogleOAuthProvider, GoogleLogin } from '@react-oauth/google';
import { useNavigate } from 'react-router-dom';
import '../../styles/RegisterVisitor.css';
import { setAuth } from '../../lib/auth';
import BackButton from '../../components/BackButton';

// Google sign-in shows only when a client ID is configured (frontend .env).
// It must be the same ID as GOOGLE_CLIENT_ID in backend/.env.
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

const RegisterVisitor = () => {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    contact: '',
    password: '',
    confirmPassword: '',
    cnic: ''
  });

  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const navigate = useNavigate();

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.name || !formData.email || !formData.contact || !formData.password || !formData.confirmPassword || !formData.cnic) {
      setErrorMessage('Please fill in all fields.');
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    try {
      const response = await axios.post('/api/visitors/register', formData);
      setSuccessMessage(response.data.message);
      setErrorMessage('');
      setAuth({ token: response.data.token, role: 'visitor', user: response.data.visitor });

      setFormData({
        name: '',
        email: '',
        contact: '',
        password: '',
        confirmPassword: '',
        cnic: ''
      });

      navigate('/home');
    } catch (error) {
      setErrorMessage(error.response ? error.response.data.message : 'An error occurred.');
      setSuccessMessage('');
    }
  };

  // Google can sign in an existing visitor, but cannot create an account:
  // registration needs a CNIC and contact number. For a new email, the backend
  // answers 404 with the Google name and email, which we put into the form.
  const handleGoogleSuccess = async ({ credential }) => {
    try {
      const response = await axios.post('/api/visitors/google', { credential });
      setAuth({ token: response.data.token, role: 'visitor', user: response.data.visitor });
      navigate('/home');
    } catch (error) {
      const data = error.response?.data;
      if (error.response?.status === 404 && data?.email) {
        setFormData((current) => ({ ...current, name: current.name || data.name || '', email: data.email }));
        setErrorMessage('');
        setSuccessMessage('Google account recognised. Fill in the rest of the form to finish registering.');
      } else {
        setErrorMessage(data?.message || 'Google sign-in failed. Please try again.');
        setSuccessMessage('');
      }
    }
  };

  return (
      <div className="register-page">
        <div className="register-box">
        <BackButton />
          <h2 className="register-title">Register as Visitor</h2>
          {errorMessage && <p className="error-message">{errorMessage}</p>}
          {successMessage && <p className="success-message">{successMessage}</p>}

          <form className="register-form" onSubmit={handleSubmit}>
            <input
              type="text"
              name="name"
              placeholder="Full Name"
              value={formData.name}
              onChange={handleChange}
              className="form-input"
            />
            <input
              type="email"
              name="email"
              placeholder="Email Address"
              value={formData.email}
              onChange={handleChange}
              className="form-input"
            />
            <input
              type="text"
              name="contact"
              placeholder="Contact Number"
              value={formData.contact}
              onChange={handleChange}
              className="form-input"
            />
            <input
              type="password"
              name="password"
              placeholder="Password"
              value={formData.password}
              onChange={handleChange}
              className="form-input"
            />
            <input
              type="password"
              name="confirmPassword"
              placeholder="Confirm Password"
              value={formData.confirmPassword}
              onChange={handleChange}
              className="form-input"
            />
            <input
              type="text"
              name="cnic"
              placeholder="CNIC (Without Dashes)"
              value={formData.cnic}
              onChange={handleChange}
              className="form-input"
            />
            <button type="submit" className="register-btn">Register</button>
          </form>

          {GOOGLE_CLIENT_ID && (
            <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
              <div className="google-register">
                <p>Or continue with</p>
                <GoogleLogin
                  onSuccess={handleGoogleSuccess}
                  onError={() => {
                    setErrorMessage('Google sign-in failed. Please try again.');
                    setSuccessMessage('');
                  }}
                />
              </div>
            </GoogleOAuthProvider>
          )}

          <div className="login-link">
            <p>Already registered? <span className="login-btn" onClick={() => navigate('/login')}>Login here</span></p>
          </div>
        </div>
      </div>
  );
};

export default RegisterVisitor;
