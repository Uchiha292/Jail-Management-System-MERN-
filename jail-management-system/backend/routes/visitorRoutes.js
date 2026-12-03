const express = require("express");
const Visitor = require("../models/Visitor"); // Import the Visitor model
const { registerVisitor, loginVisitor, googleLoginVisitor } = require("../controllers/visitorController");
const { requireRole, STAFF, ROLES } = require("../middleware/authMiddleware");
const mongoose = require("mongoose");
const router = express.Router();

// Route to register a new visitor
router.post("/register", registerVisitor);
router.post("/login", loginVisitor);
router.post("/google", googleLoginVisitor); // sign in with a Google ID token

// Route to get all visitors (staff only; password hashes are never returned)
router.get("/", requireRole(...STAFF), async (req, res) => {
  try {
    const visitors = await Visitor.find(); // Fetch all visitors from the database
    res.status(200).json(visitors);
  } catch (error) {
    console.error("Error retrieving visitors:", error.message);
    res.status(500).json({ message: "Failed to retrieve visitors", error: error.message });
  }
});

// The signed-in visitor's own profile. Must be declared before "/:id",
// otherwise Express would treat "me" as an ID.
router.get("/me", requireRole(ROLES.VISITOR), async (req, res) => {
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
});

// Route to get a specific visitor by ID (staff only)
router.get("/:id", requireRole(...STAFF), async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ message: "Invalid visitor ID format" });
  }

  try {
    const visitor = await Visitor.findById(id); // Find visitor by ID
    if (!visitor) {
      return res.status(404).json({ message: "Visitor not found" });
    }
    res.status(200).json(visitor);
  } catch (error) {
    console.error("Error retrieving visitor:", error.message);
    res.status(500).json({ message: "Failed to retrieve visitor", error: error.message });
  }
});

module.exports = router;
