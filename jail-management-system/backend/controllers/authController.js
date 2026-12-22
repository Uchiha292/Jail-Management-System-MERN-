// One login for every role, and password reset by email.
//
// An email address can belong to a warden, a jailer and/or a visitor account
// (each kind is stored separately). Login checks all three with the password:
// - no account matches: 401, the same answer for an unknown email and a wrong
//   password, so the login form does not reveal who has an account;
// - one matches: logged in as that role;
// - several match: 409 CHOOSE_ROLE with the roles, and the client sends the
//   login again with `role` set.
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const Warden = require("../models/Warden");
const Jailer = require("../models/Jailer");
const Visitor = require("../models/Visitor");
const { signToken, ROLES } = require("../middleware/authMiddleware");
const { sendMail } = require("../services/mailer");
const { frontendUrl } = require("../services/frontendUrl");
const { passwordProblem } = require("../services/passwordRules");

// Checked in this order; the order is also how roles are listed to the user.
const ACCOUNT_TYPES = [
  { role: ROLES.WARDEN, Model: Warden },
  { role: ROLES.JAILER, Model: Jailer },
  { role: ROLES.VISITOR, Model: Visitor },
];

const WRONG_LOGIN = "Wrong email or password.";
const RESET_TOKEN_MINUTES = 30;

// Compared against when no account has the email, so an unknown email takes
// as long to answer as a wrong password.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

const normalizeEmail = (email) => (typeof email === "string" ? email.trim().toLowerCase() : "");

// What the frontend keeps about the logged-in user.
const publicUser = (account, role) => ({
  id: account._id,
  name: account.name,
  email: account.email,
  ...(role === ROLES.VISITOR ? { contact: account.contact } : {}),
});

const sendLogin = (res, account, role) =>
  res.status(200).json({
    message: "Login successful",
    token: signToken(account, role),
    role,
    user: publicUser(account, role),
    // The response keys the old per-role logins returned, for older clients.
    [role]: publicUser(account, role),
  });

// The accounts with this email whose password matches, as [{ role, account }].
const findMatchingAccounts = async (email, password, types) => {
  const found = await Promise.all(types.map(({ Model }) => Model.findOne({ email })));
  const candidates = types.map((type, i) => ({ role: type.role, account: found[i] })).filter((c) => c.account);
  if (candidates.length === 0) {
    await bcrypt.compare(password, DUMMY_HASH);
    return [];
  }
  const ok = await Promise.all(candidates.map((c) => bcrypt.compare(password, c.account.password)));
  return candidates.filter((_, i) => ok[i]);
};

