const Transfer = require("../models/Transfer");
const mongoose = require("mongoose");
const Prisoner = require("../models/Prisoner");
const VisitationRequest = require("../models/VisitationRequest");
const { inTransaction } = require("../services/transaction");
const { logAction } = require("../services/auditLog");
const { findPage, pagingOr400 } = require("../services/pagination");
const { serverError, inputProblem, isInputError } = require("../services/serverError");

const { TransferTransitionError } = Transfer;

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);
const { readDay, readText, TEXT_LIMITS } = require("../services/validation");

// Request a prisoner's transfer. It waits as Pending until a warden decides it.
const createTransfer = async (req, res) => {
  const { prisonerId, fromFacility, toFacility, transferDate} = req.body;

  if (!isValidObjectId(prisonerId)) {
    return res.status(400).json({ message: "Invalid prisoner ID format." });
  }
  if (fromFacility == null || toFacility == null || fromFacility === "" || toFacility === "") {
    return res.status(400).json({ message: "Enter both the current and the destination facility." });
  }
  const fromText = readText(fromFacility, { label: "The current facility", max: TEXT_LIMITS.facility });
  const toText = readText(toFacility, { label: "The destination facility", max: TEXT_LIMITS.facility });
  const textProblem = fromText.problem || toText.problem;
  if (textProblem) return res.status(400).json({ message: textProblem });
  const from = fromText.value;
  const to = toText.value;
  if (from.toLowerCase() === to.toLowerCase()) {
    return res.status(400).json({ message: "The destination must be a different facility." });
  }
  // A calendar day, kept as midnight UTC like visit days
  const day = readDay(transferDate);
  if (!day) {
    return res.status(400).json({ message: "Enter a valid transfer date, as YYYY-MM-DD." });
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
      transferDate: day,
    });

    await transfer.save();
    await transfer.populate("prisoner", "name age crime"); // shown in the pending list
    res.status(201).json({ message: "Transfer request created", transfer });
  } catch (error) {
    if (error.code === 11000) {
      // Another request for this prisoner got in between the check and the save
      return res.status(409).json({ message: "This prisoner already has a pending transfer." });
    }
    if (isInputError(error)) {
      return res.status(400).json({ message: inputProblem(error) });
    }
    serverError(res, error, "Error creating transfer");
  }
};

// One page of transfers matching `filter`, latest transfer date first, each
// with its prisoner's name, age and crime: { data, pagination }.
const transferPage = (filter, paging) =>
  findPage(Transfer, filter, paging, (query) =>
    query.populate("prisoner", "name age crime").sort({ transferDate: -1, _id: -1 })
  );

// Reads ?status, or answers 400 and returns false.
const readStatus = (req, res) => {
  const { status } = req.query;
  if (status === undefined) return {};
  if (!Transfer.TRANSFER_STATUSES.includes(status)) {
    res.status(400).json({ message: `status must be one of: ${Transfer.TRANSFER_STATUSES.join(", ")}.` });
    return false;
  }
  return { status };
};

// GET /api/transfer/history/:prisonerId?status&page&limit: the transfers of
// one prisoner, or with no prisoner every transfer.
const getTransferHistory = async (req, res) => {
  const { prisonerId } = req.params;

  if (prisonerId && !isValidObjectId(prisonerId)) {
    return res.status(400).json({ message: "Invalid prisoner ID format." });
  }
  const paging = pagingOr400(req, res);
  if (!paging) return;
  const status = readStatus(req, res);
  if (!status) return;

  try {
    const filter = prisonerId ? { ...status, prisoner: prisonerId } : status;
    res.status(200).json(await transferPage(filter, paging));
  } catch (error) {
    serverError(res, error, "Error fetching transfer history");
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
    serverError(res, error, errorMessage);
  }
};

const approveTransfer = decideTransfer("Approved", "Transfer approved", "Error approving transfer");
const rejectTransfer = decideTransfer("Rejected", "Transfer rejected", "Error rejecting transfer");

// GET /api/transfer/facilities: every facility name used in a transfer, from
// or to, in alphabetical order, so staff can reuse the same spelling. At most 500.
const getFacilities = async (req, res) => {
  try {
    const [from, to] = await Promise.all([Transfer.distinct("fromFacility"), Transfer.distinct("toFacility")]);
    const names = [...new Set([...from, ...to])].filter((name) => typeof name === "string" && name.trim());
    res.status(200).json({ data: names.sort((x, y) => x.localeCompare(y)).slice(0, 500) });
  } catch (error) {
    serverError(res, error, "Error fetching facility names");
  }
};

// GET /api/transfer/unapproved-transfers?page&limit: transfers waiting for a
// warden's decision.
const getUnapprovedTransfers = async (req, res) => {
  const paging = pagingOr400(req, res);
  if (!paging) return;
  try {
    res.status(200).json(await transferPage({ status: "Pending" }, paging));
  } catch (error) {
    serverError(res, error, "Error fetching unapproved transfers");
  }
};

module.exports = {
  createTransfer,
  getTransferHistory,
  approveTransfer,
  rejectTransfer,
  getUnapprovedTransfers,
  getFacilities,
};
