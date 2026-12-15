import axios from 'axios';

const body = (response) => response.data;

export const getGuidelines = () => axios.get('/api/guidelines').then(body);
export const addGuideline = (guideline) => axios.post('/api/guidelines', guideline).then(body);
export const updateGuideline = (id, changes) => axios.put(`/api/guidelines/${id}`, changes).then(body);
export const deleteGuideline = (id) => axios.delete(`/api/guidelines/${id}`).then(body);
