const mongoose = require("mongoose");
const Visitor = require("../models/Visitor");
const bcrypt = require("bcryptjs"); // For password hashing
const { signToken, ROLES } = require("../middleware/authMiddleware");
const { passwordProblem } = require("../services/passwordRules");
const { readEmail, readCnic, readContact, readText, TEXT_LIMITS } = require("../services/validation");
const crypto = require("crypto");
const { sendMail } = require("../services/mailer");
const { frontendUrl } = require("../services/frontendUrl");
const { findPage, pagingOr400 } = require("../services/pagination");
const { serverError } = require("../services/serverError");

const DUPLICATE_FIELD = { email: "Email", cnic: "CNIC", contact: "Contact" };

// How long the link that confirms a new visitor's email works. An account
// still unconfirmed after that can be replaced by a new sign-up with the same
// email, CNIC or contact, so a sign-up with someone else's details holds them
// for this long at most.
const VERIFY_HOURS = 24;

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

// Unconfirmed accounts whose link has expired.
const expiredUnconfirmed = () => ({ emailVerified: false, emailVerifyExpires: { $lt: new Date() } });

// A new confirmation token for an account: { token, hash }.
const newVerifyToken = () => {
  const token = crypto.randomBytes(32).toString("hex");
  return { token, hash: hashToken(token) };
};

const sendVerifyEmail = (visitor, token) =>
  sendMail({
    to: visitor.email,
    subject: "Confirm your email for Jail Management",
    text:
      `Someone signed up for a visitor account as ${visitor.name}, using ${visitor.email}.\n\n` +
      `To confirm that this email is yours and start using the account, open this link within ${VERIFY_HOURS} hours:\n` +
      `${frontendUrl()}/verify-email?token=${token}\n\n` +
      "If you did not sign up, ignore this email. The account cannot be used without this link, and anyone can sign up with this email again once the link has expired.",
  });

// What the frontend keeps about a signed-in visitor (as login answers).
const loggedIn = (res, status, visitor, message) => {
  const user = { id: visitor._id, name: visitor.name, email: visitor.email, contact: visitor.contact };
  return res.status(status).json({
    message,
    token: signToken(visitor, ROLES.VISITOR),
    role: ROLES.VISITOR,
    user,
    visitor: user, // the key older clients read
  });
};

// Register a new visitor. The account starts with its email unconfirmed: we
// email a link, and the visitor can log in once they have opened it. Someone
// who arrived from "Continue with Google" sends Google's credential along;
// if it is for the same email, the email is confirmed already and they are
// logged in straight away.
const registerVisitor = async (req, res) => {
  const { name, password, confirmPassword, googleCredential } = req.body;

  // Validate required fields
  if (!name || !req.body.email || !req.body.contact || !password || !confirmPassword || !req.body.cnic) {
    return res.status(400).json({ message: "All fields are required" });
  }
  if (googleCredential !== undefined && typeof googleCredential !== "string") {
    return res.status(400).json({ message: "The Google credential must be text." });
  }

  // Check formats, and store them one way so duplicates are caught however they were typed
  const email = readEmail(req.body.email);
  const cnic = readCnic(req.body.cnic);
  const contact = readContact(req.body.contact);
  const checkedName = readText(name, { label: "The name", max: TEXT_LIMITS.name });
  const badFormat = checkedName.problem || email.problem || cnic.problem || contact.problem;
  if (badFormat) return res.status(400).json({ message: badFormat });

  // Validate password match
  if (password !== confirmPassword) {
    return res.status(400).json({ message: "Passwords do not match" });
  }

  const weak = passwordProblem(password, { email: email.value });
  if (weak) return res.status(400).json({ message: weak });

  let visitor;
  try {
    let confirmedByGoogle = false;
    if (googleCredential && process.env.GOOGLE_CLIENT_ID) {
      // If Google can't be reached, the email is confirmed by link instead
      const google = await verifyGoogleCredential(googleCredential).catch((error) => {
        if (error instanceof GoogleUnavailableError) return null;
        throw error;
      });
      confirmedByGoogle = google?.email === email.value;
    }

    // Sign-ups never confirmed in time give their details up
    const details = [{ email: email.value }, { cnic: cnic.value }, { contact: contact.value }];
    await Visitor.deleteMany({ $or: details, ...expiredUnconfirmed() });

    // Check for duplicates, one field at a time so the message says which
    for (const field of ["email", "cnic", "contact"]) {
      const value = { email, cnic, contact }[field].value;
      if (await Visitor.exists({ [field]: value })) {
        return res.status(400).json({ message: `${DUPLICATE_FIELD[field]} already registered` });
      }
    }

    // Hash the password
    const hashedPassword = await bcrypt.hash(password, 10);
    const { token, hash } = newVerifyToken();

    visitor = new Visitor({
      name: checkedName.value,
      email: email.value,
      contact: contact.value,
      password: hashedPassword,
      cnic: cnic.value,
      emailVerified: confirmedByGoogle,
      ...(confirmedByGoogle ? {} : { emailVerifyHash: hash, emailVerifyExpires: new Date(Date.now() + VERIFY_HOURS * 60 * 60 * 1000) }),
    });
    await visitor.save();

    if (confirmedByGoogle) {
      return loggedIn(res, 201, visitor, "Visitor registered successfully");
    }

    try {
      await sendVerifyEmail(visitor, token);
    } catch (mailError) {
      // Without the email the account could never be used: take it back, so
      // the visitor can simply try again.
      console.error("Confirmation email failed:", mailError.message);
      await Visitor.deleteOne({ _id: visitor._id });
      return res.status(500).json({ message: "We couldn't send the confirmation email right now. Please try again later." });
    }

    res.status(201).json({
      message: `Almost done: we've sent a link to ${visitor.email}. Open it within ${VERIFY_HOURS} hours to confirm your email, then log in.`,
      verificationRequired: true,
      email: visitor.email,
    });
  } catch (error) {
    if (error.code === 11000) {
      // The same details were registered by another request a moment ago
      const field = Object.keys(error.keyPattern ?? {})[0];
      return res.status(400).json({ message: `${DUPLICATE_FIELD[field] ?? "Account"} already registered` });
    }
    serverError(res, error, "Server error");
  }
};

