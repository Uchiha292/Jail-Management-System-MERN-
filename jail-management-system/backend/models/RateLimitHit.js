// Rate limit counts (middleware/rateLimits.js), kept in MongoDB so that every
// server behind a load balancer counts the same requests, and a restart does
// not wipe them. One document per limit and key ("login-email|a@b.com"):
// the requests counted so far and when the count starts again. MongoDB's
// TTL monitor deletes documents once that time has passed.
const mongoose = require("mongoose");

const rateLimitHitSchema = new mongoose.Schema(
  {
    _id: { type: String }, // "<limit name>|<key>"
    hits: { type: Number, required: true },
    resetAt: { type: Date, required: true },
  },
  { versionKey: false }
);

rateLimitHitSchema.index({ resetAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("RateLimitHit", rateLimitHitSchema);
