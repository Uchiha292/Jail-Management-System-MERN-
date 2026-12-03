const mongoose = require("mongoose");
const VisitationRequest = require("../models/VisitationRequest"); // Adjust the import as necessary
const { VISIT_STATUSES } = VisitationRequest;
const Visitor = require("../models/Visitor"); // Assuming you have a Visitor model
const Prisoner = require("../models/Prisoner"); // Assuming you have a Prisoner model
const express = require('express');
const { requireRole, STAFF, ROLES } = require("../middleware/authMiddleware");

const router = express.Router();  // This initializes the router

// Function to validate ObjectId
const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

// A signed-in visitor requests a visit for themselves. The visitor comes from
// the login token, not the request body, so nobody can book on someone else's behalf.
router.post("/request", requireRole(ROLES.VISITOR), async (req, res) => {
  const { prisonerId, visitDate } = req.body;

  // Ensure all required fields are provided
  if (!prisonerId || !visitDate) {
    return res.status(400).json({ message: "Missing required fields." });
  }

  if (!isValidObjectId(prisonerId)) {
    return res.status(400).json({ message: "Invalid prisoner ID format." });
  }

  try {
    const visitor = await Visitor.findById(req.user.id);
    if (!visitor) {
      return res.status(404).json({ message: "Visitor account not found." });
    }

    // Check if the prisoner exists
    const prisoner = await Prisoner.findById(prisonerId);
    if (!prisoner) {
      return res.status(404).json({ message: "Prisoner not found with the provided ID." });
    }

    // Create the visitation request
    const newRequest = new VisitationRequest({
      visitorId: visitor._id,  // Use the visitor's ObjectId, not email
      prisonerId,
      visitDate,
      status: "Pending",  // Default status
    });

    await newRequest.save();

    res.status(201).json({
      message: "Visitation request submitted successfully!",
      request: newRequest,
    });
  } catch (error) {
    console.error("Error while creating visitation request:", error);
    res.status(500).json({
      message: "An error occurred while submitting the visitation request.",
      error: error.message,
    });
  }
});


// GET request to fetch all visitation requests
// Managing requests is a staff job
router.get("/requests", requireRole(...STAFF), async (req, res) => {
  try {
    const requests = await VisitationRequest.find();
    res.status(200).json(requests);
  } catch (error) {
    res
      .status(500)
      .json({ message: "An error occurred.", error: error.message });
  }
});

// GET request to fetch a visitation request by ID
router.get("/requests/:id", requireRole(...STAFF), async (req, res) => {
  const { id } = req.params;

  // Validate the ID format
  if (!isValidObjectId(id)) {
    return res.status(400).json({ message: "Invalid request ID format." });
  }

  try {
    const visitationRequest = await VisitationRequest.findById(id);

    if (!visitationRequest) {
      return res.status(404).json({ message: "Visitation request not found." });
    }

    res.status(200).json(visitationRequest);
  } catch (error) {
    res
      .status(500)
      .json({ message: "An error occurred.", error: error.message });
  }
});

// PUT request to update the status of a visitation request
router.put("/requests/:id", requireRole(...STAFF), async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  // Validate the ID format
  if (!isValidObjectId(id)) {
    return res.status(400).json({ message: "Invalid request ID format." });
  }

  if (!VISIT_STATUSES.includes(status)) {
    return res.status(400).json({ message: `status must be one of: ${VISIT_STATUSES.join(", ")}.` });
  }

  try {
    const updatedRequest = await VisitationRequest.findByIdAndUpdate(
      id,
      { status },
      { new: true, runValidators: true } // Return the updated document
    );

    if (!updatedRequest) {
      return res.status(404).json({ message: "Visitation request not found." });
    }

    res.status(200).json({
      message: "Visitation request updated successfully!",
      request: updatedRequest,
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "An error occurred.", error: error.message });
  }
});

// DELETE request to remove a visitation request by ID
router.delete("/requests/:id", requireRole(...STAFF), async (req, res) => {
  const { id } = req.params;

  // Validate the ID format
  if (!isValidObjectId(id)) {
    return res.status(400).json({ message: "Invalid request ID format." });
  }

  try {
    const deletedRequest = await VisitationRequest.findByIdAndDelete(id);

    if (!deletedRequest) {
      return res.status(404).json({ message: "Visitation request not found." });
    }

    res.status(200).json({
      message: "Visitation request deleted successfully!",
      request: deletedRequest,
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "An error occurred.", error: error.message });
  }
});

// GET request to fetch visitation history by visitor email.
// Visitors may only see their own history; staff may look up anyone's.
router.get("/history/:visitorEmail", requireRole(ROLES.VISITOR, ...STAFF), async (req, res) => {
  const { visitorEmail } = req.params;

  // Validate the visitor email format (you can add custom validation logic if needed)
  if (!visitorEmail) {
    return res.status(400).json({ message: "Visitor email is required." });
  }

  if (req.user.role === ROLES.VISITOR && req.user.email !== visitorEmail) {
    return res.status(403).json({ message: "You can only view your own visitation history." });
  }

  try {
    // Search for the visitor by their email
    const visitor = await Visitor.findOne({ email: visitorEmail }); // Assuming the collection is named 'Visitor'

    // Check if the visitor exists
    if (!visitor) {
      return res.status(404).json({ message: "Visitor not found." });
    }

    // Fetch visitation history for the found visitor
    const visitationHistory = await VisitationRequest.find({ visitorId: visitor._id })
      .populate("prisonerId", "name crime") // Populate prisoner details
      .sort({ visitDate: -1 }); // Sort by visit date in descending order

    res.status(200).json(visitationHistory);
  } catch (error) {
    res.status(500).json({ message: "An error occurred.", error: error.message });
  }
});

module.exports = router;
