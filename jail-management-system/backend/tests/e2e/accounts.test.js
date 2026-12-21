// Creating and managing accounts: first-warden setup, wardens adding wardens
// and jailers, deactivating jailers, and visitors signing up.
const Warden = require("../../models/Warden");
const Jailer = require("../../models/Jailer");
const { api, PASSWORD, createWarden, createJailer, createVisitor } = require("./helpers");

const login = (email, password = PASSWORD) => api().post("/api/auth/login").send({ email, password });

describe("first-warden setup", () => {
  const newWarden = { name: "First Warden", email: "first@test.com", password: "a long password", setupToken: process.env.SETUP_TOKEN };

  test("is open while no warden exists, then closes", async () => {
    expect((await api().get("/api/warden/setup-status")).body).toEqual({ needsFirstWarden: true, setupEnabled: true });

    const created = await api().post("/api/warden/add").send(newWarden);
    expect(created.status).toBe(201);
    expect(created.body.warden).toEqual({ id: expect.any(String), name: "First Warden", email: "first@test.com" });

    expect((await api().get("/api/warden/setup-status")).body).toEqual({ needsFirstWarden: false, setupEnabled: true });
    expect((await login("first@test.com", "a long password")).body.role).toBe("warden");

    const second = await api().post("/api/warden/add").send({ ...newWarden, name: "Intruder", email: "intruder@test.com" });
    expect(second.status).toBe(403);
    expect(await Warden.countDocuments()).toBe(1);
  });

  test("lets only one of two simultaneous setup requests through", async () => {
    const results = await Promise.all([
      api().post("/api/warden/add").send(newWarden),
      api().post("/api/warden/add").send({ ...newWarden, name: "Other", email: "other@test.com" }),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 403]);
    expect(await Warden.countDocuments()).toBe(1);
  });

  test("needs the server's setup token", async () => {
    const { setupToken, ...withoutToken } = newWarden;
    for (const body of [withoutToken, { ...newWarden, setupToken: "wrong token, long enough" }, { ...newWarden, setupToken: { $ne: "" } }]) {
      const res = await api().post("/api/warden/add").send(body);
      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ message: "The setup token is wrong.", code: "SETUP_TOKEN" });
    }
    expect(await Warden.countDocuments()).toBe(0);
    expect(setupToken).toBeTruthy();
  });

  test.each([["unset", undefined], ["too short", "short-token"]])("is turned off while SETUP_TOKEN is %s", async (_, value) => {
    const saved = process.env.SETUP_TOKEN;
    if (value === undefined) delete process.env.SETUP_TOKEN;
    else process.env.SETUP_TOKEN = value;
    try {
      expect((await api().get("/api/warden/setup-status")).body).toEqual({ needsFirstWarden: true, setupEnabled: false });
      const res = await api().post("/api/warden/add").send({ ...newWarden, setupToken: value });
      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/First-time setup is turned off/);
      expect(await Warden.countDocuments()).toBe(0);
    } finally {
      process.env.SETUP_TOKEN = saved;
    }
  });

  test("blocks an address after 10 refused attempts", async () => {
    const from = "203.0.113.77";
    for (let i = 0; i < 10; i++) {
      const res = await api().post("/api/warden/add").set("X-Forwarded-For", from).send({ ...newWarden, setupToken: `guess ${i} is long enough` });
      expect(res.status).toBe(403);
    }
    const blocked = await api().post("/api/warden/add").set("X-Forwarded-For", from).send(newWarden);
    expect(blocked.status).toBe(429);
    // Another address with the right token still gets in
    expect((await api().post("/api/warden/add").send(newWarden)).status).toBe(201);
  });

  test("refuses a weak password and missing fields", async () => {
    expect((await api().post("/api/warden/add").send({ ...newWarden, password: "short" })).status).toBe(400);
    expect((await api().post("/api/warden/add").send({ ...newWarden, password: "first@test.com" })).status).toBe(400);
    expect((await api().post("/api/warden/add").send({ email: "x@test.com", password: "a long password" })).status).toBe(400);
    expect(await Warden.countDocuments()).toBe(0);
  });
});

