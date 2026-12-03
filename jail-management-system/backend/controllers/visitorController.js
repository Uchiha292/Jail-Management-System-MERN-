const mongoose = require("mongoose");
const Visitor = require("../models/Visitor");
const bcrypt = require("bcryptjs"); // For password hashing
const { signToken, ROLES } = require("../middleware/authMiddleware");

// Register a new visitor
const registerVisitor = async (req, res) => {
  const { name, email, contact, password, confirmPassword, cnic } = req.body;

  // Validate required fields
  if (!name || !email || !contact || !password || !confirmPassword || !cnic) {
    return res.status(400).json({ message: "All fields are required" });
  }

  // Validate password match
  if (password !== confirmPassword) {
    return res.status(400).json({ message: "Passwords do not match" });
  }

  try {
    // Check for duplicate email
    const existingVisitor = await Visitor.findOne({ email });
    if (existingVisitor) {
      return res.status(400).json({ message: "Email already registered" });
    }

    // Check for duplicate CNIC
    const existingCNIC = await Visitor.findOne({ cnic });
    if (existingCNIC) {
      return res.status(400).json({ message: "CNIC already registered" });
    }

    // Check for duplicate contact
    const existingContact = await Visitor.findOne({ contact });
    if (existingContact) {
      return res.status(400).json({ message: "Contact already registered" });
    }

    // Hash the password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Save the new visitor
    const visitor = new Visitor({
      name,
      email,
      contact,
      password: hashedPassword,
      cnic,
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
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

const loginVisitor = async (req, res) => {
  const { email, password } = req.body;  // Accept email instead of cnic

  // Validate required fields
  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required" });
  }

  try {
    // Check if visitor exists using email instead of CNIC
    const visitor = await Visitor.findOne({ email });  // Search by email
    if (!visitor) {
      return res.status(404).json({ message: "Visitor not found" });
    }

    // Compare passwords
    const isPasswordMatch = await bcrypt.compare(password, visitor.password);
    if (!isPasswordMatch) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    // Generate JWT token
    const token = signToken(visitor, ROLES.VISITOR);

    res.status(200).json({
      message: "Login successful",
      token,
      visitor: {
        id: visitor._id,
        name: visitor.name,
        email: visitor.email,  // Include email in response
        contact: visitor.contact,
      },
    });
  } catch (error) {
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
  loginVisitor,
  googleLoginVisitor,
  getAllVisitors,
  getMyProfile,
  getVisitorById,
};
