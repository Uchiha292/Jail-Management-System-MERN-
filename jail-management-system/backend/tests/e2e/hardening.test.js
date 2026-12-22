// What every endpoint does with requests it can't serve: failures that say
// nothing about the server, security headers, bodies that are not JSON or
// too large, dates in loose formats, and text that is not text or too long.
jest.mock("../../services/mailer", () => ({ sendMail: jest.fn().mockResolvedValue(undefined) }));

const Prisoner = require("../../models/Prisoner");
const Guideline = require("../../models/Guideline");
const Jailer = require("../../models/Jailer");
const Cell = require("../../models/Cell");
const Incident = require("../../models/Incident");
const Transfer = require("../../models/Transfer");
const VisitationRequest = require("../../models/VisitationRequest");
const { api, createWarden, createJailer, createVisitor, dayFromToday } = require("./helpers");

// What a database failure might say: none of it may reach the client.
const SECRET = "E11000 duplicate key error collection: jms.prisoners index: secret_idx dup key";

const newPrisoner = () => Prisoner.create({ name: "Jane Roe", age: 40, crime: "Fraud", sentenceMonths: 36 });

describe("a failure on the server", () => {
  beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => {}));

  test.each([
    ["the prisoner list", Prisoner, "aggregate", "get", "/api/prisoners"],
    ["the guideline list", Guideline, "countDocuments", "get", "/api/guidelines"],
    ["the jailer list", Jailer, "countDocuments", "get", "/api/jailer"],
    ["the cell list", Cell, "countDocuments", "get", "/api/cells"],
    ["the incident list", Incident, "countDocuments", "get", "/api/incidents"],
    ["the transfer history", Transfer, "countDocuments", "get", "/api/transfer/history"],
    ["the visit queue", VisitationRequest, "countDocuments", "get", "/api/visitation-requests"],
    ["the age report", Prisoner, "aggregate", "get", "/api/warden-report/prisoner-demographics"],
  ])("in %s answers 500 with a message and nothing else", async (_, Model, method, verb, path) => {
    const { auth } = await createWarden();
    jest.spyOn(Model, method).mockRejectedValue(new Error(SECRET));

    const res = await api()[verb](path).set(auth);

    expect(res.status).toBe(500);
    expect(Object.keys(res.body)).toEqual(["message"]);
    expect(JSON.stringify(res.body)).not.toMatch(/E11000|secret_idx|jms\./);
    // Logged for whoever runs the server
    expect(console.error).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ message: SECRET }));
  });

  test("while saving answers 500 with a message and nothing else", async () => {
    const { auth } = await createJailer();
    jest.spyOn(Prisoner.prototype, "save").mockRejectedValue(new Error(SECRET));
    const res = await api().post("/api/prisoners/add").set(auth).send({ name: "A", age: 30, crime: "B", sentenceMonths: 12 });
    expect(res.status).toBe(500);
    expect(Object.keys(res.body)).toEqual(["message"]);
  });

  test("while logging in answers 500 with a message and nothing else", async () => {
    jest.spyOn(Jailer, "findOne").mockRejectedValue(new Error(SECRET));
    const res = await api().post("/api/auth/login").send({ email: "a@test.com", password: "whatever password" });
    expect(res.status).toBe(500);
    expect(Object.keys(res.body)).toEqual(["message"]);
  });
});

describe("a value the database cannot read", () => {
  test("is named, without repeating the value or the model", async () => {
    const { auth } = await createJailer();
    const prisoner = await newPrisoner();
    const res = await api().post("/api/incidents/add").set(auth).send({ prisoner: prisoner._id, description: "Fight", severity: { $ne: "Low" } });
    expect(res.status).toBe(400);
    expect(res.body.message).not.toMatch(/Cast to|\$ne|Incident/);
  });
});

