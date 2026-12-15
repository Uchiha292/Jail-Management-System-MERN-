// backend/controllers/wardenController.js
const Warden = require('../models/Warden');
const bcrypt = require('bcryptjs'); // Import bcryptjs
const { ROLES } = require('../middleware/authMiddleware');
const { passwordProblem } = require('../services/passwordRules');
const { readEmail } = require('../services/validation');

// Add Warden (Hash Password)
const addWarden = async (req, res) => {
  const { name, password } = req.body;

  if (!name || !req.body.email || !password) { // Check if password is provided
    return res.status(400).json({ message: "All fields (name, email, password) are required" });
  }

  const checkedEmail = readEmail(req.body.email);
  if (checkedEmail.problem) return res.status(400).json({ message: checkedEmail.problem });
  const email = checkedEmail.value;

  const weak = passwordProblem(password, { email });
  if (weak) return res.status(400).json({ message: weak });

  try {
    // Only an existing warden may add another warden. The one exception is
    // when no warden exists yet, so the very first account can be created.
    const isSetup = req.user?.role !== ROLES.WARDEN;
    if (isSetup && (await Warden.countDocuments()) > 0) {
      return res.status(403).json({ message: "Only a warden can add another warden" });
    }

    // Only other wardens count: the same email may also have a jailer or
    // visitor account (login then asks which one to use).
    if (await Warden.exists({ email })) {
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
      return res.status(400).json({ message: "Email already exists" });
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

module.exports = { addWarden, getSetupStatus };