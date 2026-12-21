// Starts one in-memory MongoDB for the whole e2e run, as a one-member replica
// set: the app uses transactions (services/transaction.js), which a plain
// mongod refuses. Each test file gets its
// own database on it (see setup.js), so files can run in parallel.
// The first run downloads a MongoDB binary (about 100 MB) and caches it.
const { MongoMemoryReplSet } = require("mongodb-memory-server");

module.exports = async () => {
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  globalThis.__MONGO__ = mongo;
  process.env.MONGO_TEST_URI = mongo.getUri();
};
