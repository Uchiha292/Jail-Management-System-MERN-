// Limits on how often the login, password reset and sign-up endpoints can be
// called, against password guessing and against filling someone's inbox with
// reset emails. Counts are kept in MongoDB (services/rateLimitStore.js), so
// several servers behind a load balancer share them and a restart does not
// reset them.
//
// Behind a proxy (Render, Heroku, nginx...), set TRUST_PROXY so the limits
// see the visitor's address rather than the proxy's (see index.js).
const { rateLimit, ipKeyGenerator, MINUTE, HOUR } = require("express-rate-limit");
const { MongoRateLimitStore } = require("../services/rateLimitStore");

const normalizeEmail = (email) => (typeof email === "string" ? email.trim().toLowerCase() : "");

// The address of the caller; IPv6 addresses are grouped by their /56 network,
// since one connection often has many.
const ip = (req) => ipKeyGenerator(req.ip);

// "Try again in 12 minutes."
const waitText = (req) => {
  const minutes = Math.max(1, Math.ceil((req.rateLimit.resetTime - Date.now()) / MINUTE));
  return `Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
};

// Every limit has a name of its own, which keeps its counts apart from the
// other limits' in the shared store. `after` is said after the wait.
const limit = ({ name, windowMs, limit: max, key, message, after = "", skipSuccessfulRequests = false, skipFailedRequests = false, skip, store = new MongoRateLimitStore(name) }) =>
  rateLimit({
    store,
    ...(skip && { skip }),
    windowMs,
    limit: max,
    keyGenerator: key,
    skipSuccessfulRequests,
    skipFailedRequests,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    // The answer every page already shows: { message }
    handler: (req, res) =>
      res.status(429).json({ message: `${message} ${waitText(req)}${after ? ` ${after}` : ""}`, code: "RATE_LIMITED" }),
  });

// Login:
// - 10 wrong passwords for one email from one address in 15 minutes;
// - 30 wrong passwords for one email from anywhere in an hour, so many
//   addresses together (a botnet) cannot guess one account's password
//   either. Resetting the password by email lifts this limit at once, so
//   whoever owns the email can always get in;
// - 50 login attempts of any kind from one address in 15 minutes.
// Successful logins don't count towards the first two, so a typo now and
// then never locks anyone out.
const loginFromAddress = limit({
  name: "login-address",
  windowMs: 15 * MINUTE,
  limit: 50,
  key: ip,
  message: "Too many login attempts from your network.",
});

const loginEmailStore = new MongoRateLimitStore("login-email");

const loginLimits = [
  limit({
    name: "login-address-email",
    windowMs: 15 * MINUTE,
    limit: 10,
    key: (req) => `${ip(req)}|${normalizeEmail(req.body?.email)}`,
    skipSuccessfulRequests: true,
    message: "Too many wrong passwords for this email.",
  }),
  limit({
    name: "login-email",
    store: loginEmailStore,
    windowMs: HOUR,
    limit: 30,
    key: (req) => normalizeEmail(req.body?.email),
    skip: (req) => !normalizeEmail(req.body?.email),
    skipSuccessfulRequests: true,
    message: "This account has had too many wrong passwords.",
    after: "Or reset your password to log in now.",
  }),
  loginFromAddress,
];

// After a password reset: the wrong passwords counted for that email from
// anywhere no longer count. A failure here only leaves the limit in place
// until it ends by itself.
const clearLoginFailures = (email) =>
  loginEmailStore.resetKey(normalizeEmail(email)).catch((error) => console.error("Could not clear login failures:", error));

// Google sign-in has no password to guess; it shares the per-address limit.
const googleLoginLimits = [loginFromAddress];

// Forgot password: 5 requests from one address in 15 minutes, and 3 emails
// to one address per hour whoever asks.
const forgotPasswordLimits = [
  limit({
    name: "forgot-address",
    windowMs: 15 * MINUTE,
    limit: 5,
    key: ip,
    message: "Too many reset requests.",
  }),
  limit({
    name: "forgot-email",
    windowMs: HOUR,
    limit: 3,
    key: (req) => `email|${normalizeEmail(req.body?.email)}`,
    message: "We've already sent several reset emails to this address. Check your inbox and spam folder.",
  }),
];

// Reset password: 10 tries from one address in 15 minutes (a reset token
// can't be guessed, but there is no reason to let anyone try).
const resetPasswordLimits = [
  limit({
    name: "reset-address",
    windowMs: 15 * MINUTE,
    limit: 10,
    key: ip,
    message: "Too many attempts.",
  }),
];

// Sign-up: 10 new visitor or warden accounts from one address per hour.
// Forms sent back with an error (email taken, missing field) don't count.
const signUpLimits = [
  limit({
    name: "sign-up-address",
    windowMs: HOUR,
    limit: 10,
    key: ip,
    message: "Too many accounts created from your network.",
    skipFailedRequests: true,
  }),
];

// Visit requests: 20 per signed-in visitor per hour, counted by account (the
// route checks the login first). Requests refused for a reason (a duplicate,
// a full queue) don't count.
const visitRequestLimits = [
  limit({
    name: "visit-request",
    windowMs: HOUR,
    limit: 20,
    key: (req) => `visitor|${req.user.id}`,
    message: "Too many visit requests.",
    skipFailedRequests: true,
  }),
];

// First-warden setup: 10 refused setup attempts (a wrong setup token, say)
// from one address per hour. The token can't be guessed either, but there is
// no reason to let anyone try. A signed-in warden adding a colleague is not
// setup and is not counted; place after optionalAuthenticate.
const setupLimits = [
  limit({
    name: "setup-address",
    windowMs: HOUR,
    limit: 10,
    key: (req) => `setup|${ip(req)}`,
    message: "Too many setup attempts.",
    skipSuccessfulRequests: true,
    skip: (req) => Boolean(req.user),
  }),
];

// Email confirmation: 10 links tried from one address in 15 minutes, and new
// links asked for as often as reset emails (5 from one address in 15
// minutes, 3 to one email per hour).
const verifyEmailLimits = [
  limit({
    name: "verify-address",
    windowMs: 15 * MINUTE,
    limit: 10,
    key: (req) => `verify|${ip(req)}`,
    message: "Too many attempts.",
  }),
];

const resendVerificationLimits = [
  limit({
    name: "resend-address",
    windowMs: 15 * MINUTE,
    limit: 5,
    key: (req) => `resend|${ip(req)}`,
    message: "Too many requests for a new link.",
  }),
  limit({
    name: "resend-email",
    windowMs: HOUR,
    limit: 3,
    key: (req) => `resend-email|${normalizeEmail(req.body?.email)}`,
    message: "We've already sent several links to this address. Check your inbox and spam folder.",
  }),
];

module.exports = { clearLoginFailures, verifyEmailLimits, resendVerificationLimits, setupLimits, visitRequestLimits, loginLimits, googleLoginLimits, forgotPasswordLimits, resetPasswordLimits, signUpLimits };
