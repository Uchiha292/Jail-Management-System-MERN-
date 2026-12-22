// Where links in emails point (password reset, email confirmation):
// FRONTEND_URL, else the first CORS origin.
const frontendUrl = () =>
  (process.env.FRONTEND_URL || (process.env.CORS_ORIGIN || "http://localhost:5173").split(",")[0]).trim().replace(/\/$/, "");

module.exports = { frontendUrl };
