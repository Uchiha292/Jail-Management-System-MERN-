// When the seed script may run (scripts/seedGuard.js): never in production,
// only against this machine or a database named in SEED_ALLOW_DB, and
// --reset only with --yes-wipe naming the database.
const { seedProblem, describeUri } = require("../../scripts/seedGuard");

const LOCAL = "mongodb://127.0.0.1:27017/jms-dev";
const ATLAS = "mongodb+srv://user:s3cret-pass@cluster0.abcde.mongodb.net/jms?retryWrites=true";

describe("describeUri", () => {
  test("reads the hosts and database, without the password", () => {
    expect(describeUri(ATLAS)).toEqual({ hosts: ["cluster0.abcde.mongodb.net"], dbName: "jms" });
    expect(describeUri("mongodb://a:1,b:2/x")).toEqual({ hosts: ["a", "b"], dbName: "x" });
    expect(describeUri("mongodb://localhost")).toEqual({ hosts: ["localhost"], dbName: "test" });
    expect(describeUri("not a uri")).toBeNull();
  });
});

describe("seedProblem", () => {
  test("lets a local database be seeded", () => {
    expect(seedProblem({ uri: LOCAL })).toBeNull();
    expect(seedProblem({ uri: "mongodb://localhost/jms" })).toBeNull();
    expect(seedProblem({ uri: "mongodb://[::1]:27017/jms" })).toBeNull();
  });

  test("never runs in production, even against a local database", () => {
    expect(seedProblem({ uri: LOCAL, nodeEnv: "production" })).toMatch(/NODE_ENV is production/);
    expect(seedProblem({ uri: ATLAS, nodeEnv: "production", allowedDbs: "jms" })).toMatch(/NODE_ENV is production/);
  });

  test("refuses a remote database unless SEED_ALLOW_DB names it", () => {
    const problem = seedProblem({ uri: ATLAS });
    expect(problem).toMatch(/not on this machine/);
    expect(problem).toMatch(/SEED_ALLOW_DB=jms/);
    expect(problem).not.toContain("s3cret-pass");
    expect(seedProblem({ uri: ATLAS, allowedDbs: "other, jms" })).toBeNull();
    expect(seedProblem({ uri: ATLAS, allowedDbs: "jms-dev" })).toMatch(/not on this machine/);
  });

  test("a mix of local and remote hosts is remote", () => {
    expect(seedProblem({ uri: "mongodb://localhost,db.example.com/jms" })).toMatch(/not on this machine/);
  });

  test("--reset needs --yes-wipe with the database's name", () => {
    const argv = (...args) => ["node", "seed.js", ...args];
    expect(seedProblem({ uri: LOCAL, argv: argv("--reset") })).toMatch(/--reset --yes-wipe jms-dev/);
    expect(seedProblem({ uri: LOCAL, argv: argv("--reset", "--yes-wipe") })).toMatch(/--yes-wipe jms-dev/);
    expect(seedProblem({ uri: LOCAL, argv: argv("--reset", "--yes-wipe", "jms") })).toMatch(/--yes-wipe jms-dev/);
    expect(seedProblem({ uri: LOCAL, argv: argv("--reset", "--yes-wipe", "jms-dev") })).toBeNull();
  });

  test("refuses a MONGO_URI that is not a connection string", () => {
    expect(seedProblem({ uri: "localhost:27017" })).toMatch(/not a MongoDB connection string/);
  });
});
