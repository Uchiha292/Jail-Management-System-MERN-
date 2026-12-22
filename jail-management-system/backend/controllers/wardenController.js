// backend/controllers/wardenController.js
const Warden = require('../models/Warden');
const bcrypt = require('bcryptjs'); // Import bcryptjs
const { ROLES } = require('../middleware/authMiddleware');
const { passwordProblem } = require('../services/passwordRules');
const { readEmail, readText, TEXT_LIMITS } = require('../services/validation');
const crypto = require('crypto');
const { serverError } = require("../services/serverError");

// First-time setup (creating the first warden without a login) needs the
// SETUP_TOKEN from the server's .env, so that whoever finds a fresh
// deployment first cannot make themselves its warden. Without a token of at
// least this length, setup is turned off.
const MIN_SETUP_TOKEN_LENGTH = 16;
const setupToken = () => {
  const token = process.env.SETUP_TOKEN?.trim() ?? '';
  return token.length >= MIN_SETUP_TOKEN_LENGTH ? token : null;
};

// Compares in constant time; the hashes give both sides the same length.
const sameToken = (given, expected) => {
  const hash = (value) => crypto.createHash('sha256').update(value).digest();
  return typeof given === 'string' && crypto.timingSafeEqual(hash(given), hash(expected));
};

// Why this setup request may not create a warden, or null.
const setupProblem = (given) => {
  const expected = setupToken();
  if (!expected) {
    return `First-time setup is turned off. Set SETUP_TOKEN (at least ${MIN_SETUP_TOKEN_LENGTH} characters) in the server's .env and restart it.`;
  }
  if (!sameToken(given, expected)) return 'The setup token is wrong.';
  return null;
};

// Add Warden (Hash Password)
const addWarden = async (req, res) => {
  const { name, password } = req.body;

  if (!name || !req.body.email || !password) { // Check if password is provided
    return res.status(400).json({ message: "All fields (name, email, password) are required" });
  }

  const checkedEmail = readEmail(req.body.email);
  if (checkedEmail.problem) return res.status(400).json({ message: checkedEmail.problem });
  const email = checkedEmail.value;
  const checkedName = readText(name, { label: "The name", max: TEXT_LIMITS.name });
  if (checkedName.problem) return res.status(400).json({ message: checkedName.problem });

  const weak = passwordProblem(password, { email });
  if (weak) return res.status(400).json({ message: weak });

  try {
    // Only an existing warden may add another warden. The one exception is
    // when no warden exists yet, so the very first account can be created.
    const isSetup = req.user?.role !== ROLES.WARDEN;
    if (isSetup && (await Warden.countDocuments()) > 0) {
      return res.status(403).json({ message: "Only a warden can add another warden" });
    }
    const notAllowed = isSetup && setupProblem(req.body.setupToken);
    if (notAllowed) return res.status(403).json({ message: notAllowed, code: 'SETUP_TOKEN' });

    // Only other wardens count: the same email may also have a jailer or
    // visitor account (login then asks which one to use).
    if (await Warden.exists({ email })) {
      return res.status(400).json({ message: "Email already exists" });
    }

    // Hash the password before saving
    const hashedPassword = await bcrypt.hash(password, 10); // 10 is the salt rounds

    const newWarden = new Warden({
      name: checkedName.value,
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
    serverError(res, error, "Server error");
  }
};

// Lets the frontend show the first-warden setup form only when it's needed,
// and say when the server has no SETUP_TOKEN.
const getSetupStatus = async (req, res) => {
  try {
    const wardenCount = await Warden.countDocuments();
    res.status(200).json({ needsFirstWarden: wardenCount === 0, setupEnabled: setupToken() !== null });
  } catch (error) {
    serverError(res, error, "Server error");
  }
};

module.exports = { addWarden, getSetupStatus };