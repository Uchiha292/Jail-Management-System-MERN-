// The rate limits on login, password reset and sign-up (middleware/rateLimits.js).
// Every test sends all its requests from one address of its own, as one
// client would; the limits count per address.
jest.mock("../../services/mailer", () => ({ sendMail: jest.fn().mockResolvedValue(undefined) }));

const { sendMail } = require("../../services/mailer");
const { api, PASSWORD, createWarden, createVisitor } = require("./helpers");

const post = (path, body, from) => api().post(path).set("X-Forwarded-For", from).send(body);

// Sends `count` requests one after another and returns the statuses.
const repeat = async (count, send) => {
  const statuses = [];
  for (let i = 0; i < count; i++) statuses.push((await send(i)).status);
  return statuses;
};

describe("login", () => {
  test("blocks an email after 10 wrong passwords, even with the right one", async () => {
    const { account } = await createWarden();
    const from = "203.0.113.1";

    const wrong = await repeat(10, () => post("/api/auth/login", { email: account.email, password: "wrong password" }, from));
    expect(wrong).toEqual(Array(10).fill(401));

    const blocked = await post("/api/auth/login", { email: account.email, password: PASSWORD }, from);
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe("RATE_LIMITED");
    expect(blocked.body.message).toMatch(/^Too many wrong passwords for this email\. Try again in 15 minutes\.$/);
    expect(blocked.headers.ratelimit).toBeDefined();
  });

  test("counts the email whatever its letter case or spacing", async () => {
    const { account } = await createWarden();
    const from = "203.0.113.2";
    const spellings = [account.email, account.email.toUpperCase(), ` ${account.email} `];

    await repeat(10, (i) => post("/api/auth/login", { email: spellings[i % 3], password: "wrong password" }, from));

    expect((await post("/api/auth/login", { email: account.email, password: PASSWORD }, from)).status).toBe(429);
  });

  test("does not count successful logins, so a typo now and then never locks anyone out", async () => {
    const { account } = await createWarden();
    const from = "203.0.113.3";

    // 9 wrong and 3 right: 12 attempts, over the limit of 10 if successes counted
    for (let round = 0; round < 3; round++) {
      await repeat(3, () => post("/api/auth/login", { email: account.email, password: "typo" }, from));
      expect((await post("/api/auth/login", { email: account.email, password: PASSWORD }, from)).status).toBe(200);
    }
  });

  test("blocks one email from one address only", async () => {
    const [{ account: target }, { account: other }] = await Promise.all([createWarden(), createVisitor()]);
    await repeat(10, () => post("/api/auth/login", { email: target.email, password: "wrong" }, "203.0.113.4"));

    expect((await post("/api/auth/login", { email: other.email, password: PASSWORD }, "203.0.113.4")).status).toBe(200);
    expect((await post("/api/auth/login", { email: target.email, password: PASSWORD }, "198.51.100.4")).status).toBe(200);
  });

  // 51 logins one after another, each with a full bcrypt check (an unknown
  // email is checked against a dummy hash, so it takes as long as a wrong
  // password): over 4 s here, more on a slow CI runner. Jest's default of
  // 5 s is too tight.
  test("allows 50 attempts of any kind from one address, across the login endpoints", async () => {
    const from = "203.0.113.5";
    const paths = ["/api/auth/login", "/api/warden/login", "/api/jailer/login", "/api/visitors/login"];

    // A different unknown email each time, so the per-email limit never applies
    const statuses = await repeat(50, (i) => post(paths[i % 4], { email: `user${i}@test.com`, password: "x" }, from));
    expect(statuses).toEqual(Array(50).fill(401));

    const blocked = await post("/api/auth/login", { email: "user50@test.com", password: "x" }, from);
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).toMatch(/from your network/);
  }, 30000);
});

