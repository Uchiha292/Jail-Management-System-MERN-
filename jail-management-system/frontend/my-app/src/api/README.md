# src/api

Every request the app makes to the backend lives here, one file per backend
area (matching `backend/routes/`). Pages import these functions instead of
calling axios with a URL.

- Each function resolves to the response body (`response.data`).
- Errors are left as axios errors, so `err.response?.data?.message` and
  `err.response?.status` work in a page's `catch` exactly as before.
- The backend address and the login token are added to every request by
  `src/lib/apiConfig.js` and `src/lib/auth.js`.
