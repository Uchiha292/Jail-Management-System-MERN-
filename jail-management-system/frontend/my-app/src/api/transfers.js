import axios from 'axios';

const body = (response) => response.data;

export const getTransferHistory = () => axios.get('/api/transfer/history/').then(body);

export const getPrisonerTransferHistory = (id) =>
  axios.get(`/api/transfer/history/${encodeURIComponent(id)}`).then(body);

export const getPendingTransfers = () => axios.get('/api/transfer/unapproved-transfers').then(body);

export const approveTransfer = (transferId) =>
  axios.put(`/api/transfer/unapproved-transfers/approve/${transferId}`).then(body);
