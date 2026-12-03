// Where the backend API lives. Every request in the app uses a relative path
// like '/api/prisoners', and axios puts this in front of it.
//
// Set VITE_API_URL in frontend/my-app/.env (see .env.example) to point the app
// at another server; without it, the local backend is used. Vite reads this at
// build time, so rebuild after changing it.
import axios from 'axios';

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

axios.defaults.baseURL = API_URL;
