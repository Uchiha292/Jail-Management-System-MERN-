import axios from 'axios';

const body = (response) => response.data;

// The full list, for staff.
export const getPrisoners = () => axios.get('/api/prisoners').then(body);
// Visitors: prisoners whose full name or ID is exactly `query` (only _id and name).
export const lookupPrisoners = (query) =>
  axios.get('/api/prisoners/lookup', { params: { q: query } }).then(body);
export const addPrisoner = (prisoner) => axios.post('/api/prisoners/add', prisoner).then(body);
export const updatePrisoner = (id, changes) => axios.put(`/api/prisoners/${id}`, changes).then(body);
export const deletePrisoner = (id) => axios.delete(`/api/prisoners/${id}`).then(body);
