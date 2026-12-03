import { useState } from 'react';
import { loginVisitor } from '../../api/visitors';
import { loginJailer } from '../../api/jailers';
import { loginWarden } from '../../api/wardens';
import BackButton from '../../components/BackButton';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { setAuth } from '../../lib/auth';
import '../../styles/LoginVisitor.css';

// Per-role login request, where to go afterwards, and which key of the
// response holds the user's details.
const LOGIN_CONFIG = {
  warden: {
    login: loginWarden,
    redirectPath: '/warden/home',
    userKey: 'warden',
    title: 'Warden Login',
  },
  jailer: {
    login: loginJailer,
    redirectPath: '/jailer/home',
    userKey: 'jailer',
    title: 'Jailer Login',
  },
  visitor: {
    login: loginVisitor,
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
  // Set when lib/auth.js logged the user out because the account was deactivated.
  const [searchParams] = useSearchParams();
  const [errorMessage, setErrorMessage] = useState(
    searchParams.get('reason') === 'deactivated' ? 'Your account has been deactivated. Contact a warden.' : ''
  );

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
      const data = await config.login(formData);
      setAuth({
        token: data.token,
        role: userType,
        user: data[config.userKey],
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
