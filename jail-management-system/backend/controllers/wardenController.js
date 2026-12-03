// backend/controllers/wardenController.js
const Warden = require('../models/Warden');
const Jailer = require("../models/Jailer");
const Visitor = require("../models/Visitor");
const bcrypt = require('bcryptjs'); // Import bcryptjs
const { signToken, ROLES } = require('../middleware/authMiddleware');

// Login Warden
const loginWarden = async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required" });
  }

  try {
    const warden = await Warden.findOne({ email });
    if (!warden) {
      return res.status(404).json({ message: "Warden not found" });
    }

    // Compare the provided password with the hashed password in the database
    const isPasswordMatch = await bcrypt.compare(password, warden.password);
    if (!isPasswordMatch) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const token = signToken(warden, ROLES.WARDEN);

    res.status(200).json({
      message: "Login successful",
      token,
      warden: {
        id: warden._id,
        name: warden.name,
        email: warden.email,
      },
    });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

// Add Warden (Hash Password)
const addWarden = async (req, res) => {
  const { name, email, password } = req.body; // Get password from request body

  if (!name || !email || !password) { // Check if password is provided
    return res.status(400).json({ message: "All fields (name, email, password) are required" });
  }

  try {
    // Only an existing warden may add another warden. The one exception is
    // when no warden exists yet, so the very first account can be created.
    const isSetup = req.user?.role !== ROLES.WARDEN;
    if (isSetup && (await Warden.countDocuments()) > 0) {
      return res.status(403).json({ message: "Only a warden can add another warden" });
    }

    // Check if user already exists across different models
    const warden = await Warden.findOne({ email });
    const jailer = await Jailer.findOne({ email });
    const visitor = await Visitor.findOne({ email });
    if (warden || jailer || visitor) {
      return res.status(400).json({ message: "Email already exists" });
    }

    // Hash the password before saving
    const hashedPassword = await bcrypt.hash(password, 10); // 10 is the salt rounds

    const newWarden = new Warden({
      name,
      email,
      password: hashedPassword, // Save the hashed password, not the plain one
      // Two setup requests can both pass the count check above; this unique
      // field lets the database keep only one of them.
      setupSlot: isSetup ? Warden.FIRST_WARDEN_SLOT : undefined,
    });
    if (isSetup) await Warden.init(); // make sure the unique index exists first
    await newWarden.save();

    // Do NOT return the password in the response for security
    res.status(201).json({
      message: "Warden added successfully",
      warden: {
        id: newWarden._id,
        name: newWarden.name,
        email: newWarden.email,
        // DO NOT include password here
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      if (error.keyPattern?.setupSlot) {
        return res.status(403).json({ message: "The first warden has already been created. Log in as a warden to add another." });
      }
      return res.status(400).json({ message: `A warden with this ${Object.keys(error.keyPattern ?? {})[0] ?? "name or email"} already exists` });
    }
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

// Lets the frontend show the first-warden setup form only when it's needed.
const getSetupStatus = async (req, res) => {
  try {
    const wardenCount = await Warden.countDocuments();
    res.status(200).json({ needsFirstWarden: wardenCount === 0 });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};

module.exports = { loginWarden, addWarden, getSetupStatus };