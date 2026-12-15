// Starts one in-memory MongoDB for the whole e2e run. Each test file gets its
// own database on it (see setup.js), so files can run in parallel.
// The first run downloads a MongoDB binary (about 100 MB) and caches it.
const { MongoMemoryServer } = require("mongodb-memory-server");

module.exports = async () => {
  const mongo = await MongoMemoryServer.create();
  globalThis.__MONGO__ = mongo;
  process.env.MONGO_TEST_URI = mongo.getUri();
};
