// Login state for the whole app, kept in localStorage so it survives reloads.
// Importing this file (done once in main.jsx) also makes every axios request
// carry the logged-in user's token.
import axios from 'axios';

const TOKEN_KEY = 'authToken';
const ROLE_KEY = 'authRole';
const USER_KEY = 'authUser';

// Keys used before this module existed; cleared on login/logout so stale
// tokens from older builds don't linger.
const LEGACY_KEYS = ['token', 'wardenToken', 'jailerToken', 'visitorData', 'wardenData', 'jailerData'];

// Everyone logs in at one page; the server works out the role.
export const LOGIN_PATH = '/login';

// Where each role lands after logging in.
export const HOME_BY_ROLE = {
  visitor: '/home',
  jailer: '/jailer/home',
  warden: '/warden/home',
};

export function getAuth() {
  const token = localStorage.getItem(TOKEN_KEY);
  const role = localStorage.getItem(ROLE_KEY);
  let user = null;
  try {
    user = JSON.parse(localStorage.getItem(USER_KEY));
  } catch {
    user = null;
  }
  return token && role ? { token, role, user } : { token: null, role: null, user: null };
}

export function setAuth({ token, role, user }) {
  clearAuth();
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(ROLE_KEY, role);
  localStorage.setItem(USER_KEY, JSON.stringify(user ?? null));
}

export function clearAuth() {
  [TOKEN_KEY, ROLE_KEY, USER_KEY, ...LEGACY_KEYS].forEach((key) => localStorage.removeItem(key));
}

// Attach "Authorization: Bearer <token>" to every request.
axios.interceptors.request.use((config) => {
  const { token } = getAuth();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// An expired or revoked token, or a deactivated account, comes back as 401:
// log out and go to the login page, saying why when the account was
// deactivated or its password was changed.
// (Login requests themselves also return 401 for a wrong password, so skip those.)
axios.interceptors.response.use(
  (response) => response,
  (error) => {
    const isLoginRequest = /\/login$/.test(error.config?.url ?? '');
    if (error.response?.status === 401 && !isLoginRequest) {
      clearAuth();
      const reason = { ACCOUNT_DEACTIVATED: '?reason=deactivated', SESSION_ENDED: '?reason=password-changed' }[error.response.data?.code] ?? '';
      window.location.assign(LOGIN_PATH + reason);
    }
    return Promise.reject(error);
  }
);