describe("a warden adding a warden", () => {
  test("works with a warden's token", async () => {
    const { auth } = await createWarden();
    const res = await api().post("/api/warden/add").set(auth).send({ name: "Second", email: "second@test.com", password: "a long password" });
    expect(res.status).toBe(201);
    expect(await Warden.countDocuments()).toBe(2);
  });

  test("is refused to a jailer", async () => {
    await createWarden();
    const { auth } = await createJailer();
    const res = await api().post("/api/warden/add").set(auth).send({ name: "Second", email: "second@test.com", password: "a long password" });
    expect(res.status).toBe(403);
  });

  test("refuses the email of another warden, in any letter case", async () => {
    const { auth, account: warden } = await createWarden();
    const res = await api().post("/api/warden/add").set(auth).send({ name: "Second", email: warden.email.toUpperCase(), password: "a long password" });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Email already exists");
  });

  test("accepts an email a jailer or visitor already uses, and a name another warden has", async () => {
    const { auth, account: warden } = await createWarden();
    const { account: visitor } = await createVisitor();
    const res = await api().post("/api/warden/add").set(auth).send({ name: warden.name, email: visitor.email, password: "a long password" });
    expect(res.status).toBe(201);

    const both = await login(visitor.email, "a long password");
    expect(both.status).toBe(200); // the visitor's password differs, so only the warden matches
    expect(both.body.role).toBe("warden");
  });

  test("refuses an email that is not an email", async () => {
    const { auth } = await createWarden();
    const res = await api().post("/api/warden/add").set(auth).send({ name: "Second", email: "not-an-email", password: "a long password" });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Enter a valid email address.");
  });
});

describe("managing jailers", () => {
  test("a warden adds a jailer who can then log in; the password hash is never returned", async () => {
    const { auth } = await createWarden();

    const res = await api().post("/api/jailer/add").set(auth).send({ name: "New Jailer", email: "New@Test.com", password: "a long password" });

    expect(res.status).toBe(201);
    expect(res.body.jailer).toMatchObject({ name: "New Jailer", email: "new@test.com", isActive: true });
    expect(res.body.jailer).not.toHaveProperty("password");
    expect((await login("new@test.com", "a long password")).body.role).toBe("jailer");

    const list = await api().get("/api/jailer").set(auth);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).not.toHaveProperty("password");
  });

  test("refuses a duplicate email and a weak password", async () => {
    const { auth } = await createWarden();
    const { account: jailer } = await createJailer();

    expect((await api().post("/api/jailer/add").set(auth).send({ name: "J", email: jailer.email, password: "a long password" })).status).toBe(400);
    expect((await api().post("/api/jailer/add").set(auth).send({ name: "J", email: "j2@test.com", password: "12345678" })).status).toBe(400);
  });

  test("deactivating a jailer ends their session; activating lets them log in again", async () => {
    const { auth } = await createWarden();
    const { account: jailer, auth: jailerAuth } = await createJailer();

    expect((await api().get("/api/cells").set(jailerAuth)).status).toBe(200);

    const off = await api().patch(`/api/jailer/${jailer._id}/deactivate`).set(auth);
    expect(off.status).toBe(200);
    expect(off.body.jailer.isActive).toBe(false);

    const blocked = await api().get("/api/cells").set(jailerAuth);
    expect(blocked.status).toBe(401);
    expect(blocked.body.code).toBe("ACCOUNT_DEACTIVATED");
    expect((await login(jailer.email)).status).toBe(403);
    expect((await api().patch(`/api/jailer/${jailer._id}/deactivate`).set(auth)).status).toBe(400);

    expect((await api().patch(`/api/jailer/${jailer._id}/activate`).set(auth)).status).toBe(200);
    // The session from before stays ended: they log in again
    expect((await api().get("/api/cells").set(jailerAuth)).body.code).toBe("SESSION_ENDED");
    const again = await login(jailer.email);
    expect(again.status).toBe(200);
    expect((await api().get("/api/cells").set("Authorization", `Bearer ${again.body.token}`)).status).toBe(200);
    expect((await api().patch(`/api/jailer/${jailer._id}/activate`).set(auth)).status).toBe(400);
  });

  test("changing a jailer's password ends their sessions; changing only the name does not", async () => {
    const { auth } = await createWarden();
    const { account: jailer, auth: jailerAuth } = await createJailer();

    expect((await api().put(`/api/jailer/${jailer._id}`).set(auth).send({ name: "Renamed" })).body.jailer.name).toBe("Renamed");
    expect((await api().get("/api/cells").set(jailerAuth)).status).toBe(200);

    const changed = await api().put(`/api/jailer/${jailer._id}`).set(auth).send({ password: "another long one" });
    expect(changed.status).toBe(200);
    expect((await api().get("/api/cells").set(jailerAuth)).body.code).toBe("SESSION_ENDED");
    expect((await login(jailer.email, "another long one")).status).toBe(200);
  });

  test("refuses a weak new password without changing anything", async () => {
    const { auth } = await createWarden();
    const { account: jailer } = await createJailer();

    expect((await api().put(`/api/jailer/${jailer._id}`).set(auth).send({ password: "short" })).status).toBe(400);
    expect((await Jailer.findById(jailer._id)).password).toBe(jailer.password);
  });

  test.each([
    ["put", ""],
    ["patch", "/deactivate"],
    ["patch", "/activate"],
  ])("%s /api/jailer/:id%s answers 404 for a jailer that does not exist", async (method, suffix) => {
    const { auth } = await createWarden();
    const res = await api()[method](`/api/jailer/64b7f0c2a1b2c3d4e5f60718${suffix}`).set(auth).send({ name: "X" });
    expect(res.status).toBe(404);
  });
});

