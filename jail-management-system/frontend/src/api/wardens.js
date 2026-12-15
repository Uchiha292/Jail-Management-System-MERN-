import axios from 'axios';

const body = (response) => response.data;

export const addWarden = (warden) => axios.post('/api/warden/add', warden).then(body);

// { needsFirstWarden }: true until the first warden account exists
export const getSetupStatus = () => axios.get('/api/warden/setup-status').then(body);
