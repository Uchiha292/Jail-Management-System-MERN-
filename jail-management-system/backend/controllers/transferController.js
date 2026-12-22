const Transfer = require("../models/Transfer");
const mongoose = require("mongoose");
const Prisoner = require("../models/Prisoner");
const VisitationRequest = require("../models/VisitationRequest");
const { inTransaction } = require("../services/transaction");
const { logAction } = require("../services/auditLog");

const { TransferTransitionError } = Transfer;

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

// Request a prisoner's transfer. It waits as Pending until a warden decides it.
const createTransfer = async (req, res) => {
  const { prisonerId, fromFacility, toFacility, transferDate} = req.body;

  if (!isValidObjectId(prisonerId)) {
    return res.status(400).json({ message: "Invalid prisoner ID format." });
  }
  const from = typeof fromFacility === "string" ? fromFacility.trim() : "";
  const to = typeof toFacility === "string" ? toFacility.trim() : "";
  if (!from || !to) {
    return res.status(400).json({ message: "Enter both the current and the destination facility." });
  }
  if (from.toLowerCase() === to.toLowerCase()) {
    return res.status(400).json({ message: "The destination must be a different facility." });
  }
  if (!transferDate || Number.isNaN(Date.parse(transferDate))) {
    return res.status(400).json({ message: "Enter a valid transfer date." });
  }

  try {
    const prisoner = await Prisoner.findById(prisonerId);
    if (!prisoner) {
      return res.status(404).json({ message: "Prisoner not found" });
    }

    // One open request per prisoner: decide the pending one before asking again.
    const pending = await Transfer.exists({ prisoner: prisoner._id, status: "Pending" });
    if (pending) {
      return res.status(409).json({ message: "This prisoner already has a pending transfer." });
    }

    const transfer = new Transfer({
      prisoner: prisoner._id,
      fromFacility: from,
      toFacility: to,
      transferDate,
    });

    await transfer.save();
    await transfer.populate("prisoner", "name age crime"); // shown in the pending list
    res.status(201).json({ message: "Transfer request created", transfer });
  } catch (error) {
    if (error.code === 11000) {
      // Another request for this prisoner got in between the check and the save
      return res.status(409).json({ message: "This prisoner already has a pending transfer." });
    }
    if (error.name === "ValidationError") {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({ message: "Error creating transfer", error });
  }
};

// View transfer history of a prisoner
const getTransferHistory = async (req, res) => {
  const { prisonerId } = req.params;

  if (prisonerId && !isValidObjectId(prisonerId)) {
    return res.status(400).json({ message: "Invalid prisoner ID format." });
  }

  try {
    let transfers;
    if (prisonerId) {
      transfers = await Transfer.find({ prisoner: prisonerId })
        .populate("prisoner", "name age crime")
        .sort({ transferDate: -1 });
    } else {
      transfers = await Transfer.find()
        .populate("prisoner", "name age crime")
        .sort({ transferDate: -1 });
    }

    res.status(200).json({ transfers });
  } catch (error) {
    res.status(500).json({ message: "Error fetching transfer history", error });
  }
};

// Get Transfer History of every prisoner
const getTransfers = async (req, res) => {
  try {
    const transfers = await Transfer.find()
      .populate("prisoner", "name age crime")
      .sort({ transferDate: -1 });

    res.status(200).json({ transfers });
  } catch (error) {
    res.status(500).json({ message: "Error fetching transfer history", error });
  }
};

// A warden approves or rejects a pending transfer. On a 409 the body carries
// the transfer as it now stands.
const decideTransfer = (status, successMessage, errorMessage) => async (req, res) => {
  const { transferId } = req.params;

  if (!isValidObjectId(transferId)) {
    return res.status(400).json({ message: "Invalid transfer ID format." });
  }

  try {
    // The prisoner is gone from the transfer day on: visits from that day are
    // denied if still pending and cancelled if already approved (approving
    // them later is refused too, see the visit controller). One transaction,
    // so the visits never disagree with the transfer: a visit approved at the
    // same moment either is seen here and cancelled, or conflicts and the
    // transaction is retried.
    let transfer;
    let visitsDenied = 0;
    let visitsCancelled = 0;
    await inTransaction(async () => {
      transfer = await Transfer.decide(transferId, status);
      visitsDenied = 0;
      visitsCancelled = 0;
      if (status === "Approved") {
        const fromTransferDay = { prisonerId: transfer.prisoner, visitDate: { $gte: VisitationRequest.startOfDay(transfer.transferDate) } };
        const denied = await VisitationRequest.updateMany({ ...fromTransferDay, status: "Pending" }, { status: "Denied" });
        const cancelled = await VisitationRequest.updateMany({ ...fromTransferDay, status: "Approved" }, { status: "Cancelled" });
        visitsDenied = denied.modifiedCount;
        visitsCancelled = cancelled.modifiedCount;
      }

      const prisoner = await Prisoner.findById(transfer.prisoner).select("name");
      await logAction(req, {
        action: status === "Approved" ? "approve" : "reject",
        entity: "Transfer",
        record: transfer,
        label: `${prisoner?.name ?? "Deleted prisoner"}: ${transfer.fromFacility} to ${transfer.toFacility}`,
        details: status === "Approved" ? { visitsDenied, visitsCancelled } : undefined,
      });
    });
    res.status(200).json({ message: successMessage, transfer, visitsDenied, visitsCancelled });
  } catch (error) {
    if (error instanceof TransferTransitionError) {
      return res.status(error.status).json({ message: error.message, transfer: error.transfer });
    }
    res.status(500).json({ message: errorMessage, error });
  }
};

const approveTransfer = decideTransfer("Approved", "Transfer approved", "Error approving transfer");
const rejectTransfer = decideTransfer("Rejected", "Transfer rejected", "Error rejecting transfer");

// Transfers waiting for a warden's decision
const getUnapprovedTransfers = async (req, res) => {
  try {
    const transfers = await Transfer.find({ status: "Pending" })
      .populate("prisoner", "name age crime")
      .sort({ transferDate: -1 });

    res.status(200).json({ transfers });
  } catch (error) {
    res.status(500).json({ message: "Error fetching unapproved transfers", error });
  }
};

module.exports = {
  createTransfer,
  getTransferHistory,
  getTransfers,
  approveTransfer,
  rejectTransfer,
  getUnapprovedTransfers
};
