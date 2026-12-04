import axios from 'axios';

const body = (response) => response.data;

// One login for every role. With several kinds of account on one email the
// server answers 409 { code: 'CHOOSE_ROLE', roles }; send again with `role`.
export const login = ({ email, password, role }) =>
  axios.post('/api/auth/login', { email, password, ...(role ? { role } : {}) }).then(body);

export const requestPasswordReset = (email) => axios.post('/api/auth/forgot-password', { email }).then(body);

export const resetPassword = (token, password) => axios.post('/api/auth/reset-password', { token, password }).then(body);
