const express = require("express");
const dotenv = require("dotenv");
const bodyParser = require("body-parser");
const cors = require("cors");
const passport = require("passport");
const GoogleStrategy = require("passport-google-oauth20").Strategy;
const session = require("express-session"); // Import express-session
const connectDB = require("./config/db");
const visitorRoutes = require("./routes/visitorRoutes");
const visitationRequestRoutes = require("./routes/visitationRequestRoutes"); // Import visitation request routes
const guidelineRoutes = require("./routes/guidelineRoutes"); // Import guideline routes
const User = require("./models/User"); // Import the User model
const prisonerRoutes = require("./routes/prisonerRoutes");
const transferRoutes = require("./routes/transferRoutes");
const jailerRoutes = require("./routes/jailerRoutes");
const wardenReportRoutes = require("./routes/wardenReportRoutes");
const wardenRoutes = require('./routes/wardenRoutes');
const cellRoutes = require("./routes/cellRoutes");
const incidentReportRoutes = require("./routes/incidentReportRoutes");
const visitationRequestHandlerRoutes = require("./routes/VisitationRequestHandlerRoutes");

dotenv.config(); // Load environment variables

// Fail fast instead of silently running with missing or default secrets.
const REQUIRED_ENV = ["MONGO_URI", "JWT_SECRET", "SESSION_SECRET"];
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

// Session Middleware: Enable session support
app.use(
  session({
    secret: process.env.SESSION_SECRET, // Secret key for signing the session ID cookie (required, checked at startup)
    resave: false, // Don't save session if unmodified
    saveUninitialized: true, // Create a session for uninitialized users
    cookie: { secure: false }, // For local development, set secure to false (for production, you may want to enable HTTPS and set secure to true)
  })
);

app.use(passport.initialize()); // Initialize passport
app.use(passport.session()); // Enable sessions

// Google OAuth Setup
// Optional: passport-google-oauth20 throws at startup when the client ID is
// empty, which used to crash the whole server. Without credentials the rest of
// the app runs normally and the /auth/google routes report "not configured".
const googleOAuthEnabled = Boolean(
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
);

if (googleOAuthEnabled) {
  passport.use(
    new GoogleStrategy(
      {
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL: process.env.GOOGLE_CALLBACK_URL,
      },
      async (accessToken, refreshToken, profile, done) => {
        try {
          // Check if the user already exists in the database
          let user = await User.findOne({ googleId: profile.id });

          if (!user) {
            // If the user doesn't exist, create a new one
            user = new User({
              googleId: profile.id,
              name: profile.displayName,
              email: profile.emails[0].value,
              profilePicture: profile.photos ? profile.photos[0].value : null, // Use profile picture if available
            });

            // Save the new user to the database
            await user.save();
          }

          // Pass the user object to the next step (serialization)
          return done(null, user);
        } catch (err) {
          console.error(err);
          return done(err, null); // In case of an error
        }
      }
    )
  );
} else {
  console.warn(
    "Google sign-in disabled: set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend/.env to enable it."
  );
}

// Serialize user to store in session
passport.serializeUser((user, done) => {
  done(null, user);
});

// Deserialize user from session
passport.deserializeUser((user, done) => {
  done(null, user);
});

// Define Google OAuth Routes
if (googleOAuthEnabled) {
  app.get(
    "/auth/google",
    passport.authenticate("google", {
      scope: ["profile", "email"], // Request Google profile and email scope
    })
  );

  app.get(
    "/auth/google/callback",
    passport.authenticate("google", { failureRedirect: "/" }),
    (req, res) => {
      // Redirect to homepage or dashboard after successful authentication
      res.redirect("/");
    }
  );
} else {
  app.get(["/auth/google", "/auth/google/callback"], (req, res) => {
    res.status(503).json({ message: "Google sign-in is not configured on this server." });
  });
}

// Define your other routes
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
app.use("/api/visitation-requests", visitationRequestHandlerRoutes); // Jailer: approve/deny visitation requests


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
