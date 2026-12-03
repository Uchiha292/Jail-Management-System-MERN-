const mongoose = require("mongoose");
const VisitationRequest = require("../models/VisitationRequest");
const Visitor = require("../models/Visitor");
const Prisoner = require("../models/Prisoner");
const { ROLES } = require("../middleware/authMiddleware");

const { VISIT_STATUSES } = VisitationRequest;

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

// ---------------------------------------------------------------------------
// Visitor side (mounted at /api/visitation-request)
// ---------------------------------------------------------------------------

// A signed-in visitor requests a visit for themselves. The visitor comes from
// the login token, not the request body, so nobody can book on someone else's behalf.
const createRequest = async (req, res) => {
  const { prisonerId, visitDate } = req.body;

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

    const prisoner = await Prisoner.findById(prisonerId);
    if (!prisoner) {
      return res.status(404).json({ message: "Prisoner not found with the provided ID." });
    }

    const newRequest = new VisitationRequest({
      visitorId: visitor._id,
      prisonerId,
      visitDate,
      status: "Pending",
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
};

// Visitation history by visitor email.
// Visitors may only see their own history; staff may look up anyone's.
const getHistoryByVisitorEmail = async (req, res) => {
  const { visitorEmail } = req.params;

  if (!visitorEmail) {
    return res.status(400).json({ message: "Visitor email is required." });
  }

  if (req.user.role === ROLES.VISITOR && req.user.email !== visitorEmail) {
    return res.status(403).json({ message: "You can only view your own visitation history." });
  }

  try {
    const visitor = await Visitor.findOne({ email: visitorEmail });
    if (!visitor) {
      return res.status(404).json({ message: "Visitor not found." });
    }

    const visitationHistory = await VisitationRequest.find({ visitorId: visitor._id })
      .populate("prisonerId", "name crime")
      .sort({ visitDate: -1 });

    res.status(200).json(visitationHistory);
  } catch (error) {
    res.status(500).json({ message: "An error occurred.", error: error.message });
  }
};

// ---------------------------------------------------------------------------
// Staff CRUD by ID (mounted at /api/visitation-request/requests)
// ---------------------------------------------------------------------------

const getAllRequests = async (req, res) => {
  try {
    const requests = await VisitationRequest.find();
    res.status(200).json(requests);
  } catch (error) {
    res.status(500).json({ message: "An error occurred.", error: error.message });
  }
};

const getRequestById = async (req, res) => {
  const { id } = req.params;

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
    res.status(500).json({ message: "An error occurred.", error: error.message });
  }
};

const updateRequestStatus = async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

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
      { new: true, runValidators: true }
    );

    if (!updatedRequest) {
      return res.status(404).json({ message: "Visitation request not found." });
    }

    res.status(200).json({
      message: "Visitation request updated successfully!",
      request: updatedRequest,
    });
  } catch (error) {
    res.status(500).json({ message: "An error occurred.", error: error.message });
  }
};

const deleteRequest = async (req, res) => {
  const { id } = req.params;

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
    res.status(500).json({ message: "An error occurred.", error: error.message });
  }
};

// ---------------------------------------------------------------------------
// Staff review queue (mounted at /api/visitation-requests), used by the
// jailer's VisitationHandle page
// ---------------------------------------------------------------------------

const getAllRequestsWithDetails = async (req, res) => {
  try {
    const requests = await VisitationRequest.find()
      .populate("visitorId", "name email contact")
      .populate("prisonerId", "name age crime sentenceDuration cellNumber");
    res.status(200).json(requests);
  } catch (error) {
    res.status(500).json({ message: "Error retrieving All Visitation Request", error });
  }
};

// Set a request's status from the body's VisitationRequestID. The response
// keeps the "GivenCell" key the frontend already reads.
const setStatusFromBody = (status, successMessage, errorMessage) => async (req, res) => {
  try {
    const { VisitationRequestID } = req.body;

    const request = await VisitationRequest.findById(VisitationRequestID);
    if (!request) {
      return res.status(404).json({ message: "Visitation Request not found" });
    }

    request.status = status;
    await request.save();

    res.status(200).json({ message: successMessage, GivenCell: request });
  } catch (error) {
    res.status(500).json({ message: errorMessage, error });
  }
};

const approveRequest = setStatusFromBody(
  "Approved",
  "Visitation request approved",
  "Error approving visitation request"
);

const denyRequest = setStatusFromBody(
  "Denied",
  "Visitation request denied",
  "Error denying visitation request"
);

module.exports = {
  createRequest,
  getHistoryByVisitorEmail,
  getAllRequests,
  getRequestById,
  updateRequestStatus,
  deleteRequest,
  getAllRequestsWithDetails,
  approveRequest,
  denyRequest,
};