// POST /api/visitors/verify-email { token }: confirms the email the link
// was sent to, and logs the visitor in. The link works once.
const verifyEmail = async (req, res) => {
  const { token } = req.body;
  if (typeof token !== "string" || !token) {
    return res.status(400).json({ message: "The confirmation link is incomplete." });
  }

  try {
    const visitor = await Visitor.findOneAndUpdate(
      { emailVerified: false, emailVerifyHash: hashToken(token), emailVerifyExpires: { $gt: new Date() } },
      { $set: { emailVerified: true }, $unset: { emailVerifyHash: 1, emailVerifyExpires: 1 } },
      { returnDocument: "after" }
    );
    if (!visitor) {
      return res.status(400).json({
        message: "This confirmation link is invalid, already used or has expired. Log in to ask for a new one, or sign up again if it has expired.",
      });
    }
    return loggedIn(res, 200, visitor, "Your email is confirmed. Welcome!");
  } catch (error) {
    serverError(res, error, "Server error");
  }
};

// POST /api/visitors/resend-verification { email }: sends a new confirmation
// link to an account still waiting for one. Always answers the same, so it
// does not reveal who has an account. The new link expires when the first
// did: asking again does not keep an account waiting any longer.
const resendVerification = async (req, res) => {
  const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!email) return res.status(400).json({ message: "Enter your email address." });

  const answer = { message: "If that email has an account waiting to be confirmed, we've sent a new link." };
  try {
    const { token, hash } = newVerifyToken();
    const visitor = await Visitor.findOneAndUpdate(
      { email, emailVerified: false, emailVerifyExpires: { $gt: new Date() } },
      { emailVerifyHash: hash },
      { returnDocument: "after" }
    );
    if (visitor) await sendVerifyEmail(visitor, token);
    res.status(200).json(answer);
  } catch (error) {
    console.error("Confirmation email failed:", error.message);
    res.status(500).json({ message: "We couldn't send the email right now. Please try again later." });
  }
};


// How long to wait for Google before giving up on a sign-in.
const GOOGLE_TIMEOUT_MS = 5000;
// A Google ID token is a JWT of 1-2 KB; anything far longer is not one.
const MAX_CREDENTIAL_LENGTH = 4096;

class GoogleUnavailableError extends Error {}

