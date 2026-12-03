import axios from 'axios';

const body = (response) => response.data;

export const getIncidentFrequencyReport = () => axios.get('/api/warden-report/incident-frequency').then(body);
export const getPrisonerDemographicsReport = () => axios.get('/api/warden-report/prisoner-demographics').then(body);
