import axios from 'axios';

const body = (response) => response.data;

// One page of incidents, newest first: { data, pagination, counts }, where
// counts gives how many incidents of each severity there are in all.
// `severity` ('High' | 'Medium' | 'Low') narrows the page.
export const getIncidents = ({ severity, page, limit } = {}) =>
  axios.get('/api/incidents', { params: { severity: severity || undefined, page, limit } }).then(body);
export const addIncident = (incident) => axios.post('/api/incidents/add', incident).then(body);
export const updateIncident = (id, changes) => axios.put(`/api/incidents/${id}`, changes).then(body);
export const deleteIncident = (id) => axios.delete(`/api/incidents/${id}`).then(body);
