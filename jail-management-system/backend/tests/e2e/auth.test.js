// Login for every role and password reset by email, through the real API.
// Email is the one thing faked: the test reads the reset link from the mock.
jest.mock("../../services/mailer", () => ({ sendMail: jest.fn().mockResolvedValue(undefined) }));

const { sendMail } = require("../../services/mailer");
const Visitor = require("../../models/Visitor");
const Jailer = require("../../models/Jailer");
const { api, PASSWORD, createWarden, createJailer, createVisitor } = require("./helpers");

const login = (body, path = "/api/auth/login") => api().post(path).send(body);

describe("POST /api/auth/login", () => {
  test("logs a warden in with a token that works on warden routes", async () => {
    const { account } = await createWarden();

    const res = await login({ email: account.email, password: PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ role: "warden", user: { name: account.name, email: account.email } });
    expect(res.body.warden).toEqual(res.body.user); // key older clients read
    expect(JSON.stringify(res.body)).not.toContain(account.password);

    const jailers = await api().get("/api/jailer").set("Authorization", `Bearer ${res.body.token}`);
    expect(jailers.status).toBe(200);
  });

  test("accepts the email in any letter case and with spaces around it", async () => {
    const { account } = await createJailer();
    const res = await login({ email: `  ${account.email.toUpperCase()} `, password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.role).toBe("jailer");
  });

  test("includes the contact number for a visitor", async () => {
    const { account } = await createVisitor();
    const res = await login({ email: account.email, password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user.contact).toBe(account.contact);
  });

  test("gives the same 401 for a wrong password and an unknown email", async () => {
    const { account } = await createWarden();

    const wrongPassword = await login({ email: account.email, password: "not the password" });
    const unknownEmail = await login({ email: "nobody@test.com", password: PASSWORD });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
    expect(wrongPassword.body.token).toBeUndefined();
  });

  test.each([
    [{}],
    [{ email: "a@test.com" }],
    [{ password: PASSWORD }],
    [{ email: "a@test.com", password: ["array"] }],
  ])("answers 400 without an email and a password: %p", async (body) => {
    const res = await login(body);
    expect(res.status).toBe(400);
  });

  test("refuses a deactivated jailer with 403", async () => {
    const { account } = await createJailer({ isActive: false });
    const res = await login({ email: account.email, password: PASSWORD });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("ACCOUNT_DEACTIVATED");
  });

  describe("an email with several kinds of account", () => {
    test("asks which role to log in as, then logs in as the chosen one", async () => {
      const { account: warden } = await createWarden();
      await createVisitor({ email: warden.email });

      const ask = await login({ email: warden.email, password: PASSWORD });
      expect(ask.status).toBe(409);
      expect(ask.body).toMatchObject({ code: "CHOOSE_ROLE", roles: ["warden", "visitor"] });

      const chosen = await login({ email: warden.email, password: PASSWORD, role: "visitor" });
      expect(chosen.status).toBe(200);
      expect(chosen.body.role).toBe("visitor");
    });

    test("refuses a role the email has no account for", async () => {
      const { account: warden } = await createWarden();
      await createVisitor({ email: warden.email });
      const res = await login({ email: warden.email, password: PASSWORD, role: "jailer" });
      expect(res.status).toBe(401);
    });

    test("logs straight in when the password matches only one of them", async () => {
      const { account: jailer } = await createJailer();
      await createVisitor({ email: jailer.email, password: "$2a$04$someOtherHashThatMatchesNothing......" });
      const res = await login({ email: jailer.email, password: PASSWORD });
      expect(res.status).toBe(200);
      expect(res.body.role).toBe("jailer");
    });

    test("leaves out a deactivated jailer account", async () => {
      const { account: jailer } = await createJailer({ isActive: false });
      await createVisitor({ email: jailer.email });
      const res = await login({ email: jailer.email, password: PASSWORD });
      expect(res.status).toBe(200);
      expect(res.body.role).toBe("visitor");
    });
  });

  describe("the older per-role endpoints", () => {
    test("log in only as their own role", async () => {
      const { account } = await createVisitor();

      const asVisitor = await login({ email: account.email, password: PASSWORD }, "/api/visitors/login");
      expect(asVisitor.status).toBe(200);
      expect(asVisitor.body.visitor.email).toBe(account.email);

      const asWarden = await login({ email: account.email, password: PASSWORD }, "/api/warden/login");
      expect(asWarden.status).toBe(401);
    });

    test("POST /api/jailer/login logs a jailer in", async () => {
      const { account } = await createJailer();
      const res = await login({ email: account.email, password: PASSWORD }, "/api/jailer/login");
      expect(res.status).toBe(200);
      expect(res.body.jailer.email).toBe(account.email);
    });
  });
});

describe("password reset", () => {
  // The token in the link of the last reset email sent.
  const tokenFromEmail = () => {
    const { text } = sendMail.mock.calls.at(-1)[0];
    return text.match(/reset-password\?token=([0-9a-f]+)/)[1];
  };

  const forgot = (email) => api().post("/api/auth/forgot-password").send({ email });
  const reset = (token, password) => api().post("/api/auth/reset-password").send({ token, password });

  test("emails a link, sets the new password once, and ends existing sessions", async () => {
    const { account, auth } = await createVisitor();

    const asked = await forgot(account.email.toUpperCase());
    expect(asked.status).toBe(200);
    expect(sendMail).toHaveBeenCalledTimes(1);
    const mail = sendMail.mock.calls[0][0];
    expect(mail.to).toBe(account.email);
    expect(mail.text).toContain("http://localhost:5173/reset-password?token=");

    const token = tokenFromEmail();
    expect((await reset(token, "brand new secret")).status).toBe(200);

    // The token issued before the reset no longer signs anyone in
    const me = await api().get("/api/visitors/me").set(auth);
    expect(me.status).toBe(401);
    expect(me.body.code).toBe("SESSION_ENDED");

    expect((await login({ email: account.email, password: PASSWORD })).status).toBe(401);
    expect((await login({ email: account.email, password: "brand new secret" })).status).toBe(200);

    // The link works only once
    const again = await reset(token, "another new secret");
    expect(again.status).toBe(400);
    expect(again.body.message).toMatch(/invalid or has expired/);
  });

  test("answers the same for an unknown email, without sending anything", async () => {
    const { account } = await createWarden();
    const known = await forgot(account.email);
    sendMail.mockClear();

    const unknown = await forgot("nobody@test.com");

    expect(unknown.status).toBe(200);
    expect(unknown.body).toEqual(known.body);
    expect(sendMail).not.toHaveBeenCalled();
  });

  test("sends one email with a link per account; each link resets that account only", async () => {
    const { account: warden } = await createWarden();
    await createVisitor({ email: warden.email });

    await forgot(warden.email);
    expect(sendMail).toHaveBeenCalledTimes(1);
    const { text } = sendMail.mock.calls.at(-1)[0];
    const links = [...text.matchAll(/Your (\w+) account:\n\S+reset-password\?token=([0-9a-f]+)/g)].map((m) => [m[1], m[2]]);
    expect(links.map(([role]) => role)).toEqual(["warden", "visitor"]);

    const [, visitorToken] = links.find(([role]) => role === "visitor");
    expect((await reset(visitorToken, "brand new secret")).status).toBe(200);

    // Only the visitor took the new password; the warden keeps the old one
    const fresh = await login({ email: warden.email, password: "brand new secret" });
    expect(fresh.status).toBe(200);
    expect(fresh.body.role).toBe("visitor");
    expect((await login({ email: warden.email, password: PASSWORD })).body.role).toBe("warden");

    // The warden's link still works
    const [, wardenToken] = links.find(([role]) => role === "warden");
    expect((await reset(wardenToken, "another new secret")).status).toBe(200);
  });

  test("sends a deactivated jailer no link, and refuses a link from before the deactivation", async () => {
    const { account: jailer } = await createJailer();
    await forgot(jailer.email);
    const token = tokenFromEmail();

    await Jailer.updateOne({ _id: jailer._id }, { isActive: false });
    expect((await reset(token, "brand new secret")).status).toBe(400);

    sendMail.mockClear();
    expect((await forgot(jailer.email)).status).toBe(200); // the same answer as for anyone
    expect(sendMail).not.toHaveBeenCalled();
  });

  test("refuses a weak new password and keeps the link usable", async () => {
    const { account } = await createJailer();
    await forgot(account.email);
    const token = tokenFromEmail();

    const weak = await reset(token, "password");
    expect(weak.status).toBe(400);
    expect(weak.body.message).toMatch(/too easy to guess/);

    expect((await reset(token, "brand new secret")).status).toBe(200);
  });

  test("refuses an expired link", async () => {
    const { account } = await createVisitor();
    await forgot(account.email);
    await Visitor.updateOne({ _id: account._id }, { "passwordResets.$[].expires": new Date(Date.now() - 1000) });

    const res = await reset(tokenFromEmail(), "brand new secret");
    expect(res.status).toBe(400);
  });

  test("asking again does not cancel a link already sent; using one cancels them all", async () => {
    // Someone else asks for a reset in the victim's name after the victim did
    const { account } = await createVisitor();
    await forgot(account.email);
    const first = tokenFromEmail();
    await forgot(account.email);
    const second = tokenFromEmail();
    expect(second).not.toBe(first);

    expect((await reset(first, "brand new secret")).status).toBe(200);
    expect((await reset(second, "another new secret")).status).toBe(400);
    expect((await login({ email: account.email, password: "brand new secret" })).status).toBe(200);
  });

  test("keeps no expired links and at most 5 waiting", async () => {
    const { account } = await createVisitor();
    const old = { hash: "0".repeat(64), expires: new Date(Date.now() - 1000) };
    const waiting = Array.from({ length: 5 }, (_, i) => ({ hash: String(i).repeat(64), expires: new Date(Date.now() + 60000) }));
    // Plus the single-link fields used before, which a new link clears
    await Visitor.collection.updateOne({ _id: account._id }, { $set: { passwordResets: [old, ...waiting], passwordResetHash: "x", passwordResetExpires: new Date() } });

    await forgot(account.email);

    const saved = await Visitor.collection.findOne({ _id: account._id });
    expect(saved.passwordResets).toHaveLength(5);
    expect(saved.passwordResets.map((r) => r.hash)).toEqual([...waiting.slice(1).map((r) => r.hash), expect.stringMatching(/^[0-9a-f]{64}$/)]);
    expect(saved).not.toHaveProperty("passwordResetHash");
    expect(saved).not.toHaveProperty("passwordResetExpires");
    expect((await reset(tokenFromEmail(), "brand new secret")).status).toBe(200);
  });

  test("refuses the account's own email as the new password, and keeps the link usable", async () => {
    const { account } = await createWarden({ email: "first.last@test.com" });
    await forgot(account.email);
    const token = tokenFromEmail();

    for (const password of ["first.last@test.com", "First.Last@Test.com"]) {
      const res = await reset(token, password);
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/email address/);
    }
    expect((await reset(token, "brand new secret")).status).toBe(200);
  });

  test("one link used twice at once changes the password once", async () => {
    const { account } = await createVisitor();
    await forgot(account.email);
    const token = tokenFromEmail();
    const results = await Promise.all([reset(token, "brand new secret"), reset(token, "other new secret")]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  test("refuses a made-up token", async () => {
    await createVisitor();
    const res = await reset("f".repeat(64), "brand new secret");
    expect(res.status).toBe(400);
  });

  test.each([
    ["no email", () => forgot("")],
    ["no token", () => reset("", "brand new secret")],
    ["no password", () => reset("abc", "")],
  ])("answers 400 with %s", async (_, send) => {
    expect((await send()).status).toBe(400);
  });

  test("answers 500 when the email cannot be sent", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    const { account } = await createWarden();
    sendMail.mockRejectedValueOnce(new Error("SMTP down"));

    const res = await forgot(account.email);
    expect(res.status).toBe(500);
    expect(res.body.message).toMatch(/couldn't send the email/);
  });
});
