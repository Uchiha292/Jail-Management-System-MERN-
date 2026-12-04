import axios from 'axios';

const body = (response) => response.data;

export const registerVisitor = (visitor) => axios.post('/api/visitors/register', visitor).then(body);

// Sign in with a Google ID token from @react-oauth/google
export const googleSignIn = (credential) => axios.post('/api/visitors/google', { credential }).then(body);
