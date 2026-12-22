const mongoose = require('mongoose');
const { softDelete } = require('../services/softDelete');

const VISIT_STATUSES = ['Pending', 'Approved', 'Denied', 'Cancelled'];

// How far ahead a visit can be booked, in days, and how many requests a
// visitor may have waiting for a decision at once. Both keep one account from
// filling the staff review queue.
const MAX_DAYS_AHEAD = 90;
const MAX_OPEN_REQUESTS = 10;

// What staff can decide on a request.
const DECISIONS = ['Approved', 'Denied'];

// Which status a request may move to from each status. A request starts
// Pending and is decided once. An approved visit is Cancelled when the
// prisoner is transferred away before it (see the transfer controller);
// Denied and Cancelled are final.
const NEXT_STATUSES = {
  Pending: ['Approved', 'Denied'],
  Approved: ['Cancelled'],
  Denied: [],
  Cancelled: [],
};

const VisitationRequestSchema = new mongoose.Schema({
  visitorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Visitor', required: true },
  prisonerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Prisoner', required: true },
  visitDate: { type: Date, required: true },
  status: { type: String, enum: VISIT_STATUSES, default: 'Pending' },
  requestDate: { type: Date, default: Date.now },
});

// A visitor may have one Pending request per prisoner and day, enforced by
// the database so two requests sent at once cannot both get in. (An Approved
// one for the same day is checked by createRequest.) A deleted request does
// not count: deletedAt is part of the key, and is null on every live one.
VisitationRequestSchema.index(
  { visitorId: 1, prisonerId: 1, visitDate: 1, deletedAt: 1 },
  { unique: true, partialFilterExpression: { status: 'Pending' } }
);

// Deleted requests stay, hidden, until a warden restores them (services/softDelete.js)
VisitationRequestSchema.plugin(softDelete);

// Start of today (UTC). Visit dates come from a date picker as midnight UTC,
// so a visit dated today is not "in the past" until tomorrow.
const startOfToday = () => startOfDay(new Date());

// Midnight UTC of the day `date` falls on. Visit days are kept in UTC.
const startOfDay = (date) => {
  const day = new Date(date);
  day.setUTCHours(0, 0, 0, 0);
  return day;
};

class VisitTransitionError extends Error {
  constructor(status, message, request) {
    super(message);
    this.status = status;
    this.request = request; // the request as it now stands, when there is one
  }
}

// Moves request `id` to `status`, only if NEXT_STATUSES allows it from the
// status the request has *now*. The check and the write are one database
// operation, so two staff deciding the same request at once cannot both win.
// A visit whose date has passed can still be denied, but not approved.
// Throws VisitTransitionError: 404 no such request, 409 not allowed from its current status.
VisitationRequestSchema.statics.decide = async function (id, status) {
  const from = Object.keys(NEXT_STATUSES).filter((s) => NEXT_STATUSES[s].includes(status));
  const filter = { _id: id, status: { $in: from } };
  if (status === 'Approved') {
    filter.visitDate = { $gte: startOfToday() };
  }

  const updated = await this.findOneAndUpdate(filter, { status }, { new: true, runValidators: true });
  if (updated) return updated;

  const current = await this.findById(id);
  if (!current) {
    throw new VisitTransitionError(404, 'Visitation request not found.');
  }
  if (!NEXT_STATUSES[current.status]?.includes(status)) {
    throw new VisitTransitionError(409, `This request is already ${current.status}.`, current);
  }
  throw new VisitTransitionError(409, 'The visit date has passed, so this request can only be denied.', current);
};

const VisitationRequest = mongoose.model('VisitationRequest', VisitationRequestSchema);
module.exports = VisitationRequest;
module.exports.VISIT_STATUSES = VISIT_STATUSES;
module.exports.NEXT_STATUSES = NEXT_STATUSES;
module.exports.DECISIONS = DECISIONS;
module.exports.MAX_DAYS_AHEAD = MAX_DAYS_AHEAD;
module.exports.MAX_OPEN_REQUESTS = MAX_OPEN_REQUESTS;
module.exports.VisitTransitionError = VisitTransitionError;
module.exports.startOfToday = startOfToday;
module.exports.startOfDay = startOfDay;
