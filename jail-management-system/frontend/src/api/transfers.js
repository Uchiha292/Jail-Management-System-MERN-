import axios from 'axios';

const body = (response) => response.data;

export const getTransferHistory = () => axios.get('/api/transfer/history/').then(body);

export const getPrisonerTransferHistory = (id) =>
  axios.get(`/api/transfer/history/${encodeURIComponent(id)}`).then(body);

export const getPendingTransfers = () => axios.get('/api/transfer/unapproved-transfers').then(body);

export const approveTransfer = (transferId) =>
  axios.put(`/api/transfer/unapproved-transfers/approve/${transferId}`).then(body);

export const rejectTransfer = (transferId) =>
  axios.put(`/api/transfer/unapproved-transfers/reject/${transferId}`).then(body);

// Staff request a transfer; it waits as Pending until a warden decides it.
export const requestTransfer = (transfer) => axios.post('/api/transfer', transfer).then(body);
