import axios from 'axios';

const body = (response) => response.data;

// The full list, for staff. `filters` (optional) narrows and orders it:
// { q, cell ('none' for no cell), ageGroup ('under-25' | '25-44' | '45-plus'),
//   sort ('name' | 'age' | 'cell' | 'release' | 'newest'), order ('asc' | 'desc') }
export const getPrisoners = (filters = {}) => axios.get('/api/prisoners', { params: filters }).then(body);
// One page of that list: { prisoners, total, page, pageSize, pages }.
export const getPrisonerPage = (filters, page, pageSize = 25) =>
  axios.get('/api/prisoners', { params: { ...filters, page, pageSize } }).then(body);
// Visitors: prisoners whose full name or ID is exactly `query` (only _id and name).
export const lookupPrisoners = (query) =>
  axios.get('/api/prisoners/lookup', { params: { q: query } }).then(body);
export const addPrisoner = (prisoner) => axios.post('/api/prisoners/add', prisoner).then(body);
export const updatePrisoner = (id, changes) => axios.put(`/api/prisoners/${id}`, changes).then(body);
export const deletePrisoner = (id) => axios.delete(`/api/prisoners/${id}`).then(body);
