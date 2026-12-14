const express = require("express");
const dotenv = require("dotenv");
const bodyParser = require("body-parser");
const cors = require("cors");
const connectDB = require("./config/db");
const visitorRoutes = require("./routes/visitorRoutes");
const visitationRequestRoutes = require("./routes/visitationRequestRoutes"); // Import visitation request routes
const guidelineRoutes = require("./routes/guidelineRoutes"); // Import guideline routes
const prisonerRoutes = require("./routes/prisonerRoutes");
const transferRoutes = require("./routes/transferRoutes");
const jailerRoutes = require("./routes/jailerRoutes");
const wardenReportRoutes = require("./routes/wardenReportRoutes");
const wardenRoutes = require('./routes/wardenRoutes');
const cellRoutes = require("./routes/cellRoutes");
const incidentReportRoutes = require("./routes/incidentReportRoutes");
const visitationReviewRoutes = require("./routes/visitationReviewRoutes");
const authRoutes = require("./routes/authRoutes");

dotenv.config(); // Load environment variables

// Fail fast instead of silently running with missing or default secrets.
const REQUIRED_ENV = ["MONGO_URI", "JWT_SECRET"];
const missingEnv = REQUIRED_ENV.filter((key) => !process.env[key]);
if (missingEnv.length > 0) {
  console.error(
    `Missing required environment variables: ${missingEnv.join(", ")}. ` +
      "Copy backend/.env.example to backend/.env and fill them in."
  );
  process.exit(1);
}

connectDB(); // Connect to the database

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
app.use(bodyParser.json());

// Google sign-in is optional: visitors sign in with a Google ID token at
// POST /api/visitors/google, checked against this client ID.
if (!process.env.GOOGLE_CLIENT_ID) {
  console.warn("Google sign-in disabled: set GOOGLE_CLIENT_ID in backend/.env to enable it.");
}

// Define your other routes
app.use("/api/auth", authRoutes); // login for every role, password reset
app.use("/api/visitors", visitorRoutes); // Existing visitor routes
app.use("/api/visitation-request", visitationRequestRoutes); // New route for visitation requests
app.use("/api/guidelines", guidelineRoutes); // New route for guidelines
app.use("/api/prisoners", prisonerRoutes);
app.use("/api/transfer", transferRoutes);
app.use("/api/jailer", jailerRoutes);
app.use("/api/warden-report", wardenReportRoutes);
app.use("/api/warden", wardenRoutes);
app.use("/api/cells", cellRoutes); // Jailer: cell management
app.use("/api/incidents", incidentReportRoutes); // Jailer: incident reports
app.use("/api/visitation-requests", visitationReviewRoutes); // Jailer: approve/deny visitation requests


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

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});
