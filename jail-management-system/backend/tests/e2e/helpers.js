// Shared helpers for the e2e tests: the app under test, and accounts created
// straight in the database (signing up through the API is tested separately).
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const request = require("supertest");
const Warden = require("../../models/Warden");
const Jailer = require("../../models/Jailer");
const Visitor = require("../../models/Visitor");
const { signToken } = require("../../middleware/authMiddleware");

const PASSWORD = "correct horse battery";
// Low cost factor: these accounts only exist for the test run.
const PASSWORD_HASH = bcrypt.hashSync(PASSWORD, 4);

// Every test acts as a client with its own address (setup.js calls
// newClientAddress before each test, with TRUST_PROXY=1 so the app reads it
// from X-Forwarded-For). The rate limit counts are in the database, which is
// emptied after each test, but a fresh address keeps one test's requests from
// ever counting against the next. A test can still send its own X-Forwarded-For.
let clientAddress = "10.0.0.1";
const newClientAddress = () => {
  const [a, b, c] = crypto.randomBytes(3);
  clientAddress = `10.${a}.${b}.${c}`;
};

// The app is loaded on first use, after the test file has set up its mocks.
const METHODS = ["get", "post", "put", "patch", "delete"];
const api = () => {
  const client = request(require("../../app"));
  return Object.fromEntries(
    METHODS.map((method) => [method, (url) => client[method](url).set("X-Forwarded-For", clientAddress)])
  );
};

let counter = 0;
const unique = () => `${Date.now().toString(36)}${(counter++).toString(36)}`;

// Creates an account and returns { account, token, auth } where auth is the
// Authorization header to send with .set(auth).
const withToken = (account, role) => {
  const token = signToken(account, role);
  return { account, token, auth: { Authorization: `Bearer ${token}` } };
};

const createWarden = async (fields = {}) => {
  const id = unique();
  const account = await Warden.create({ name: `Warden ${id}`, email: `warden-${id}@test.com`, password: PASSWORD_HASH, ...fields });
  return withToken(account, "warden");
};

const createJailer = async (fields = {}) => {
  const id = unique();
  const account = await Jailer.create({ name: `Jailer ${id}`, email: `jailer-${id}@test.com`, password: PASSWORD_HASH, ...fields });
  return withToken(account, "jailer");
};

const createVisitor = async (fields = {}) => {
  const id = unique();
  const account = await Visitor.create({
    name: `Visitor ${id}`,
    email: `visitor-${id}@test.com`,
    contact: `0300${id}`,
    cnic: `cnic-${id}`,
    password: PASSWORD_HASH,
    ...fields,
  });
  return withToken(account, "visitor");
};

// "YYYY-MM-DD", `days` from today (UTC), as the frontend's date picker sends it.
const dayFromToday = (days) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

module.exports = { api, newClientAddress, PASSWORD, createWarden, createJailer, createVisitor, dayFromToday };
