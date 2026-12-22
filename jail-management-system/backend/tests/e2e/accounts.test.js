// Creating and managing accounts: first-warden setup, wardens adding wardens
// and jailers, deactivating jailers, and visitors signing up.
// Emails are captured, not sent: the tests read confirmation links from them
jest.mock("../../services/mailer", () => ({ sendMail: jest.fn().mockResolvedValue(undefined) }));

const { sendMail } = require("../../services/mailer");
const Visitor = require("../../models/Visitor");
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
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]).not.toHaveProperty("password");
    expect(list.body.counts).toEqual({ active: 1, deactivated: 0 });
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

  // The token in the last confirmation link emailed to `to`
  const lastLink = (to) => {
    const mail = sendMail.mock.calls.map(([m]) => m).filter((m) => m.to === to).pop();
    return mail?.text.match(/verify-email\?token=([0-9a-f]+)/)?.[1];
  };
  const login = (email, password = form.password) => api().post("/api/auth/login").send({ email, password });
  const verify = (token) => api().post("/api/visitors/verify-email").send({ token });

  test("creates the account with its email unconfirmed and emails a link, without logging in", async () => {
    const res = await api().post("/api/visitors/register").send(form);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ verificationRequired: true, email: form.email });
    expect(res.body.token).toBeUndefined();
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: form.email, subject: "Confirm your email for Jail Management" }));
    expect(lastLink(form.email)).toMatch(/^[0-9a-f]{64}$/);

    const stored = await Visitor.findOne({ email: form.email }).select("+emailVerifyHash +emailVerifyExpires");
    expect(stored.emailVerified).toBe(false);
    expect(stored.emailVerifyHash).not.toBe(lastLink(form.email)); // only its hash is kept
    expect(stored.emailVerifyExpires - Date.now()).toBeGreaterThan(23 * 60 * 60 * 1000);
  });

  test("cannot log in until the link is opened; the link logs in once", async () => {
    await api().post("/api/visitors/register").send(form);

    const refused = await login(form.email);
    expect(refused.status).toBe(403);
    expect(refused.body).toMatchObject({ code: "EMAIL_NOT_VERIFIED", email: form.email });
    expect((await login(form.email, "a wrong password")).status).toBe(401); // nothing told without the password

    const confirmed = await verify(lastLink(form.email));
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.user).toMatchObject({ name: form.name, email: form.email, contact: form.contact });
    const me = await api().get("/api/visitors/me").set("Authorization", `Bearer ${confirmed.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body).not.toHaveProperty("password");
    expect(me.body).not.toHaveProperty("emailVerifyHash");

    expect((await verify(lastLink(form.email))).status).toBe(400);
    expect((await login(form.email)).status).toBe(200);
  });

  test.each([["a wrong token", "f".repeat(64)], ["no token", undefined], ["a token that is not text", { $ne: "" }]])("refuses %s", async (_, token) => {
    await api().post("/api/visitors/register").send(form);
    expect((await verify(token)).status).toBe(400);
    expect((await Visitor.findOne({ email: form.email })).emailVerified).toBe(false);
  });

  test("an expired link does not work, and the details can then be signed up again", async () => {
    await api().post("/api/visitors/register").send(form);
    const token = lastLink(form.email);
    await Visitor.updateOne({ email: form.email }, { emailVerifyExpires: new Date(Date.now() - 1000) });

    expect((await verify(token)).status).toBe(400);

    // Someone else's sign-up never confirmed: the email, CNIC and contact are free again
    const again = await api().post("/api/visitors/register").send({ ...form, name: "The Real Ali" });
    expect(again.status).toBe(201);
    expect(await Visitor.countDocuments()).toBe(1);
    expect((await Visitor.findOne({ email: form.email })).name).toBe("The Real Ali");
  });

  test("a confirmed account is never replaced", async () => {
    await api().post("/api/visitors/register").send(form);
    await verify(lastLink(form.email));
    await Visitor.updateOne({ email: form.email }, { emailVerifyExpires: new Date(Date.now() - 1000) });
    expect((await api().post("/api/visitors/register").send(form)).status).toBe(400);
  });

  test("a new link can be asked for; it replaces the old one and does not extend the wait", async () => {
    await api().post("/api/visitors/register").send(form);
    const first = lastLink(form.email);
    const { emailVerifyExpires: expires } = await Visitor.findOne({ email: form.email }).select("+emailVerifyExpires");

    const res = await api().post("/api/visitors/resend-verification").send({ email: " ALI@test.com " });
    expect(res.status).toBe(200);
    const second = lastLink(form.email);
    expect(second).not.toBe(first);
    expect((await Visitor.findOne({ email: form.email }).select("+emailVerifyExpires")).emailVerifyExpires).toEqual(expires);

    expect((await verify(first)).status).toBe(400);
    expect((await verify(second)).status).toBe(200);
  });

  test("asking for a link answers the same for every email, and sends nothing to confirmed or unknown ones", async () => {
    const { account } = await createVisitor();
    const unknown = await api().post("/api/visitors/resend-verification").send({ email: "nobody@test.com" });
    const confirmed = await api().post("/api/visitors/resend-verification").send({ email: account.email });
    expect(unknown.body).toEqual(confirmed.body);
    expect(sendMail).not.toHaveBeenCalled();
    expect((await api().post("/api/visitors/resend-verification").send({})).status).toBe(400);
  });

  test("if the email cannot be sent, no account is left behind", async () => {
    sendMail.mockRejectedValueOnce(new Error("SMTP down"));
    const res = await api().post("/api/visitors/register").send(form);
    expect(res.status).toBe(500);
    expect(await Visitor.countDocuments()).toBe(0);
    expect((await api().post("/api/visitors/register").send(form)).status).toBe(201);
  });

  test("accounts from before confirmation existed can still log in", async () => {
    const { account } = await createVisitor();
    await Visitor.collection.updateOne({ _id: account._id }, { $unset: { emailVerified: "" } });
    expect((await login(account.email, PASSWORD)).status).toBe(200);
  });

  test("an unconfirmed visitor account does not get in the way of the same email's staff account", async () => {
    const { account } = await createWarden({ email: form.email });
    await api().post("/api/visitors/register").send({ ...form, password: PASSWORD, confirmPassword: PASSWORD });
    const res = await login(account.email, PASSWORD);
    expect(res.status).toBe(200);
    expect(res.body.role).toBe("warden");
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
    expect(list.body.data.map((v) => v.email)).toEqual([visitor.email]);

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
    // Checked with Google, giving up if it does not answer in time
    expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining("id_token=google-id-token"), { signal: expect.any(AbortSignal) });
    expect((await api().get("/api/visitors/me").set("Authorization", `Bearer ${res.body.token}`)).status).toBe(200);
  });

  // fetch giving up after the timeout, as it does when Google does not answer
  const googleTimesOut = () => {
    global.fetch = jest.fn().mockRejectedValue(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
  };

  test("answers 503 when Google does not answer in time, without saying more", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    process.env.GOOGLE_CLIENT_ID = "client-id";
    await createVisitor();
    googleTimesOut();

    const res = await api().post("/api/visitors/google").send({ credential: "google-id-token" });
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ message: expect.stringMatching(/not responding/) });
  });

  test("does not send Google a credential far longer than any Google token", async () => {
    process.env.GOOGLE_CLIENT_ID = "client-id";
    googleSays(verified("a@test.com"));
    const res = await api().post("/api/visitors/google").send({ credential: "x".repeat(5000) });
    expect(res.status).toBe(400);
    expect(global.fetch).not.toHaveBeenCalled();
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

  test("never signs into an account whose email is not confirmed", async () => {
    // Someone signs up with another person's email, then that person uses Google
    process.env.GOOGLE_CLIENT_ID = "client-id";
    const form = { name: "Squatter", email: "victim@test.com", contact: "03001234567", cnic: "35202-1234567-1", password: "a long password", confirmPassword: "a long password" };
    await api().post("/api/visitors/register").send(form);
    googleSays(verified("victim@test.com"));

    const res = await api().post("/api/visitors/google").send({ credential: "t" });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("EMAIL_NOT_VERIFIED");
    expect(res.body.token).toBeUndefined();

    // Once the sign-up's link has expired, the email is free for its owner
    await Visitor.updateOne({ email: "victim@test.com" }, { emailVerifyExpires: new Date(Date.now() - 1000) });
    const later = await api().post("/api/visitors/google").send({ credential: "t" });
    expect(later.status).toBe(404);
    expect(await Visitor.countDocuments()).toBe(0);
  });

  describe("signing up after Google", () => {
    const form = { name: "From Google", email: "new@test.com", contact: "03001234567", cnic: "35202-1234567-1", password: "a long password", confirmPassword: "a long password" };

    test("confirms the email at once when the credential is for it, and logs in", async () => {
      process.env.GOOGLE_CLIENT_ID = "client-id";
      googleSays(verified("NEW@test.com"));
      const res = await api().post("/api/visitors/register").send({ ...form, googleCredential: "google-id-token" });
      expect(res.status).toBe(201);
      expect(res.body.token).toBeDefined();
      expect(sendMail).not.toHaveBeenCalled();
      expect((await Visitor.findOne({ email: form.email })).emailVerified).toBe(true);
    });

    test.each([
      ["a credential for another email", verified("other@test.com"), true],
      ["a credential Google rejects", { error: "invalid_token" }, false],
    ])("asks for the emailed link with %s", async (_, info, ok) => {
      process.env.GOOGLE_CLIENT_ID = "client-id";
      googleSays(info, ok);
      const res = await api().post("/api/visitors/register").send({ ...form, googleCredential: "t" });
      expect(res.status).toBe(201);
      expect(res.body.verificationRequired).toBe(true);
      expect(res.body.token).toBeUndefined();
      expect((await Visitor.findOne({ email: form.email })).emailVerified).toBe(false);
    });

    test("asks for the emailed link when Google does not answer in time", async () => {
      process.env.GOOGLE_CLIENT_ID = "client-id";
      googleTimesOut();
      const res = await api().post("/api/visitors/register").send({ ...form, googleCredential: "t" });
      expect(res.status).toBe(201);
      expect(res.body.verificationRequired).toBe(true);
      expect(sendMail).toHaveBeenCalledTimes(1);
    });

    test("ignores the credential when Google sign-in is not configured", async () => {
      global.fetch = jest.fn();
      const res = await api().post("/api/visitors/register").send({ ...form, googleCredential: "t" });
      expect(res.body.verificationRequired).toBe(true);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    test("refuses a credential that is not text", async () => {
      expect((await api().post("/api/visitors/register").send({ ...form, googleCredential: { a: 1 } })).status).toBe(400);
    });
  });

  test("refuses a token Google rejects, and a missing credential", async () => {
    process.env.GOOGLE_CLIENT_ID = "client-id";
    googleSays({ error: "invalid_token" }, false);
    expect((await api().post("/api/visitors/google").send({ credential: "t" })).status).toBe(400);
    expect((await api().post("/api/visitors/google").send({})).status).toBe(400);
  });
});
