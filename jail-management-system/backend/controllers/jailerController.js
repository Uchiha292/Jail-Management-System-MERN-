const bcrypt = require('bcryptjs');
const { signToken, ROLES } = require('../middleware/authMiddleware');
const Jailer = require("../models/Jailer");


// Login Jailer
const LoginJailer = async (req, res) => {
  const { email, password } = req.body;

  // Validate required fields
  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required" });
  }

  try {
    // Check if jailer exists
    const jailer = await Jailer.findOne({ email });
    if (!jailer) {
      return res.status(404).json({ message: "jailer not found" });
    }

    // Comparing passwords
    const isPasswordMatch = await bcrypt.compare(password, jailer.password);
    if (!isPasswordMatch) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    // Deactivated jailers keep their account but cannot sign in
    if (!jailer.isActive) {
      return res.status(403).json({ message: "This jailer account is deactivated" });
    }

    const token = signToken(jailer, ROLES.JAILER);

    res.status(200).json({
      message: "Login successful",
      token,
      jailer: {
        id: jailer._id,
        name: jailer.name,
        email: jailer.email,
      },
    });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

const addJailer = async (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ message: "All fields are required" });
  }

  try {
    const existingJailer = await Jailer.findOne({ email });
    if (existingJailer) {
      return res.status(400).json({ message: "Email already registered" });
    }

    // Hash the password before saving
    const hashedPassword = await bcrypt.hash(password, 10); // 10 is the salt rounds

    const newJailer = new Jailer({ name, email, password: hashedPassword }); // Use hashed password
    await newJailer.save();
    res.status(201).json({ message: "Jailer added successfully", jailer: newJailer });
  } catch (error) {
    console.error("Error adding jailer:", error); // Log the actual error for debugging
    res.status(500).json({ message: "Server error", error: error.message });
  }
};


// Updating jailer
const updateJailer = async (req, res) => {
  const { id } = req.params;
  const { name, email, password } = req.body;

  // Only change the fields that were sent, and never store a plain-text password
  const updates = {};
  if (name) updates.name = name;
  if (email) updates.email = email;

  try {
    if (password) updates.password = await bcrypt.hash(password, 10);

    const updatedJailer = await Jailer.findByIdAndUpdate(id, updates, { new: true, runValidators: true });
    if (!updatedJailer) {
      return res.status(404).json({ message: "Jailer not found" });
    }
    res.status(200).json({ message: "Jailer updated successfully", jailer: updatedJailer });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

// Deactivate jailer
const deactivateJailer = async (req, res) => {
    const { id } = req.params;

    try {
        const jailer = await Jailer.findById(id);

        // Check if the jailer exists
        if (!jailer) {
            return res.status(404).json({ message: "Jailer not found" });
        }

        // Check if the jailer is already inactive
        if (!jailer.isActive) {
            return res.status(400).json({ message: "Jailer already inactive" });
        }

        // Updating jailer's status to inactive
        jailer.isActive = false;
        await jailer.save();

        res.status(200).json({ message: "Jailer deactivated successfully", jailer });
    } catch (error) {
        res.status(500).json({ message: "Server error", error: error.message });
    }
};


// Activate jailer
const activateJailer = async (req, res) => {
    const { id } = req.params;

    try {
        const jailer = await Jailer.findById(id);

        // Check if the jailer exists
        if (!jailer) {
            return res.status(404).json({ message: "Jailer not found" });
        }

        // Check if the jailer is already active
        if (jailer.isActive) {
            return res.status(400).json({ message: "Jailer already active" });
        }

        // Updating jailer's staus to active
        jailer.isActive = true;
        await jailer.save();

        res.status(200).json({ message: "Jailer activated successfully", jailer });
    } catch (error) {
        res.status(500).json({ message: "Server error", error: error.message });
    }
};


// Get all jailers
const getAllJailers = async (req, res) => {
  try {
    const jailers = await Jailer.find();
    res.status(200).json(jailers);
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

module.exports = {
  LoginJailer,
  addJailer,
  updateJailer,
  deactivateJailer,
  activateJailer,
  getAllJailers,
};