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
const { clearLoginFailures } = require("../middleware/rateLimits");
const { serverError } = require("../services/serverError");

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
    serverError(res, error, "Server error");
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

// At most this many reset links per account are kept waiting at once (the
// rate limit allows 3 emails to one address an hour, and a link lasts 30
// minutes, so this is never reached in practice).
const MAX_WAITING_LINKS = 5;

// POST /api/auth/forgot-password { email }
// Always answers the same, whether or not the email has an account. Each
// account with that email gets a token of its own, single-use and valid for
// RESET_TOKEN_MINUTES, so a reset changes the password of one account only:
// an email with a warden and a visitor account gets one link for each.
// A new link does not cancel the ones already sent: otherwise anyone could
// keep cancelling someone's reset by asking for another in their name.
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
      const added = { hash: hashToken(token), expires };
      // One write: drop the account's expired links, add this one, keep the
      // newest MAX_WAITING_LINKS. (Also clears the single-link fields used
      // before, which nothing reads any more.)
      const updated = await Model.collection.updateOne({ email, ...resettable(role) }, [
        {
          $set: {
            passwordResets: {
              $slice: [
                {
                  $concatArrays: [
                    { $filter: { input: { $ifNull: ["$passwordResets", []] }, cond: { $gt: ["$$this.expires", "$$NOW"] } } },
                    { $literal: [added] },
                  ],
                },
                -MAX_WAITING_LINKS,
              ],
            },
          },
        },
        { $unset: ["passwordResetHash", "passwordResetExpires"] },
      ]);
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
    console.error("Password reset email failed:", error);
    res.status(500).json({ message: "We couldn't send the email right now. Please try again later." });
  }
};

const INVALID_LINK = "This reset link is invalid or has expired. Ask for a new one.";

// POST /api/auth/reset-password { token, password }
// Sets the new password on the one account the token was issued to, clears
// every reset link that account had so none works again, and ends every
// session it had open (someone who knew the old password is logged out too).
// The new password is checked against that account's email.
const resetPassword = async (req, res) => {
  const { token, password } = req.body;
  if (typeof token !== "string" || !token || token.length > 128 || typeof password !== "string" || !password) {
    return res.status(400).json({ message: "A reset link and a new password are required." });
  }

  try {
    const valid = { passwordResets: { $elemMatch: { hash: hashToken(token), expires: { $gt: new Date() } } } };
    let found = null;
    for (const { role, Model } of ACCOUNT_TYPES) {
      const account = await Model.findOne({ ...valid, ...resettable(role) }).select("email");
      if (account) {
        found = { role, Model, account };
        break; // a token belongs to one account
      }
    }
    if (!found) return res.status(400).json({ message: INVALID_LINK });

    // Refused passwords leave the link usable, to try again with another
    const weak = passwordProblem(password, { email: found.account.email });
    if (weak) return res.status(400).json({ message: weak });

    const hashed = await bcrypt.hash(password, 10);
    const result = await found.Model.updateOne({ _id: found.account._id, ...valid, ...resettable(found.role) }, {
      $set: { password: hashed },
      $unset: { passwordResets: 1 },
      $inc: { sessionVersion: 1 }, // logs out every device still signed in
    });
    // The same link used twice at once: only the first changes the password
    if (result.modifiedCount === 0) return res.status(400).json({ message: INVALID_LINK });

    clearLoginFailures(found.account.email);
    res.status(200).json({ message: "Your password has been changed. You can log in now." });
  } catch (error) {
    serverError(res, error, "Server error");
  }
};

module.exports = { login, loginAs, forgotPassword, resetPassword };
