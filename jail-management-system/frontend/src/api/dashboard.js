import axios from 'axios';
import { todayKey } from '../lib/dates';

const body = (response) => response.data;

// The staff home page figures: { visits, cells, prisoners, incidents }, and for
// a warden { transfers, jailers } too. A part the server couldn't load is null.
// "Today" is the user's own date, as the rest of the app counts it.
export const getDashboard = () => axios.get('/api/dashboard', { params: { today: todayKey() } }).then(body);
