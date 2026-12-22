import axios from 'axios';

const body = (response) => response.data;

// One page of the prisoner list, for staff: { data, pagination }. All optional:
// { q, cell ('none' for no cell), ageGroup ('under-25' | '25-44' | '45-plus'),
//   sort ('name' | 'age' | 'cell' | 'release' | 'newest'), order ('asc' | 'desc'),
//   page, limit (up to 100) }
export const getPrisoners = (params = {}) => axios.get('/api/prisoners', { params }).then(body);
// One prisoner's record, for staff.
export const getPrisoner = (id) => axios.get(`/api/prisoners/${encodeURIComponent(id)}`).then(body);
// Visitors: prisoners whose full name or ID is exactly `query` (only _id and name).
export const lookupPrisoners = (query) =>
  axios.get('/api/prisoners/lookup', { params: { q: query } }).then(body);
export const addPrisoner = (prisoner) => axios.post('/api/prisoners/add', prisoner).then(body);
export const updatePrisoner = (id, changes) => axios.put(`/api/prisoners/${id}`, changes).then(body);
export const deletePrisoner = (id) => axios.delete(`/api/prisoners/${id}`).then(body);