describe("every response", () => {
  test("carries security headers and does not name the framework", async () => {
    const res = await api().get("/api/guidelines");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(res.headers["strict-transport-security"]).toMatch(/max-age=/);
    expect(res.headers["content-security-policy"]).toMatch(/default-src 'self'/);
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });
});

describe("a request body", () => {
  test("that is not JSON answers 400 in JSON", async () => {
    const res = await api().post("/api/auth/login").set("Content-Type", "application/json").send('{"email": ');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: "The request body is not valid JSON." });
  });

  test("over 20 KB answers 413", async () => {
    const { auth } = await createWarden();
    const res = await api().post("/api/guidelines").set(auth).send({ title: "Big", description: "x".repeat(25 * 1024) });
    expect(res.status).toBe(413);
    expect(res.body).toEqual({ message: "The request is too large." });
    expect(await Guideline.countDocuments()).toBe(0);
  });
});

test("an address under /api that is no endpoint answers 404 in JSON", async () => {
  const res = await api().get("/api/no-such-thing");
  expect(res.status).toBe(404);
  expect(res.body).toEqual({ message: "There is no such endpoint." });
});

test("a page number past what MongoDB can skip answers 400, not 500", async () => {
  const { auth } = await createJailer();
  for (const page of ["1e18", "9007199254740993", "100001"]) {
    const res = await api().get(`/api/prisoners?page=${page}`).set(auth);
    expect(res.status).toBe(400);
  }
});

describe("dates", () => {
  // Formats new Date() would read, some of them differently depending on
  // the server's time zone
  const LOOSE = [0, 1767225600000, "01/05/2027", "Jan 5 2027", "2027-1-5", "2027-02-30", "2027-01-05T00:30:00+05:00", ["2027-01-05"], { $gt: "" }];

  test.each(LOOSE)("a visit date of %p is refused", async (visitDate) => {
    const visitor = await createVisitor();
    const prisoner = await newPrisoner();
    const res = await api().post("/api/visitation-request/request").set(visitor.auth).send({ prisonerId: prisoner._id, visitDate });
    expect(res.status).toBe(400);
    expect(await VisitationRequest.countDocuments()).toBe(0);
  });

  test.each(LOOSE)("a transfer date of %p is refused", async (transferDate) => {
    const { auth } = await createJailer();
    const prisoner = await newPrisoner();
    const res = await api().post("/api/transfer").set(auth).send({ prisonerId: prisoner._id, fromFacility: "Adiala", toFacility: "Kot Lakhpat", transferDate });
    expect(res.status).toBe(400);
  });

  test.each(LOOSE)("an admission date of %p is refused", async (admittedOn) => {
    const { auth } = await createJailer();
    const res = await api().post("/api/prisoners/add").set(auth).send({ name: "A", age: 30, crime: "B", sentenceMonths: 12, admittedOn });
    expect(res.status).toBe(400);
    expect(await Prisoner.countDocuments()).toBe(0);
  });

  test("a day, or a day and a UTC time, is kept as midnight UTC of that day", async () => {
    const { auth } = await createJailer();
    const prisoner = await newPrisoner();
    const day = dayFromToday(5);
    const res = await api().post("/api/transfer").set(auth).send({ prisonerId: prisoner._id, fromFacility: "Adiala", toFacility: "Kot Lakhpat", transferDate: `${day}T23:59:00.000Z` });
    expect(res.status).toBe(201);
    expect(new Date(res.body.transfer.transferDate).toISOString()).toBe(`${day}T00:00:00.000Z`);

    const added = await api().post("/api/prisoners/add").set(auth).send({ name: "A", age: 30, crime: "B", sentenceMonths: 12, admittedOn: "2025-01-31" });
    expect(added.status).toBe(201);
    expect(added.body.prisoner.admittedOn).toBe("2025-01-31T00:00:00.000Z");
  });
});

