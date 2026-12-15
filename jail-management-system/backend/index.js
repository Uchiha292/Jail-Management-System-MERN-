const dotenv = require("dotenv");

dotenv.config(); // Load environment variables before anything reads them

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

const connectDB = require("./config/db");
const app = require("./app"); // middleware and routes

connectDB(); // Connect to the database

// Google sign-in is optional: visitors sign in with a Google ID token at
// POST /api/visitors/google, checked against this client ID.
if (!process.env.GOOGLE_CLIENT_ID) {
  console.warn("Google sign-in disabled: set GOOGLE_CLIENT_ID in backend/.env to enable it.");
}

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});
