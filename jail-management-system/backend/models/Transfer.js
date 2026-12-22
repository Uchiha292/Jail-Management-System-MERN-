const mongoose = require("mongoose");
const { TEXT_LIMITS } = require("../services/validation");

const TRANSFER_STATUSES = ["Pending", "Approved", "Rejected"];

// Which status a transfer may move to from each status. A transfer is
// requested as Pending and a warden decides it once; Approved and Rejected are final.
const NEXT_STATUSES = {
  Pending: ["Approved", "Rejected"],
  Approved: [],
  Rejected: [],
};

const transferSchema = new mongoose.Schema({
  prisoner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Prisoner",
    required: true,
  },
  fromFacility: {
    type: String,
    maxlength: TEXT_LIMITS.facility,
    required: true,
  },
  toFacility: {
    type: String,
    maxlength: TEXT_LIMITS.facility,
    required: true,
  },
  transferDate: {
    type: Date,
    required: true,
  },
  status: {
    type: String,
    enum: TRANSFER_STATUSES,
    default: "Pending",
  },
  // When a warden approved or rejected it; empty while Pending.
  decisionDate: {
    type: Date,
  },
});

// At most one Pending transfer per prisoner, enforced by the database so two
// requests at once cannot both get in.
transferSchema.index({ prisoner: 1 }, { unique: true, partialFilterExpression: { status: "Pending" } });

// The date from which `prisonerId` is no longer here to visit: the earliest
// transfer date among their approved transfers, or null if there is none.
transferSchema.statics.leavesOn = async function (prisonerId) {
  const first = await this.findOne({ prisoner: prisonerId, status: "Approved" }).sort({ transferDate: 1 });
  return first ? first.transferDate : null;
};

class TransferTransitionError extends Error {
  constructor(status, message, transfer) {
    super(message);
    this.status = status;
    this.transfer = transfer; // the transfer as it now stands, when there is one
  }
}

// Moves transfer `id` to `status` if NEXT_STATUSES allows it from the status
// it has *now*, recording the decision date. The check and the write are one
// database operation, so a transfer cannot be decided twice.
// Throws TransferTransitionError: 404 no such transfer, 409 already decided.
transferSchema.statics.decide = async function (id, status) {
  const from = Object.keys(NEXT_STATUSES).filter((s) => NEXT_STATUSES[s].includes(status));

  const updated = await this.findOneAndUpdate(
    { _id: id, status: { $in: from } },
    { status, decisionDate: new Date() },
    { new: true, runValidators: true }
  );
  if (updated) return updated;

  const current = await this.findById(id);
  if (!current) {
    throw new TransferTransitionError(404, "Transfer not found");
  }
  throw new TransferTransitionError(409, `This transfer is already ${current.status}.`, current);
};

module.exports = mongoose.model("Transfer", transferSchema);
module.exports.TRANSFER_STATUSES = TRANSFER_STATUSES;
module.exports.NEXT_STATUSES = NEXT_STATUSES;
module.exports.TransferTransitionError = TransferTransitionError;
