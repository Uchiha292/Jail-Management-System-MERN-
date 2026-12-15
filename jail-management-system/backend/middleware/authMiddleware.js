const jwt = require("jsonwebtoken");
const Warden = require("../models/Warden");
const Jailer = require("../models/Jailer");
const Visitor = require("../models/Visitor");

const ROLES = { WARDEN: "warden", JAILER: "jailer", VISITOR: "visitor" };
const STAFF = [ROLES.WARDEN, ROLES.JAILER];

const MODEL_BY_ROLE = {
  [ROLES.WARDEN]: Warden,
  [ROLES.JAILER]: Jailer,
  [ROLES.VISITOR]: Visitor,
};

// Signs a login token. Every token carries the user's role so routes can
// tell a visitor from a jailer or warden, and the account's sessionVersion:
// changing the password raises it, which ends the sessions started before.
const signToken = (user, role) =>
  jwt.sign({ id: user._id, email: user.email, role, sv: user.sessionVersion ?? 0 }, process.env.JWT_SECRET, {
    expiresIn: "1h",
  });

// Verifies "Authorization: Bearer <token>" and sets req.user = { id, email, role }.
// The account must still exist, its password must not have changed since the
// token was issued, and a deactivated jailer is rejected even if their token
// has not expired yet. Both answer 401, because the token no longer
// signs anyone in: the frontend logs out on 401 (a 403 would leave the jailer
// on a page where every request fails until the token expires).
const authenticate = async (req, res, next) => {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ message: "Authentication required" });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: "Invalid or expired token" });
  }

  const Model = MODEL_BY_ROLE[decoded.role];
  if (!Model) {
    return res.status(401).json({ message: "Invalid or expired token" });
  }

  try {
    const account = await Model.findById(decoded.id).select("_id isActive sessionVersion");
    if (!account) {
      return res.status(401).json({ message: "Account no longer exists" });
    }
    // Checked first: deactivating also raises sessionVersion, and the jailer
    // should be told why they were logged out.
    if (decoded.role === ROLES.JAILER && account.isActive === false) {
      return res.status(401).json({ message: "Account is deactivated", code: "ACCOUNT_DEACTIVATED" });
    }
    // Tokens from before this field existed carry no number: they count as 0.
    // Raised by a password change, or when a jailer was deactivated.
    if ((decoded.sv ?? 0) !== (account.sessionVersion ?? 0)) {
      return res.status(401).json({ message: "Your session has ended. Log in again.", code: "SESSION_ENDED" });
    }
  } catch (error) {
    return res.status(500).json({ message: "Error verifying account" });
  }

  req.user = { id: decoded.id, email: decoded.email, role: decoded.role };
  next();
};

// Like authenticate, but lets requests without an Authorization header through
// (req.user stays undefined). Used where the handler decides, e.g. first-warden setup.
const optionalAuthenticate = (req, res, next) => {
  if (!req.headers.authorization) return next();
  return authenticate(req, res, next);
};

// Use after authenticate: authorize("warden"), authorize(...STAFF), etc.
const authorize = (...allowedRoles) => (req, res, next) => {
  if (!req.user || !allowedRoles.includes(req.user.role)) {
    return res.status(403).json({ message: "You do not have permission to do this" });
  }
  next();
};

// authenticate + authorize in one, for route definitions.
const requireRole = (...allowedRoles) => [authenticate, authorize(...allowedRoles)];

module.exports = {
  ROLES,
  STAFF,
  signToken,
  authenticate,
  optionalAuthenticate,
  authorize,
  requireRole,
};
