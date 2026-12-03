import axios from 'axios';

const body = (response) => response.data;

export const getPrisoners = () => axios.get('/api/prisoners').then(body);
export const addPrisoner = (prisoner) => axios.post('/api/prisoners/add', prisoner).then(body);
export const updatePrisoner = (id, changes) => axios.put(`/api/prisoners/${id}`, changes).then(body);
export const deletePrisoner = (id) => axios.delete(`/api/prisoners/${id}`).then(body);
