// Where the backend API lives. Every request in the app uses a relative path
// like '/api/prisoners', and axios puts this in front of it.
//
// Set VITE_API_URL in frontend/.env (see .env.example) to point the app
// at another server; without it, the local backend is used. Vite reads this at
// build time, so rebuild after changing it.
import axios from 'axios';

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

axios.defaults.baseURL = API_URL;

// Give up on a request after 20 seconds instead of waiting forever on a
// stalled network: the page then shows its "couldn't save" message and the
// button works again. Nothing is resent automatically, since a request that
// timed out may still have been saved.
axios.defaults.timeout = 20000;
