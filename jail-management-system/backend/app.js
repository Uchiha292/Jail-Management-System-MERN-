// The Express app: middleware and routes, without connecting to MongoDB or
// listening on a port. index.js does both to run the server; the tests in
// tests/ load this file directly and talk to it with supertest.
const express = require("express");
const bodyParser = require("body-parser");
const cors = require("cors");
const helmet = require("helmet");
const visitorRoutes = require("./routes/visitorRoutes");
const visitationRequestRoutes = require("./routes/visitationRequestRoutes");
const guidelineRoutes = require("./routes/guidelineRoutes");
const prisonerRoutes = require("./routes/prisonerRoutes");
const transferRoutes = require("./routes/transferRoutes");
const jailerRoutes = require("./routes/jailerRoutes");
const wardenReportRoutes = require("./routes/wardenReportRoutes");
const wardenRoutes = require("./routes/wardenRoutes");
const cellRoutes = require("./routes/cellRoutes");
const incidentReportRoutes = require("./routes/incidentReportRoutes");
const visitationReviewRoutes = require("./routes/visitationReviewRoutes");
const auditLogRoutes = require("./routes/auditLogRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const authRoutes = require("./routes/authRoutes");
const { serverError } = require("./services/serverError");

const app = express();

// Behind a proxy or load balancer (Render, Heroku, nginx...) every request
// arrives from the proxy's address. TRUST_PROXY tells Express how many proxies
// to look past, so the rate limits on login and password reset
// (middleware/rateLimits.js) count each visitor separately. Usually 1.
if (process.env.TRUST_PROXY) {
  const hops = Number(process.env.TRUST_PROXY);
  app.set("trust proxy", Number.isNaN(hops) ? process.env.TRUST_PROXY : hops);
}

// Middleware
// Frontend address(es) allowed to call the API: CORS_ORIGIN in .env, comma-separated
// for several (e.g. "https://jms.example.com,http://localhost:5173").
const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  })
);
// Security headers on every response: no sniffing of content types, no
// framing, HTTPS only once a browser has seen the site over HTTPS, and a
// Content-Security-Policy for the few HTML pages served here. (The frontend
// sets its own policy: see frontend/csp.js.)
app.use(helmet());
// The largest body any form sends is a few kilobytes: nothing needs more.
app.use(bodyParser.json({ limit: "20kb" }));

app.use("/api/auth", authRoutes); // login for every role, password reset
app.use("/api/visitors", visitorRoutes);
app.use("/api/visitation-request", visitationRequestRoutes); // visitors book visits
app.use("/api/guidelines", guidelineRoutes);
app.use("/api/prisoners", prisonerRoutes);
app.use("/api/transfer", transferRoutes);
app.use("/api/jailer", jailerRoutes);
app.use("/api/warden-report", wardenReportRoutes);
app.use("/api/warden", wardenRoutes);
app.use("/api/cells", cellRoutes); // Jailer: cell management
app.use("/api/incidents", incidentReportRoutes); // Jailer: incident reports
app.use("/api/visitation-requests", visitationReviewRoutes); // Jailer: approve/deny visitation requests
app.use("/api/audit-log", auditLogRoutes); // Warden: who deleted what
app.use("/api/dashboard", dashboardRoutes); // Staff: home page figures

// Serve Privacy Policy Page
app.get("/privacy-policy", (req, res) => {
  res.send(`
    <h1>Privacy Policy</h1>
    <p>Your privacy is important to us. This is a placeholder privacy policy.</p>
  `);
});

// Serve Terms of Service Page
app.get("/terms-of-service", (req, res) => {
  res.send(`
    <h1>Terms of Service</h1>
    <p>These are the placeholder terms of service for testing purposes.</p>
  `);
});

// Basic route to check if the server is running
app.get("/", (req, res) => {
  res.send("Server is running!");
});

// Anything else under /api is not an endpoint: a JSON 404, like every other
// answer the frontend reads.
app.use("/api", (req, res) => {
  res.status(404).json({ message: "There is no such endpoint." });
});

// Errors no route handled: a body that is not JSON or too large, a rate
// limit store that failed, a bug. The client gets a message and nothing
// more; the details go to the server log.
// eslint-disable-next-line no-unused-vars -- Express spots error handlers by their four arguments
app.use((error, req, res, next) => {
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({ message: "The request body is not valid JSON." });
  }
  if (error.type === "entity.too.large") {
    return res.status(413).json({ message: "The request is too large." });
  }
  if (error.status >= 400 && error.status < 500 && error.expose) {
    return res.status(error.status).json({ message: error.message });
  }
  return serverError(res, error);
});

module.exports = app;
