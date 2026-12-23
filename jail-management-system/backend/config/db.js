const dns = require("dns");
const mongoose = require("mongoose");

// A mongodb+srv:// address starts with a DNS SRV lookup. Some local resolvers
// (systemd-resolved on a slow network, some routers) refuse or drop those now
// and then, so a refused lookup is retried through public DNS servers.
const SRV_FAILURES = new Set(["EREFUSED", "ESERVFAIL", "ETIMEOUT", "ECONNREFUSED"]);
const FALLBACK_DNS = ["1.1.1.1", "8.8.8.8"];
const ATTEMPTS = 5;
const RETRY_DELAY_MS = 2000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Connects mongoose, retrying a few times before giving up.
const connectMongo = async (uri = process.env.MONGO_URI) => {
  let switchedDns = false;
  for (let attempt = 1; ; attempt++) {
    try {
      return await mongoose.connect(uri);
    } catch (error) {
      if (!switchedDns && error.syscall === "querySrv" && SRV_FAILURES.has(error.code)) {
        switchedDns = true;
        console.warn(`DNS lookup for MongoDB failed (${error.code}); retrying through ${FALLBACK_DNS.join(", ")}.`);
        dns.setServers(FALLBACK_DNS);
        attempt--; // switching DNS does not use up an attempt
        continue;
      }
      if (attempt >= ATTEMPTS) throw error;
      console.warn(`MongoDB connection failed (${error.message}); retrying in ${RETRY_DELAY_MS / 1000}s (${attempt}/${ATTEMPTS}).`);
      await sleep(RETRY_DELAY_MS);
    }
  }
};

const connectDB = async () => {
  try {
    await connectMongo();
    console.log("MongoDB connected successfully!");
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1); // Exit process with failure
  }
};

module.exports = connectDB;
module.exports.connectMongo = connectMongo;
