// A store for express-rate-limit that keeps its counts in MongoDB (the
// RateLimitHit collection), so every server instance shares them and a
// restart does not reset them. Each limit gets a store of its own, with a
// name that keeps its keys apart from the other limits'.
//
// Every change is one atomic database operation: two servers counting the
// same key at the same moment both count.
const RateLimitHit = require("../models/RateLimitHit");

class MongoRateLimitStore {
  constructor(name) {
    this.name = name;
    this.prefix = `${name}|`;
    this.localKeys = false; // shared: other servers count the same keys
    // Takes-back (decrement) still on their way to the database, by key
    this.pending = new Map();
  }

  init(options) {
    this.windowMs = options.windowMs;
  }

  id(key) {
    return `${this.prefix}${key}`;
  }

  // Waits for this server's takes-back on `key` to reach the database. A
  // request that should not count is taken back once its response has gone
  // out, so the client may already be sending its next request: counting
  // that one before the take-back lands would count one too many.
  async settled(key) {
    await this.pending.get(this.id(key));
  }

  async get(key) {
    await this.settled(key);
    const doc = await RateLimitHit.collection.findOne({ _id: this.id(key) });
    if (!doc || doc.resetAt <= new Date()) return undefined;
    return { totalHits: doc.hits, resetTime: doc.resetAt };
  }

  // Counts one request: starts a new window when there is none, or when the
  // last one has ended (the TTL monitor deletes old documents only about once
  // a minute, so an ended window can still be there).
  async increment(key, retried = false) {
    await this.settled(key);
    const live = { $gt: ["$resetAt", "$$NOW"] };
    try {
      const doc = await RateLimitHit.collection.findOneAndUpdate(
        { _id: this.id(key) },
        [
          {
            $set: {
              hits: { $cond: [live, { $add: ["$hits", 1] }, 1] },
              resetAt: { $cond: [live, "$resetAt", { $add: ["$$NOW", this.windowMs] }] },
            },
          },
        ],
        { upsert: true, returnDocument: "after" }
      );
      return { totalHits: doc.hits, resetTime: doc.resetAt };
    } catch (error) {
      // Two first requests for a key at once: both tried to create it, and
      // the database kept one. Counting again adds to that one.
      if (error.code === 11000 && !retried) return this.increment(key, true);
      throw error;
    }
  }

  // Takes back a request counted by increment (a limit that skips successful
  // or failed requests calls this once it knows the outcome).
  async decrement(key) {
    const id = this.id(key);
    const before = this.pending.get(id);
    const done = (async () => {
      await before; // one after another, so none is lost
      await RateLimitHit.collection.updateOne(
        { _id: id, resetAt: { $gt: new Date() }, hits: { $gt: 0 } },
        { $inc: { hits: -1 } }
      );
    })();
    const tracked = done.catch(() => {}); // waiters go on even if it failed
    this.pending.set(id, tracked);
    try {
      await done;
    } finally {
      if (this.pending.get(id) === tracked) this.pending.delete(id);
    }
  }

  async resetKey(key) {
    await RateLimitHit.collection.deleteOne({ _id: this.id(key) });
  }
}

module.exports = { MongoRateLimitStore };
