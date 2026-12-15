import axios from 'axios';

const body = (response) => response.data;

// Visitor side (/api/visitation-request)
export const requestVisit = (request) => axios.post('/api/visitation-request/request', request).then(body);

export const getVisitHistory = (visitorEmail) =>
  axios.get(`/api/visitation-request/history/${encodeURIComponent(visitorEmail)}`).then(body);

// Staff review queue (/api/visitation-requests)
export const getVisitReviewQueue = () => axios.get('/api/visitation-requests').then(body);

export const approveVisit = (id) =>
  axios.put('/api/visitation-requests/approve', { VisitationRequestID: id }).then(body);

export const denyVisit = (id) =>
  axios.put('/api/visitation-requests/deny', { VisitationRequestID: id }).then(body);
