import axios from 'axios';

const body = (response) => response.data;

// Visitor side (/api/visitation-request)
export const requestVisit = (request) => axios.post('/api/visitation-request/request', request).then(body);

// One page of a visitor's requests: { data, pagination }. `when`: 'upcoming'
// (today on, soonest first) or 'past' (latest first); without it, all of them,
// most recently requested first. `status` narrows them to one status.
export const getVisitHistory = (visitorEmail, { when, status, page, limit } = {}) =>
  axios
    .get(`/api/visitation-request/history/${encodeURIComponent(visitorEmail)}`, { params: { when, status, page, limit } })
    .then(body);

// Staff review queue (/api/visitation-requests): one page, { data, pagination,
// counts } where counts gives how many requests have each status. Pending
// comes soonest visit first, the rest latest visit first.
export const getVisitReviewQueue = ({ status, page, limit } = {}) =>
  axios.get('/api/visitation-requests', { params: { status, page, limit } }).then(body);

export const approveVisit = (id) =>
  axios.put('/api/visitation-requests/approve', { VisitationRequestID: id }).then(body);

export const denyVisit = (id) =>
  axios.put('/api/visitation-requests/deny', { VisitationRequestID: id }).then(body);
