import axios from 'axios';

const body = (response) => response.data;

export const getIncidents = () => axios.get('/api/incidents').then(body);
export const addIncident = (incident) => axios.post('/api/incidents/add', incident).then(body);
export const updateIncident = (id, changes) => axios.put(`/api/incidents/${id}`, changes).then(body);
export const deleteIncident = (id) => axios.delete(`/api/incidents/${id}`).then(body);
