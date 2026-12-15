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

// Set by <SessionExpiredDialog> (components/SessionExpiredDialog.jsx): asks
// the user to log in again over the page they are on, resolving once they
// have and rejecting if they would rather log out.
let askToLogInAgain = null;
export function onSessionExpired(handler) {
  askToLogInAgain = handler;
  return () => {
    if (askToLogInAgain === handler) askToLogInAgain = null;
  };
}

// Requests that fail together wait for the same dialog.
let loggingInAgain = null;

const logOut = (reason = '') => {
  clearAuth();
  window.location.assign(LOGIN_PATH + reason);
};

// What a 401 means:
// - the account was deactivated, or its password changed (or the jailer was
//   deactivated and reactivated): log out and say why on the login page;
// - the login simply expired: ask for the password again over the page, so
//   whatever was typed stays, then send the request again. The server
//   refused it before doing anything, so sending it again is safe.
// (Login requests themselves also return 401 for a wrong password, so skip those.)
axios.interceptors.response.use(
  (response) => response,
  async (error) => {
    const isLoginRequest = /\/login$/.test(error.config?.url ?? '');
    if (error.response?.status !== 401 || isLoginRequest) return Promise.reject(error);

    const code = error.response.data?.code;
    if (code === 'ACCOUNT_DEACTIVATED' || code === 'SESSION_ENDED') {
      logOut({ ACCOUNT_DEACTIVATED: '?reason=deactivated', SESSION_ENDED: '?reason=session-ended' }[code]);
      return Promise.reject(error);
    }

    const { token, role, user } = getAuth();
    if (!token || !user?.email || !askToLogInAgain || error.config.afterLoggingInAgain) {
      logOut();
      return Promise.reject(error);
    }

    loggingInAgain ??= askToLogInAgain({ role, user }).finally(() => {
      loggingInAgain = null;
    });
    try {
      await loggingInAgain;
    } catch {
      logOut();
      return Promise.reject(error);
    }
    // The request interceptor above puts the new token on it.
    return axios({ ...error.config, afterLoggingInAgain: true });
  }
);