describe("visitor sign-up", () => {
  const form = {
    name: "Ali Visitor",
    email: "ali@test.com",
    contact: "03001234567",
    cnic: "35202-1234567-1",
    password: "a long password",
    confirmPassword: "a long password",
  };

  test("creates the account and logs the visitor in", async () => {
    const res = await api().post("/api/visitors/register").send(form);

    expect(res.status).toBe(201);
    expect(res.body.visitor).toMatchObject({ name: form.name, email: form.email, contact: form.contact, cnic: form.cnic });
    expect(res.body.visitor).not.toHaveProperty("password");

    const me = await api().get("/api/visitors/me").set("Authorization", `Bearer ${res.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.email).toBe(form.email);
    expect(me.body).not.toHaveProperty("password");
  });

  test.each([
    ["the email", { email: "ALI@test.com", contact: "03990000000", cnic: "35202-9999999-9" }, "Email already registered"],
    ["the CNIC", { email: "new@test.com", contact: "03990000000", cnic: "3520212345671" }, "CNIC already registered"],
    ["the contact number", { email: "new@test.com", cnic: "35202-9999999-9", contact: "+92 300 1234567" }, "Contact already registered"],
  ])("refuses %s of an existing visitor", async (_, changes, message) => {
    expect((await api().post("/api/visitors/register").send(form)).status).toBe(201);
    const res = await api().post("/api/visitors/register").send({ ...form, ...changes });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe(message);
  });

  test.each([
    ["a missing field", { cnic: "" }],
    ["passwords that do not match", { confirmPassword: "something else" }],
    ["a weak password", { password: "password1", confirmPassword: "password1" }],
  ])("refuses %s", async (_, changes) => {
    const res = await api().post("/api/visitors/register").send({ ...form, ...changes });
    expect(res.status).toBe(400);
  });

  test("staff can list and look up visitors", async () => {
    const { auth } = await createJailer();
    const { account: visitor } = await createVisitor();

    const list = await api().get("/api/visitors").set(auth);
    expect(list.body.map((v) => v.email)).toEqual([visitor.email]);

    expect((await api().get(`/api/visitors/${visitor._id}`).set(auth)).body.email).toBe(visitor.email);
    expect((await api().get("/api/visitors/not-an-id").set(auth)).status).toBe(400);
    expect((await api().get("/api/visitors/64b7f0c2a1b2c3d4e5f60718").set(auth)).status).toBe(404);
  });
});

describe("Google sign-in", () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
    delete process.env.GOOGLE_CLIENT_ID;
  });

  // Google's tokeninfo endpoint, answering with `info`
  const googleSays = (info, ok = true) => {
    global.fetch = jest.fn().mockResolvedValue({ ok, json: async () => info });
  };
  const verified = (email) => ({ aud: "client-id", iss: "https://accounts.google.com", email_verified: "true", email, name: "From Google" });

  test("answers 503 when the server has no Google client ID", async () => {
    const res = await api().post("/api/visitors/google").send({ credential: "x" });
    expect(res.status).toBe(503);
  });

  test("logs in the visitor whose email Google verified", async () => {
    process.env.GOOGLE_CLIENT_ID = "client-id";
    const { account } = await createVisitor();
    googleSays(verified(account.email.toUpperCase()));

    const res = await api().post("/api/visitors/google").send({ credential: "google-id-token" });

    expect(res.status).toBe(200);
    expect(res.body.visitor.email).toBe(account.email);
    expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining("id_token=google-id-token"));
    expect((await api().get("/api/visitors/me").set("Authorization", `Bearer ${res.body.token}`)).status).toBe(200);
  });

  test("answers 404 with the Google name and email when no visitor has that email", async () => {
    process.env.GOOGLE_CLIENT_ID = "client-id";
    googleSays(verified("new@test.com"));
    const res = await api().post("/api/visitors/google").send({ credential: "t" });
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ email: "new@test.com", name: "From Google" });
  });

  test.each([
    ["a token for another app", { aud: "someone-else" }],
    ["an unverified email", { email_verified: false }],
    ["another issuer", { iss: "https://evil.example.com" }],
  ])("refuses %s with 400", async (_, changes) => {
    process.env.GOOGLE_CLIENT_ID = "client-id";
    const { account } = await createVisitor();
    googleSays({ ...verified(account.email), ...changes });
    expect((await api().post("/api/visitors/google").send({ credential: "t" })).status).toBe(400);
  });

  test("refuses a token Google rejects, and a missing credential", async () => {
    process.env.GOOGLE_CLIENT_ID = "client-id";
    googleSays({ error: "invalid_token" }, false);
    expect((await api().post("/api/visitors/google").send({ credential: "t" })).status).toBe(400);
    expect((await api().post("/api/visitors/google").send({})).status).toBe(400);
  });
});