describe("text fields", () => {
  const long = (n) => "x".repeat(n + 1);

  // [what, who sends it, method, path, a body that works, the field, its limit]
  const cases = [
    ["a prisoner's name", "jailer", "post", "/api/prisoners/add", { name: "A", age: 30, crime: "B", sentenceMonths: 12 }, "name", 100],
    ["a prisoner's crime", "jailer", "post", "/api/prisoners/add", { name: "A", age: 30, crime: "B", sentenceMonths: 12 }, "crime", 200],
    ["a guideline's title", "warden", "post", "/api/guidelines", { title: "T", description: "D" }, "title", 200],
    ["a guideline's description", "warden", "post", "/api/guidelines", { title: "T", description: "D" }, "description", 5000],
    ["a cell number", "jailer", "post", "/api/cells/add", { cellNo: "Z-1", capacity: 2 }, "cellNo", 20],
    ["a jailer's name", "warden", "post", "/api/jailer/add", { name: "J", email: "new.jailer@test.com", password: "a long password" }, "name", 100],
    ["a warden's name", "warden", "post", "/api/warden/add", { name: "W", email: "new.warden@test.com", password: "a long password" }, "name", 100],
    ["a visitor's name", null, "post", "/api/visitors/register", { name: "V", email: "new.visitor@test.com", contact: "03001234567", cnic: "35202-1234567-1", password: "a long password", confirmPassword: "a long password" }, "name", 100],
  ];

  const send = async (who, method, path, body) => {
    const headers = who === "warden" ? (await createWarden()).auth : who === "jailer" ? (await createJailer()).auth : {};
    return api()[method](path).set(headers).send(body);
  };

  test.each(cases)("%s must be text", async (_, who, method, path, body, field) => {
    for (const value of [{ $gt: "" }, ["a", "b"], 42]) {
      const res = await send(who, method, path, { ...body, [field]: value });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/must be text/);
    }
  });

  test.each(cases)("%s has a length limit", async (_, who, method, path, body, field, max) => {
    const tooLong = await send(who, method, path, { ...body, [field]: long(max) });
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.message).toMatch(new RegExp(`at most ${max} characters`));

    const atLimit = await send(who, method, path, { ...body, [field]: "y".repeat(max) });
    expect(atLimit.status).toBe(201);
  });

  test("an incident's description and a transfer's facilities are checked too", async () => {
    const { auth } = await createJailer();
    const prisoner = await newPrisoner();
    const incident = (description) => api().post("/api/incidents/add").set(auth).send({ prisoner: prisoner._id, description, severity: "Low" });
    expect((await incident(["a"])).status).toBe(400);
    expect((await incident(long(5000))).status).toBe(400);
    expect((await incident("  Fight in the yard  ")).body.description).toBe("Fight in the yard");

    const transfer = (fromFacility) => api().post("/api/transfer").set(auth).send({ prisonerId: prisoner._id, fromFacility, toFacility: "Kot Lakhpat", transferDate: dayFromToday(3) });
    expect((await transfer({ a: 1 })).status).toBe(400);
    expect((await transfer(long(120))).status).toBe(400);
    expect((await transfer("Adiala")).status).toBe(201);
  });

  test("an update checks the text it is sent and keeps what it is not", async () => {
    const { auth } = await createJailer();
    const prisoner = await newPrisoner();
    const update = (body) => api().put(`/api/prisoners/${prisoner._id}`).set(auth).send(body);
    expect((await update({ name: { $set: "x" } })).status).toBe(400);
    expect((await update({ crime: long(200) })).status).toBe(400);
    expect((await update({ name: "   " })).status).toBe(400);
    const ok = await update({ crime: "  Forgery " });
    expect(ok.status).toBe(200);
    expect(ok.body.prisoner).toMatchObject({ name: "Jane Roe", crime: "Forgery" });
  });

  test("the schemas refuse over-long text however it arrives", async () => {
    await expect(Guideline.create({ title: long(200), description: "D" })).rejects.toThrow(/maximum allowed length/);
  });
});
