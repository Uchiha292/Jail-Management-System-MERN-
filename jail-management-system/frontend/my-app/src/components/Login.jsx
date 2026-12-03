// components/Login.jsx
import { useState } from 'react';
import axios from 'axios';
import BackButton from './BackButton';
import { useNavigate, useParams } from 'react-router-dom';
import { setAuth } from '../auth';
import '../styles/LoginVisitor.css'; // Or a new shared style file

// Per-role login endpoint, where to go afterwards, and which key of the
// response holds the user's details.
const LOGIN_CONFIG = {
  warden: {
    endpoint: 'http://localhost:5000/api/warden/login',
    redirectPath: '/warden/home',
    userKey: 'warden',
    title: 'Warden Login',
  },
  jailer: {
    endpoint: 'http://localhost:5000/api/jailer/login',
    redirectPath: '/jailer/home',
    userKey: 'jailer',
    title: 'Jailer Login',
  },
  visitor: {
    endpoint: 'http://localhost:5000/api/visitors/login',
    redirectPath: '/home',
    userKey: 'visitor',
    title: 'Visitor Login',
  },
};

const Login = () => {
  const { userType } = useParams();
  const navigate = useNavigate();
  // Hooks must run on every render, so they come before the early return below.
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [errorMessage, setErrorMessage] = useState('');

  const config = LOGIN_CONFIG[userType];

  if (!config) {
    return (
      <div className="login-container">
        <div className="back-button-wrapper">
          <BackButton />
        </div>
        <h1 className="main-title">Jail Management System</h1>
        <div className="login-box">
          <h2 className="login-title">Login Error</h2>
          <p className="error-message">Invalid login type. Please select your role.</p>
          <button onClick={() => navigate('/login')} className="login-btn">Go to Role Selection</button>
        </div>
      </div>
    );
  }

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage(''); // Clear previous errors

    try {
      const response = await axios.post(config.endpoint, formData);
      setAuth({
        token: response.data.token,
        role: userType,
        user: response.data[config.userKey],
      });
      navigate(config.redirectPath);
    } catch (error) {
      setErrorMessage(error.response?.data?.message || 'Invalid credentials or an error occurred during login.');
    }
  };

  return (
    <div className="login-container">
      <div className="back-button-wrapper">
        <BackButton />
      </div>
      <h1 className="main-title">Jail Management System</h1>
      <div className="login-box">
        <h2 className="login-title" style={{ color: userType === 'warden' || userType === 'jailer' ? 'black' : undefined }}>
          {config.title}
        </h2>
        {errorMessage && <p className="error-message">{errorMessage}</p>}

        <form className="login-form" onSubmit={handleSubmit}>
          <input
            type="email"
            name="email"
            placeholder="Email"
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
          <button type="submit" className="login-btn">Login</button>
        </form>

        {userType === 'visitor' && (
          <div className="register-link">
            <p>New user? <span onClick={() => navigate('/register')} className="register-btn">Register here</span></p>
          </div>
        )}
      </div>
    </div>
  );
};

export default Login;
