// Soft delete: a deleted record stays in its collection with `deletedAt` set,
// so a warden can restore it from the audit log (controllers/auditLogController.js).
//
// Every query on a model with this plugin leaves deleted records out on its
// own: find, findOne, findById, exists, countDocuments, distinct, the
// update queries, populate and aggregate. So the rest of the app reads and
// writes only live records, as if deleted ones were gone.
//
// To reach deleted records, name `deletedAt` in the filter yourself, e.g.
// Model.findOne({ _id: id, deletedAt: { $ne: null } }); for aggregate, in the
// pipeline's first $match. Deletes (deleteOne, deleteMany) are not filtered:
// they really remove documents, which only the tests and the seed script do.
//
// A $lookup into one of these collections is not filtered: add
// pipeline: [{ $match: { deletedAt: null } }] to it.

// Records saved before this existed have no deletedAt: `deletedAt: null`
// matches them too.
const LIVE = { deletedAt: null };

const QUERY_HOOKS = [
  "countDocuments",
  "distinct",
  "find",
  "findOne",
  "findOneAndUpdate",
  "findOneAndReplace",
  "replaceOne",
  "updateOne",
  "updateMany",
];

const namesDeletedAt = (filter) => filter != null && Object.prototype.hasOwnProperty.call(filter, "deletedAt");

const softDelete = (schema) => {
  schema.add({ deletedAt: { type: Date, default: null } });

  schema.pre(QUERY_HOOKS, function () {
    if (!namesDeletedAt(this.getFilter())) this.where(LIVE);
  });

  schema.pre("aggregate", function () {
    const first = this.pipeline()[0];
    if (!namesDeletedAt(first?.$match)) this.pipeline().unshift({ $match: LIVE });
  });
};

module.exports = { softDelete, LIVE };
