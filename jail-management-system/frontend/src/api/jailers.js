import axios from 'axios';

const body = (response) => response.data;

// One page of jailer accounts by name: { data, pagination }.
export const getJailers = ({ page, limit } = {}) => axios.get('/api/jailer', { params: { page, limit } }).then(body);
export const addJailer = (jailer) => axios.post('/api/jailer/add', jailer).then(body);
export const updateJailer = (id, changes) => axios.put(`/api/jailer/${id}`, changes).then(body);

// action is the last path segment of PATCH /api/jailer/:id/:action
export const changeJailerStatus = (id, action) => axios.patch(`/api/jailer/${id}/${action}`).then(body);
