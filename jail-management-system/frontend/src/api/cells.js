import axios from 'axios';

const body = (response) => response.data;

export const getCells = () => axios.get('/api/cells').then(body);
export const addCell = (cell) => axios.post('/api/cells/add', cell).then(body);
export const deleteCell = (id) => axios.delete(`/api/cells/${id}`).then(body);

export const addPrisonerToCell = (cellId, prisonerId) =>
  axios.put('/api/cells/add-prisoner', { cellID: cellId, PrisonerID: prisonerId }).then(body);

export const removePrisonerFromCell = (cellId, prisonerId) =>
  axios.put('/api/cells/remove-prisoner', { cellID: cellId, PrisonerID: prisonerId }).then(body);