describe("login from many addresses", () => {
  // 30 wrong passwords from 30 addresses, each a full bcrypt check: a few
  // seconds, more on a slow CI runner.
  test("blocks an email after 30 wrong passwords from anywhere; resetting the password lifts it", async () => {
    const { account } = await createWarden();
    const wrong = await repeat(30, (i) => post("/api/auth/login", { email: account.email, password: "wrong" }, `192.0.2.${i + 1}`));
    expect(wrong).toEqual(Array(30).fill(401));

    // Even the right password, from an address never seen before
    const blocked = await post("/api/auth/login", { email: account.email, password: PASSWORD }, "192.0.2.200");
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).toMatch(/^This account has had too many wrong passwords\. Try again in \d+ minutes\. Or reset your password to log in now\.$/);

    // Other accounts are not affected
    const { account: other } = await createVisitor();
    expect((await post("/api/auth/login", { email: other.email, password: PASSWORD }, "192.0.2.201")).status).toBe(200);

    // The owner resets the password by email, and is let in at once
    await post("/api/auth/forgot-password", { email: account.email }, "192.0.2.202");
    const token = sendMail.mock.calls.at(-1)[0].text.match(/token=([0-9a-f]+)/)[1];
    expect((await post("/api/auth/reset-password", { token, password: "brand new secret" }, "192.0.2.202")).status).toBe(200);
    expect((await post("/api/auth/login", { email: account.email, password: "brand new secret" }, "192.0.2.203")).status).toBe(200);
  }, 30000);
});

describe("the counts are kept in MongoDB", () => {
  const { MongoRateLimitStore } = require("../../services/rateLimitStore");
  const RateLimitHit = require("../../models/RateLimitHit");
  // A store as one server would have it
  const serverStore = (name = "test-limit") => {
    const store = new MongoRateLimitStore(name);
    store.init({ windowMs: 60000 });
    return store;
  };

  test("every server counts the same requests", async () => {
    const [a, b] = [serverStore(), serverStore()];
    expect((await a.increment("k")).totalHits).toBe(1);
    expect((await b.increment("k")).totalHits).toBe(2);
    await a.decrement("k");
    expect((await b.get("k")).totalHits).toBe(1);
    await b.resetKey("k");
    expect(await a.get("k")).toBeUndefined();
  });

  test("a request taken back is not counted by the next one, even before the database has it", async () => {
    // express-rate-limit takes a request back once its response has gone
    // out, without waiting: the client's next request can arrive first
    const store = serverStore();
    await store.increment("k");
    await store.increment("k");
    const takingBack = store.decrement("k");
    expect((await store.increment("k")).totalHits).toBe(2);
    await takingBack;
    store.decrement("k");
    store.decrement("k");
    expect((await store.get("k")).totalHits).toBe(0);
  });

  test("simultaneous first requests are all counted", async () => {
    const stores = Array.from({ length: 10 }, () => serverStore());
    await Promise.all(stores.map((store) => store.increment("burst")));
    expect((await stores[0].get("burst")).totalHits).toBe(10);
  });

  test("limits with different names count apart", async () => {
    await serverStore("one").increment("k");
    expect(await serverStore("two").get("k")).toBeUndefined();
  });

  test("a window that has ended starts again from 1", async () => {
    const store = serverStore();
    await store.increment("k");
    await store.increment("k");
    await RateLimitHit.collection.updateOne({ _id: "test-limit|k" }, { $set: { resetAt: new Date(Date.now() - 1000) } });
    expect(await store.get("k")).toBeUndefined();
    const fresh = await store.increment("k");
    expect(fresh.totalHits).toBe(1);
    expect(fresh.resetTime.getTime()).toBeGreaterThan(Date.now() + 50000);
  });

  test("old counts are deleted by MongoDB itself (a TTL index)", async () => {
    const indexes = await RateLimitHit.collection.indexes();
    expect(indexes).toContainEqual(expect.objectContaining({ key: { resetAt: 1 }, expireAfterSeconds: 0 }));
  });
});

