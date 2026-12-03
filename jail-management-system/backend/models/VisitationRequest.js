const mongoose = require('mongoose');

const VISIT_STATUSES = ['Pending', 'Approved', 'Denied'];

const VisitationRequestSchema = new mongoose.Schema({
  visitorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Visitor', required: true },
  prisonerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Prisoner', required: true },
  visitDate: { type: Date, required: true },
  status: { type: String, enum: VISIT_STATUSES, default: 'Pending' },
  requestDate: { type: Date, default: Date.now },
});

const VisitationRequest = mongoose.model('VisitationRequest', VisitationRequestSchema);
module.exports = VisitationRequest;
module.exports.VISIT_STATUSES = VISIT_STATUSES;
