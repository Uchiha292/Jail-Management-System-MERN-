const mongoose = require("mongoose");
const Visitor = require("../models/Visitor");
const bcrypt = require("bcryptjs"); // For password hashing
const { signToken, ROLES } = require("../middleware/authMiddleware");
const { passwordProblem } = require("../services/passwordRules");
const { readEmail, readCnic, readContact } = require("../services/validation");

// Register a new visitor
const DUPLICATE_FIELD = { email: "Email", cnic: "CNIC", contact: "Contact" };

const registerVisitor = async (req, res) => {
  const { name, password, confirmPassword } = req.body;

  // Validate required fields
  if (!name || !req.body.email || !req.body.contact || !password || !confirmPassword || !req.body.cnic) {
    return res.status(400).json({ message: "All fields are required" });
  }

  // Check formats, and store them one way so duplicates are caught however they were typed
  const email = readEmail(req.body.email);
  const cnic = readCnic(req.body.cnic);
  const contact = readContact(req.body.contact);
  const badFormat = email.problem || cnic.problem || contact.problem;
  if (badFormat) return res.status(400).json({ message: badFormat });

  // Validate password match
  if (password !== confirmPassword) {
    return res.status(400).json({ message: "Passwords do not match" });
  }

  const weak = passwordProblem(password, { email: email.value });
  if (weak) return res.status(400).json({ message: weak });

  try {
    // Check for duplicates, one field at a time so the message says which
    for (const field of ["email", "cnic", "contact"]) {
      const value = { email, cnic, contact }[field].value;
      if (await Visitor.exists({ [field]: value })) {
        return res.status(400).json({ message: `${DUPLICATE_FIELD[field]} already registered` });
      }
    }

    // Hash the password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Save the new visitor
    const visitor = new Visitor({
      name,
      email: email.value,
      contact: contact.value,
      password: hashedPassword,
      cnic: cnic.value,
    });
    await visitor.save();

    // Log the visitor in straight away; the frontend expects a token here.
    const token = signToken(visitor, ROLES.VISITOR);

    res.status(201).json({
      message: "Visitor registered successfully",
      token,
      visitor: {
        id: visitor._id,
        name: visitor.name,
        email: visitor.email,
        contact: visitor.contact,
        cnic: visitor.cnic,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      // The same details were registered by another request a moment ago
      const field = Object.keys(error.keyPattern ?? {})[0];
      return res.status(400).json({ message: `${DUPLICATE_FIELD[field] ?? "Account"} already registered` });
    }
    res.status(500).json({ message: "Server error", error: error.message });
  }
};


// Checks a Google ID token (the `credential` the Google sign-in button gives the
// frontend) with Google and returns its verified email and name, or null.
const verifyGoogleCredential = async (credential) => {
  const url = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`;
  const response = await fetch(url); // Google rejects expired or forged tokens here
  if (!response.ok) return null;
  const info = await response.json();

  const issuedForUs = info.aud === process.env.GOOGLE_CLIENT_ID;
  const fromGoogle = ["accounts.google.com", "https://accounts.google.com"].includes(info.iss);
  const emailVerified = info.email_verified === true || info.email_verified === "true";
  if (!issuedForUs || !fromGoogle || !emailVerified || !info.email) return null;

  return { email: info.email.toLowerCase(), name: info.name };
};

// Sign in with Google. Only for visitors who already have an account with the
// same email: Google does not give us the CNIC and contact number an account
// needs, so new visitors register with the form first.
const googleLoginVisitor = async (req, res) => {
  if (!process.env.GOOGLE_CLIENT_ID) {
    return res.status(503).json({ message: "Google sign-in is not configured on this server." });
  }

  const { credential } = req.body;
  if (!credential) {
    return res.status(400).json({ message: "Google credential is required" });
  }

  try {
    const google = await verifyGoogleCredential(credential);
    if (!google) {
      return res.status(400).json({ message: "Google sign-in could not be verified" }); // not 401: the frontend logs out on 401
    }

    const visitor = await Visitor.findOne({ email: google.email });
    if (!visitor) {
      // The frontend uses email/name to fill in the registration form.
      return res.status(404).json({
        message: "No visitor account uses this Google email yet. Please complete registration first.",
        email: google.email,
        name: google.name,
      });
    }

    const token = signToken(visitor, ROLES.VISITOR);
    res.status(200).json({
      message: "Login successful",
      token,
      visitor: {
        id: visitor._id,
        name: visitor.name,
        email: visitor.email,
        contact: visitor.contact,
      },
    });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

// All visitors (staff only; password hashes are never returned)
const getAllVisitors = async (req, res) => {
  try {
    const visitors = await Visitor.find();
    res.status(200).json(visitors);
  } catch (error) {
    console.error("Error retrieving visitors:", error.message);
    res.status(500).json({ message: "Failed to retrieve visitors", error: error.message });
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
    console.error("Error retrieving visitor:", error.message);
    res.status(500).json({ message: "Failed to retrieve visitor", error: error.message });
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
    console.error("Error retrieving visitor:", error.message);
    res.status(500).json({ message: "Failed to retrieve visitor", error: error.message });
  }
};

module.exports = {
  registerVisitor,
  googleLoginVisitor,
  getAllVisitors,
  getMyProfile,
  getVisitorById,
};
