import axios from 'axios';

const body = (response) => response.data;

export const registerVisitor = (visitor) => axios.post('/api/visitors/register', visitor).then(body);

// Sign in with a Google ID token from @react-oauth/google
export const googleSignIn = (credential) => axios.post('/api/visitors/google', { credential }).then(body);

// Confirms a new visitor's email with the token from the emailed link, and
// logs them in: { token, role, user }.
export const verifyEmail = (token) => axios.post('/api/visitors/verify-email', { token }).then(body);

// Sends a new confirmation link to an account still waiting for one: { message }
// (the same answer whether or not the email has such an account).
export const resendVerification = (email) => axios.post('/api/visitors/resend-verification', { email }).then(body);
