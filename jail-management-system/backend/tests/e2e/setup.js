// Runs in every e2e test file: the environment index.js would load from .env,
// a database of the file's own, and an empty database before each test.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const { newClientAddress } = require("./helpers");

process.env.JWT_SECRET = "e2e-test-secret";
process.env.FRONTEND_URL = "http://localhost:5173";
delete process.env.SMTP_HOST;
delete process.env.GOOGLE_CLIENT_ID;
delete process.env.CORS_ORIGIN; // the default, http://localhost:5173
process.env.TRUST_PROXY = "1"; // see newClientAddress in helpers.js
process.env.SETUP_TOKEN = "e2e-setup-token-0123456789"; // first-warden setup

// Register every model, but not the app: a test file may still mock a
// module the app uses (the mailer) after this runs.
const modelsDir = path.join(__dirname, "..", "..", "models");
for (const file of fs.readdirSync(modelsDir).filter((f) => f.endsWith(".js"))) {
  require(path.join(modelsDir, file));
}

beforeAll(async () => {
  await mongoose.connect(process.env.MONGO_TEST_URI, {
    dbName: `jms-e2e-${crypto.randomUUID()}`,
    // The MongoDB driver loads Node's os module with a dynamic import(), which
    // Jest's sandbox refuses; the driver then sends no client details and the
    // server turns the connection away. Hand it the module instead.
    runtimeAdapters: { os: require("os") },
  });
  // Build the unique indexes (one cell per number, one pending transfer per
  // prisoner...) before any test relies on them.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
});

beforeEach(newClientAddress);

afterEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
