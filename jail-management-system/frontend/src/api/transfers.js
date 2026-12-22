import axios from 'axios';

const body = (response) => response.data;

// Each answers one page, latest transfer date first: { data, pagination }.
// `status` ('Pending' | 'Approved' | 'Rejected') narrows the history.
export const getTransferHistory = ({ status, page, limit } = {}) =>
  axios.get('/api/transfer/history/', { params: { status, page, limit } }).then(body);

export const getPrisonerTransferHistory = (id, { status, page, limit } = {}) =>
  axios.get(`/api/transfer/history/${encodeURIComponent(id)}`, { params: { status, page, limit } }).then(body);

export const getPendingTransfers = ({ page, limit } = {}) =>
  axios.get('/api/transfer/unapproved-transfers', { params: { page, limit } }).then(body);

export const approveTransfer = (transferId) =>
  axios.put(`/api/transfer/unapproved-transfers/approve/${transferId}`).then(body);

export const rejectTransfer = (transferId) =>
  axios.put(`/api/transfer/unapproved-transfers/reject/${transferId}`).then(body);

// Every facility name used in a transfer, for suggestions: { data: [names] }.
export const getFacilities = () => axios.get('/api/transfer/facilities').then(body);

// Staff request a transfer; it waits as Pending until a warden decides it.
export const requestTransfer = (transfer) => axios.post('/api/transfer', transfer).then(body);