// Logs in with email and password, among the given account types.
const loginAmong = (types) => async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const { password, role: chosenRole } = req.body;

  if (!email || typeof password !== "string" || !password) {
    return res.status(400).json({ message: "Email and password are required." });
  }

  try {
    const matches = await findMatchingAccounts(email, password, types);
    if (matches.length === 0) {
      return res.status(401).json({ message: WRONG_LOGIN });
    }

    // A deactivated jailer keeps the account but cannot log in with it, and
    // nor can a visitor who has not confirmed their email yet.
    const deactivated = (m) => m.role === ROLES.JAILER && !m.account.isActive;
    const unconfirmed = (m) => m.role === ROLES.VISITOR && m.account.emailVerified === false;
    const usable = matches.filter((m) => !deactivated(m) && !unconfirmed(m));
    if (usable.length === 0) {
      if (matches.some(unconfirmed)) {
        return res.status(403).json({
          message: "Confirm your email first: open the link we sent when you signed up. You can ask for a new one.",
          code: "EMAIL_NOT_VERIFIED",
          email,
        });
      }
      return res.status(403).json({
        message: "Your account has been deactivated. Contact a warden.",
        code: "ACCOUNT_DEACTIVATED",
      });
    }

    if (chosenRole) {
      const chosen = usable.find((m) => m.role === chosenRole);
      if (!chosen) return res.status(401).json({ message: WRONG_LOGIN });
      return sendLogin(res, chosen.account, chosen.role);
    }

    if (usable.length > 1) {
      return res.status(409).json({
        message: "This email has more than one kind of account. Choose how to log in.",
        code: "CHOOSE_ROLE",
        roles: usable.map((m) => m.role),
      });
    }

    return sendLogin(res, usable[0].account, usable[0].role);
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

// POST /api/auth/login: any role.
const login = loginAmong(ACCOUNT_TYPES);

// The old per-role endpoints (POST /api/warden/login etc.) run the same code
// limited to one role.
const loginAs = (role) => loginAmong(ACCOUNT_TYPES.filter((t) => t.role === role));

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

// Which accounts may reset their password: not a deactivated jailer (a
// warden reactivates them first).
const resettable = (role) => (role === ROLES.JAILER ? { isActive: { $ne: false } } : {});

const ROLE_NAMES = { [ROLES.WARDEN]: "warden", [ROLES.JAILER]: "jailer", [ROLES.VISITOR]: "visitor" };

// POST /api/auth/forgot-password { email }
// Always answers the same, whether or not the email has an account. Each
// account with that email gets a token of its own, single-use and valid for
// RESET_TOKEN_MINUTES, so a reset changes the password of one account only:
// an email with a warden and a visitor account gets one link for each.
const forgotPassword = async (req, res) => {
  const email = normalizeEmail(req.body.email);
  if (!email) {
    return res.status(400).json({ message: "Enter your email address." });
  }

  const answer = {
    message: "If an account uses that email, we've sent a link to reset the password. It works for 30 minutes.",
  };

  try {
    const expires = new Date(Date.now() + RESET_TOKEN_MINUTES * 60 * 1000);
    const links = [];
    for (const { role, Model } of ACCOUNT_TYPES) {
      const token = crypto.randomBytes(32).toString("hex");
      const updated = await Model.updateOne(
        { email, ...resettable(role) },
        { passwordResetHash: hashToken(token), passwordResetExpires: expires }
      );
      if (updated.matchedCount > 0) {
        links.push({ role, link: `${frontendUrl()}/reset-password?token=${token}` });
      }
    }

    if (links.length > 0) {
      const body =
        links.length === 1
          ? `To choose a new password, open this link within ${RESET_TOKEN_MINUTES} minutes:\n${links[0].link}\n\n`
          : `This email has more than one kind of account. Each link changes the password of one account only. ` +
            `They work for ${RESET_TOKEN_MINUTES} minutes.\n\n` +
            links.map(({ role, link }) => `Your ${ROLE_NAMES[role]} account:\n${link}\n\n`).join("");
      await sendMail({
        to: email,
        subject: "Reset your Jail Management password",
        text:
          `Someone asked to reset the password for ${email}.\n\n` +
          body +
          "If you did not ask for this, ignore this email: your password stays the same.",
      });
    }
    res.status(200).json(answer);
  } catch (error) {
    console.error("Password reset email failed:", error.message);
    res.status(500).json({ message: "We couldn't send the email right now. Please try again later." });
  }
};

// POST /api/auth/reset-password { token, password }
// Sets the new password on the one account the token was issued to, clears
// the token so the link works only once, and ends every session that account
// had open (someone who knew the old password is logged out too).
const resetPassword = async (req, res) => {
  const { token, password } = req.body;
  if (typeof token !== "string" || !token || typeof password !== "string" || !password) {
    return res.status(400).json({ message: "A reset link and a new password are required." });
  }
  const weak = passwordProblem(password);
  if (weak) return res.status(400).json({ message: weak });

  try {
    const valid = { passwordResetHash: hashToken(token), passwordResetExpires: { $gt: new Date() } };
    const hashed = await bcrypt.hash(password, 10);
    let changed = 0;
    for (const { role, Model } of ACCOUNT_TYPES) {
      const result = await Model.updateOne({ ...valid, ...resettable(role) }, {
        $set: { password: hashed },
        $unset: { passwordResetHash: 1, passwordResetExpires: 1 },
        $inc: { sessionVersion: 1 }, // logs out every device still signed in
      });
      changed += result.modifiedCount;
      if (changed > 0) break; // a token belongs to one account
    }
    if (changed === 0) {
      return res.status(400).json({ message: "This reset link is invalid or has expired. Ask for a new one." });
    }
    res.status(200).json({ message: "Your password has been changed. You can log in now." });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

module.exports = { login, loginAs, forgotPassword, resetPassword };
