# src/api

Every request the app makes to the backend lives here, one file per backend
area (matching `backend/routes/`). Pages import these functions instead of
calling axios with a URL.

- Each function resolves to the response body (`response.data`).
- Errors are left as axios errors, so `err.response?.data?.message` and
  `err.response?.status` work in a page's `catch` exactly as before.
- The backend address and the login token are added to every request by
  `src/lib/apiConfig.js` and `src/lib/auth.js`.
- A list answers one page: `{ data, pagination }`, where `pagination` is
  `{ page, limit, total, totalPages, hasNextPage, hasPrevPage }`. Pass
  `{ page, limit }` (limit up to 100, default 10). `src/lib/usePagedList.js`
  loads such a list a page at a time; `fetchAllPages` in `src/lib/paging.js`
  collects every page, for a CSV download or a short list such as the cells.
