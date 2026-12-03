import axios from 'axios';

const body = (response) => response.data;

export const loginJailer = (credentials) => axios.post('/api/jailer/login', credentials).then(body);
export const getJailers = () => axios.get('/api/jailer').then(body);
export const addJailer = (jailer) => axios.post('/api/jailer/add', jailer).then(body);
export const updateJailer = (id, changes) => axios.put(`/api/jailer/${id}`, changes).then(body);

// action is the last path segment of PATCH /api/jailer/:id/:action
export const changeJailerStatus = (id, action) => axios.patch(`/api/jailer/${id}/${action}`).then(body);
