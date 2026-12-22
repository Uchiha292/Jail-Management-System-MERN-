// Model rules that need no database: schema validation (validateSync), what
// toJSON hides, and the status transitions of transfers and visit requests,
// with the database calls they make mocked.
const mongoose = require("mongoose");
const Warden = require("../../models/Warden");
const Jailer = require("../../models/Jailer");
const Visitor = require("../../models/Visitor");
const Prisoner = require("../../models/Prisoner");
const Cell = require("../../models/Cell");
const Incident = require("../../models/Incident");
const Transfer = require("../../models/Transfer");
const VisitationRequest = require("../../models/VisitationRequest");

const oid = () => new mongoose.Types.ObjectId();

describe("account models never send secrets to clients", () => {
  const secrets = {
    password: "$2a$10$hash",
    passwordResets: [{ hash: "abc", expires: new Date() }],
    sessionVersion: 3,
  };

  test.each([
    ["Warden", () => new Warden({ name: "W", email: "w@x.com", setupSlot: "first-warden", ...secrets })],
    ["Jailer", () => new Jailer({ name: "J", email: "j@x.com", ...secrets })],
    ["Visitor", () => new Visitor({ name: "V", email: "v@x.com", contact: "1", cnic: "2", ...secrets })],
  ])("%s.toJSON drops the password, reset token and session version", (_, make) => {
    const json = make().toJSON();
    expect(json).not.toHaveProperty("password");
    expect(json).not.toHaveProperty("passwordResets");
    expect(json).not.toHaveProperty("sessionVersion");
    expect(json).not.toHaveProperty("setupSlot");
    expect(json.email).toMatch(/@x\.com$/);
  });

  test("emails are stored trimmed and in lower case", () => {
    expect(new Jailer({ email: "  Mixed.Case@Example.COM " }).email).toBe("mixed.case@example.com");
    expect(new Visitor({ email: "A@X.com" }).email).toBe("a@x.com");
    expect(new Warden({ email: "B@X.com" }).email).toBe("b@x.com");
  });

  test("a new jailer is active and on session version 0", () => {
    const jailer = new Jailer({ name: "J", email: "j@x.com", password: "h" });
    expect(jailer.isActive).toBe(true);
    expect(jailer.sessionVersion).toBe(0);
  });
});

describe("schema validation", () => {
  test("a prisoner needs a name, a non-negative age, a crime and a sentence", () => {
    const errors = new Prisoner({ age: -1 }).validateSync().errors;
    expect(Object.keys(errors).sort()).toEqual(["age", "crime", "name", "sentenceDuration"]);
    expect(new Prisoner({ name: "P", age: 30, crime: "Theft", sentenceDuration: "2 years" }).validateSync()).toBeUndefined();
  });

  test("a cell needs a number and a capacity of at least 1", () => {
    expect(Object.keys(new Cell({ capacity: 0 }).validateSync().errors).sort()).toEqual(["capacity", "cellNo"]);
    expect(new Cell({ cellNo: "A1", capacity: 1 }).validateSync()).toBeUndefined();
  });

  test("an incident's severity is Low, Medium or High", () => {
    const base = { prisoner: oid(), description: "Fight" };
    expect(new Incident({ ...base, severity: "Extreme" }).validateSync().errors.severity).toBeDefined();
    expect(new Incident({ ...base, severity: "High" }).validateSync()).toBeUndefined();
  });

  test("a transfer starts Pending and only takes a known status", () => {
    const transfer = new Transfer({ prisoner: oid(), fromFacility: "A", toFacility: "B", transferDate: new Date() });
    expect(transfer.status).toBe("Pending");
    transfer.status = "Lost";
    expect(transfer.validateSync().errors.status).toBeDefined();
  });

  test("a visit request starts Pending", () => {
    const request = new VisitationRequest({ visitorId: oid(), prisonerId: oid(), visitDate: new Date() });
    expect(request.status).toBe("Pending");
    expect(request.validateSync()).toBeUndefined();
  });
});

