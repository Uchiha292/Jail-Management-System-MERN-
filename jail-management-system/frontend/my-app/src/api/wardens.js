import axios from 'axios';

const body = (response) => response.data;

export const loginWarden = (credentials) => axios.post('/api/warden/login', credentials).then(body);
export const addWarden = (warden) => axios.post('/api/warden/add', warden).then(body);

// { needsFirstWarden }: true until the first warden account exists
export const getSetupStatus = () => axios.get('/api/warden/setup-status').then(body);
