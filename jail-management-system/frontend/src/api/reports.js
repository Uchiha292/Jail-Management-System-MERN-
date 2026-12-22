import axios from 'axios';

const body = (response) => response.data;

// One page of prisoners by how many incidents they were in, most first:
// { data: [{ prisonerId, prisonerName, incidentCount }], pagination, totalIncidents }.
export const getIncidentFrequencyReport = ({ page, limit } = {}) =>
  axios.get('/api/warden-report/incident-frequency', { params: { page, limit } }).then(body);

// Incidents in each of the last 12 months, by the user's own calendar, oldest
// first: { data: [{ year, month (1-12), count }] }.
export const getIncidentsByMonth = () =>
  axios
    .get('/api/warden-report/incidents-by-month', { params: { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } })
    .then(body);
export const getPrisonerDemographicsReport = () => axios.get('/api/warden-report/prisoner-demographics').then(body);
