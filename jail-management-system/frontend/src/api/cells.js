import axios from 'axios';

const body = (response) => response.data;

// One page of cells in number order, each with its prisoners: { data, pagination }.
export const getCells = ({ page, limit } = {}) => axios.get('/api/cells', { params: { page, limit } }).then(body);
export const addCell = (cell) => axios.post('/api/cells/add', cell).then(body);
// Fewer places than the prisoners in the cell is refused (400).
export const updateCellCapacity = (id, capacity) => axios.put(`/api/cells/${id}`, { capacity }).then(body);
export const deleteCell = (id) => axios.delete(`/api/cells/${id}`).then(body);

export const addPrisonerToCell = (cellId, prisonerId) =>
  axios.put('/api/cells/add-prisoner', { cellID: cellId, PrisonerID: prisonerId }).then(body);

export const removePrisonerFromCell = (cellId, prisonerId) =>
  axios.put('/api/cells/remove-prisoner', { cellID: cellId, PrisonerID: prisonerId }).then(body);