// Checks a Google ID token (the `credential` the Google sign-in button gives the
// frontend) with Google and returns its verified email and name, or null.
// Throws GoogleUnavailableError when Google cannot be reached or takes longer
// than GOOGLE_TIMEOUT_MS, so a slow Google cannot hold requests open.
const verifyGoogleCredential = async (credential) => {
  if (credential.length > MAX_CREDENTIAL_LENGTH) return null;
  const url = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`;
  let response;
  try {
    // Google rejects expired or forged tokens here
    response = await fetch(url, { signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS) });
  } catch (error) {
    throw new GoogleUnavailableError(`Google did not answer: ${error.message}`);
  }
  if (!response.ok) return null;
  const info = await response.json();

  const issuedForUs = info.aud === process.env.GOOGLE_CLIENT_ID;
  const fromGoogle = ["accounts.google.com", "https://accounts.google.com"].includes(info.iss);
  const emailVerified = info.email_verified === true || info.email_verified === "true";
  if (!issuedForUs || !fromGoogle || !emailVerified || !info.email) return null;

  return { email: info.email.toLowerCase(), name: info.name };
};

// Sign in with Google. Only for visitors who already have an account with the
// same email, confirmed: Google does not give us the CNIC and contact number
// an account needs, so new visitors register with the form first (and send
// the credential with it, which confirms their email). An account whose email
// is not confirmed is never signed into this way: whoever made it may not own
// the email, and would still know its password.
const googleLoginVisitor = async (req, res) => {
  if (!process.env.GOOGLE_CLIENT_ID) {
    return res.status(503).json({ message: "Google sign-in is not configured on this server." });
  }

  const { credential } = req.body;
  if (typeof credential !== "string" || !credential) {
    return res.status(400).json({ message: "Google credential is required" });
  }

  try {
    const google = await verifyGoogleCredential(credential);
    if (!google) {
      return res.status(400).json({ message: "Google sign-in could not be verified" }); // not 401: the frontend logs out on 401
    }

    // A sign-up with this email never confirmed in time: it gives the email up
    await Visitor.deleteMany({ email: google.email, ...expiredUnconfirmed() });

    const visitor = await Visitor.findOne({ email: google.email });
    if (!visitor) {
      // The frontend uses email/name to fill in the registration form.
      return res.status(404).json({
        message: "No visitor account uses this Google email yet. Please complete registration first.",
        email: google.email,
        name: google.name,
      });
    }
    if (visitor.emailVerified === false) {
      return res.status(409).json({
        message: `An account with this email is waiting for its email to be confirmed. Open the link sent to ${google.email}; if you did not sign up, the account stops blocking this email ${VERIFY_HOURS} hours after it was made.`,
        code: "EMAIL_NOT_VERIFIED",
        email: google.email,
      });
    }

    return loggedIn(res, 200, visitor, "Login successful");
  } catch (error) {
    if (error instanceof GoogleUnavailableError) {
      console.error(error.message);
      return res.status(503).json({ message: "Google sign-in is not responding right now. Try again, or log in with your password." });
    }
    serverError(res, error, "Server error");
  }
};

// All visitors (staff only; password hashes are never returned)
const getAllVisitors = async (req, res) => {
  const paging = pagingOr400(req, res);
  if (!paging) return;
  try {
    res.status(200).json(await findPage(Visitor, {}, paging, (query) => query.sort({ name: 1, _id: 1 })));
  } catch (error) {
    serverError(res, error, "Failed to retrieve visitors");
  }
};

// The signed-in visitor's own profile
const getMyProfile = async (req, res) => {
  try {
    const visitor = await Visitor.findById(req.user.id);
    if (!visitor) {
      return res.status(404).json({ message: "Visitor not found" });
    }
    res.status(200).json(visitor);
  } catch (error) {
    serverError(res, error, "Failed to retrieve visitor");
  }
};

// A specific visitor by ID (staff only)
const getVisitorById = async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ message: "Invalid visitor ID format" });
  }

  try {
    const visitor = await Visitor.findById(id);
    if (!visitor) {
      return res.status(404).json({ message: "Visitor not found" });
    }
    res.status(200).json(visitor);
  } catch (error) {
    serverError(res, error, "Failed to retrieve visitor");
  }
};

module.exports = {
  registerVisitor,
  verifyEmail,
  resendVerification,
  googleLoginVisitor,
  getAllVisitors,
  getMyProfile,
  getVisitorById,
};
