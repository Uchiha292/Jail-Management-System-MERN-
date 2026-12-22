// Limits on how often the login, password reset and sign-up endpoints can be
// called, against password guessing and against filling someone's inbox with
// reset emails. Counts are kept in this server's memory: they reset when it
// restarts, and several servers behind a load balancer would each count
// separately.
//
// Behind a proxy (Render, Heroku, nginx...), set TRUST_PROXY so the limits
// see the visitor's address rather than the proxy's (see index.js).
const { rateLimit, ipKeyGenerator, MINUTE, HOUR } = require("express-rate-limit");

const normalizeEmail = (email) => (typeof email === "string" ? email.trim().toLowerCase() : "");

// The address of the caller; IPv6 addresses are grouped by their /56 network,
// since one connection often has many.
const ip = (req) => ipKeyGenerator(req.ip);

// "Try again in 12 minutes."
const waitText = (req) => {
  const minutes = Math.max(1, Math.ceil((req.rateLimit.resetTime - Date.now()) / MINUTE));
  return `Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
};

const limit = ({ windowMs, limit: max, key, message, skipSuccessfulRequests = false, skipFailedRequests = false, skip }) =>
  rateLimit({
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
      res.status(429).json({ message: `${message} ${waitText(req)}`, code: "RATE_LIMITED" }),
  });

// Login: 10 wrong passwords for one email from one address in 15 minutes,
// and 50 login attempts of any kind from one address. Successful logins
// don't count towards the first limit, so a typo now and then never locks
// anyone out.
const loginFromAddress = limit({
  windowMs: 15 * MINUTE,
  limit: 50,
  key: ip,
  message: "Too many login attempts from your network.",
});

const loginLimits = [
  limit({
    windowMs: 15 * MINUTE,
    limit: 10,
    key: (req) => `${ip(req)}|${normalizeEmail(req.body?.email)}`,
    skipSuccessfulRequests: true,
    message: "Too many wrong passwords for this email.",
  }),
  loginFromAddress,
];

// Google sign-in has no password to guess; it shares the per-address limit.
const googleLoginLimits = [loginFromAddress];

// Forgot password: 5 requests from one address in 15 minutes, and 3 emails
// to one address per hour whoever asks.
const forgotPasswordLimits = [
  limit({
    windowMs: 15 * MINUTE,
    limit: 5,
    key: ip,
    message: "Too many reset requests.",
  }),
  limit({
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
    windowMs: 15 * MINUTE,
    limit: 10,
    key: (req) => `verify|${ip(req)}`,
    message: "Too many attempts.",
  }),
];

const resendVerificationLimits = [
  limit({
    windowMs: 15 * MINUTE,
    limit: 5,
    key: (req) => `resend|${ip(req)}`,
    message: "Too many requests for a new link.",
  }),
  limit({
    windowMs: HOUR,
    limit: 3,
    key: (req) => `resend-email|${normalizeEmail(req.body?.email)}`,
    message: "We've already sent several links to this address. Check your inbox and spam folder.",
  }),
];

module.exports = { verifyEmailLimits, resendVerificationLimits, setupLimits, visitRequestLimits, loginLimits, googleLoginLimits, forgotPasswordLimits, resetPasswordLimits, signUpLimits };
