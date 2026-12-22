// When scripts/seed.js may run. The seed creates accounts that sign in with
// a published password, and --reset deletes every record first: pointed at
// the production database by mistake, it would wipe it and leave a warden
// account anyone can log in to. So it runs only:
// - when NODE_ENV is not "production";
// - against a database on this machine (localhost), or one named in
//   SEED_ALLOW_DB (comma-separated database names), e.g. a shared dev
//   database on Atlas;
// - with --reset, only if --yes-wipe names that same database, so nobody
//   deletes a database without typing which one.

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

// The hosts and database name in a MongoDB connection string, without the
// user name and password. "test" is the driver's default database.
const describeUri = (uri) => {
  const match = /^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?]+)(?:\/([^?]*))?/.exec(uri ?? "");
  if (!match) return null;
  const hosts = match[1].split(",").map((host) => host.replace(/:\d+$/, "").toLowerCase());
  const dbName = decodeURIComponent(match[2] || "") || "test";
  return { hosts, dbName };
};

// Why the seed must not run, or null if it may. `argv` is process.argv.
const seedProblem = ({ uri, nodeEnv, allowedDbs = "", argv = [] }) => {
  if (nodeEnv === "production") {
    return "Refusing to seed: NODE_ENV is production. The seed creates accounts with a published password.";
  }
  const target = describeUri(uri);
  if (!target) return "MONGO_URI is not a MongoDB connection string.";

  const allowed = allowedDbs.split(",").map((name) => name.trim()).filter(Boolean);
  const local = target.hosts.every((host) => LOCAL_HOSTS.has(host));
  if (!local && !allowed.includes(target.dbName)) {
    return (
      `Refusing to seed database "${target.dbName}" on ${target.hosts.join(", ")}: it is not on this machine.\n` +
      `If it is a development database, add it to backend/.env: SEED_ALLOW_DB=${target.dbName}`
    );
  }

  if (argv.includes("--reset")) {
    const at = argv.indexOf("--yes-wipe");
    const confirmed = at !== -1 ? argv[at + 1] : undefined;
    if (confirmed !== target.dbName) {
      return (
        `--reset deletes every record in database "${target.dbName}". To go ahead, name it:\n` +
        `  npm run seed -- --reset --yes-wipe ${target.dbName}`
      );
    }
  }
  return null;
};

module.exports = { seedProblem, describeUri };