describe("password reset", () => {
  test("sends at most 3 reset emails to one address per hour, whoever asks", async () => {
    const { account } = await createVisitor();

    const statuses = await repeat(4, (i) => post("/api/auth/forgot-password", { email: account.email }, `203.0.113.${10 + i}`));

    expect(statuses).toEqual([200, 200, 200, 429]);
    expect(sendMail).toHaveBeenCalledTimes(3);
  });

  test("allows 5 reset requests from one address in 15 minutes", async () => {
    const from = "203.0.113.20";
    const statuses = await repeat(6, (i) => post("/api/auth/forgot-password", { email: `user${i}@test.com` }, from));
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
  });

  test("allows 10 reset attempts from one address in 15 minutes", async () => {
    const from = "203.0.113.21";
    const statuses = await repeat(11, () => post("/api/auth/reset-password", { token: "f".repeat(64), password: "a long password" }, from));
    expect(statuses).toEqual([...Array(10).fill(400), 429]);
  });
});

describe("sign-up", () => {
  const form = (i) => ({
    name: `Visitor ${i}`,
    email: `v${i}@test.com`,
    contact: `0300${String(i).padStart(7, "0")}`,
    cnic: `35202${String(i).padStart(8, "0")}`,
    password: "a long password",
    confirmPassword: "a long password",
  });

  test("allows 10 new accounts from one address per hour; refused forms do not count", async () => {
    const from = "203.0.113.30";

    // Before each account, a refused form (passwords differ): not counted
    const statuses = await repeat(20, (i) => {
      const body = form(Math.floor(i / 2));
      return post("/api/visitors/register", i % 2 === 0 ? { ...body, confirmPassword: "different" } : body, from);
    });
    expect(statuses).toEqual(Array(10).fill([400, 201]).flat());

    expect((await post("/api/visitors/register", form(10), from)).status).toBe(429);
    expect((await post("/api/visitors/register", form(10), "198.51.100.30")).status).toBe(201);
  });
});

describe("visit requests", () => {
  test("a visitor can send 20 an hour, from any address", async () => {
    const Prisoner = require("../../models/Prisoner");
    const VisitationRequest = require("../../models/VisitationRequest");
    const { dayFromToday } = require("./helpers");
    const visitor = await createVisitor();
    const prisoner = await Prisoner.create({ name: "Jane Roe", age: 40, crime: "Fraud", sentenceDuration: "3 years" });
    const send = (i, from) =>
      api().post("/api/visitation-request/request").set("X-Forwarded-For", from).set(visitor.auth)
        .send({ prisonerId: prisoner._id, visitDate: dayFromToday(1 + (i % 60)) });

    const statuses = await repeat(20, async (i) => {
      const res = await send(i, `198.51.100.${i}`);
      // Keep the open-request cap out of the way
      await VisitationRequest.updateMany({}, { status: "Denied" });
      return res;
    });
    expect(statuses).toEqual(Array(20).fill(201));

    const blocked = await send(20, "198.51.100.200");
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).toMatch(/^Too many visit requests\./);

    // Someone else is not affected
    const other = await createVisitor();
    const res = await api().post("/api/visitation-request/request").set(other.auth)
      .send({ prisonerId: prisoner._id, visitDate: dayFromToday(2) });
    expect(res.status).toBe(201);
  });
});

describe("email confirmation links", () => {
  test("3 new links to one email per hour, whoever asks", async () => {
    const send = (from) => post("/api/visitors/resend-verification", { email: "someone@test.com" }, from);
    const statuses = await repeat(3, (i) => send(`198.51.100.${10 + i}`));
    expect(statuses).toEqual([200, 200, 200]);
    const blocked = await send("198.51.100.50");
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).toMatch(/^We've already sent several links to this address\./);
  });

  test("10 links tried from one address in 15 minutes", async () => {
    const statuses = await repeat(11, () => post("/api/visitors/verify-email", { token: "f".repeat(64) }, "198.51.100.60"));
    expect(statuses).toEqual([...Array(10).fill(400), 429]);
  });
});