describe("Transfer.decide", () => {
  test("a pending transfer can be approved or rejected; decisions are final", () => {
    expect(Transfer.NEXT_STATUSES).toEqual({ Pending: ["Approved", "Rejected"], Approved: [], Rejected: [] });
  });

  test("updates only a transfer still Pending, and records the decision date", async () => {
    const id = oid();
    const decided = { _id: id, status: "Approved" };
    const update = jest.spyOn(Transfer, "findOneAndUpdate").mockResolvedValue(decided);

    await expect(Transfer.decide(id, "Approved")).resolves.toBe(decided);

    const [filter, change] = update.mock.calls[0];
    expect(filter).toEqual({ _id: id, status: { $in: ["Pending"] } });
    expect(change.status).toBe("Approved");
    expect(change.decisionDate).toBeInstanceOf(Date);
  });

  test("throws 404 for a transfer that does not exist", async () => {
    jest.spyOn(Transfer, "findOneAndUpdate").mockResolvedValue(null);
    jest.spyOn(Transfer, "findById").mockResolvedValue(null);

    await expect(Transfer.decide(oid(), "Rejected")).rejects.toMatchObject({ status: 404, message: "Transfer not found" });
  });

  test("throws 409 with the transfer as it stands when it was already decided", async () => {
    const current = { _id: oid(), status: "Rejected" };
    jest.spyOn(Transfer, "findOneAndUpdate").mockResolvedValue(null);
    jest.spyOn(Transfer, "findById").mockResolvedValue(current);

    const error = await Transfer.decide(current._id, "Approved").catch((e) => e);
    expect(error).toBeInstanceOf(Transfer.TransferTransitionError);
    expect(error).toMatchObject({ status: 409, message: "This transfer is already Rejected.", transfer: current });
  });
});

describe("VisitationRequest.decide", () => {
  test("startOfToday is midnight UTC today", () => {
    const start = VisitationRequest.startOfToday();
    expect(start.toISOString()).toBe(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
  });

  test("approving also requires the visit date not to have passed", async () => {
    const id = oid();
    const update = jest.spyOn(VisitationRequest, "findOneAndUpdate").mockResolvedValue({ _id: id });

    await VisitationRequest.decide(id, "Approved");

    const [filter, change] = update.mock.calls[0];
    expect(filter).toEqual({
      _id: id,
      status: { $in: ["Pending"] },
      visitDate: { $gte: VisitationRequest.startOfToday() },
    });
    expect(change).toEqual({ status: "Approved" });
  });

  test("denying has no date condition", async () => {
    const id = oid();
    const update = jest.spyOn(VisitationRequest, "findOneAndUpdate").mockResolvedValue({ _id: id });

    await VisitationRequest.decide(id, "Denied");

    expect(update.mock.calls[0][0]).toEqual({ _id: id, status: { $in: ["Pending"] } });
  });

  test("throws 404 for a request that does not exist", async () => {
    jest.spyOn(VisitationRequest, "findOneAndUpdate").mockResolvedValue(null);
    jest.spyOn(VisitationRequest, "findById").mockResolvedValue(null);

    await expect(VisitationRequest.decide(oid(), "Denied")).rejects.toMatchObject({ status: 404 });
  });

  test("throws 409 'already decided' for a request no longer Pending", async () => {
    const current = { _id: oid(), status: "Approved" };
    jest.spyOn(VisitationRequest, "findOneAndUpdate").mockResolvedValue(null);
    jest.spyOn(VisitationRequest, "findById").mockResolvedValue(current);

    await expect(VisitationRequest.decide(current._id, "Denied")).rejects.toMatchObject({
      status: 409,
      message: "This request is already Approved.",
      request: current,
    });
  });

  test("throws 409 'date has passed' for a pending request whose visit day is over", async () => {
    const current = { _id: oid(), status: "Pending" };
    jest.spyOn(VisitationRequest, "findOneAndUpdate").mockResolvedValue(null);
    jest.spyOn(VisitationRequest, "findById").mockResolvedValue(current);

    await expect(VisitationRequest.decide(current._id, "Approved")).rejects.toMatchObject({
      status: 409,
      message: "The visit date has passed, so this request can only be denied.",
    });
  });
});

describe("serverError and inputProblem (services/serverError.js)", () => {
  const { serverError, inputProblem } = require("../../services/serverError");

  test("serverError logs the error and sends only a message", () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
    const error = new Error("driver detail");
    serverError(res, error, "Could not load");
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ message: "Could not load" });
    expect(console.error).toHaveBeenCalledWith("Could not load", error);
  });

  test("inputProblem keeps the schema's messages and names fields it could not read", () => {
    const bad = new Prisoner({ name: "A", age: 2.5, crime: "B", sentenceMonths: "lots" }).validateSync();
    const message = inputProblem(bad);
    expect(message).toContain("Age must be a whole number.");
    expect(message).toContain("The sentenceMonths is not valid.");
    expect(message).not.toMatch(/Cast to|lots|Prisoner/);
  });

  test("inputProblem of a bad ID", () => {
    const error = new mongoose.Error.CastError("ObjectId", "nope", "_id");
    expect(inputProblem(error)).toBe("The ID is not valid.");
  });
});
