// authMiddleware with the account models mocked: no database.
jest.mock("../../models/Warden", () => ({ findById: jest.fn() }));
jest.mock("../../models/Jailer", () => ({ findById: jest.fn() }));
jest.mock("../../models/Visitor", () => ({ findById: jest.fn() }));

const jwt = require("jsonwebtoken");
const Warden = require("../../models/Warden");
const Jailer = require("../../models/Jailer");
const Visitor = require("../../models/Visitor");
const {
  ROLES,
  STAFF,
  signToken,
  authenticate,
  optionalAuthenticate,
  authorize,
  requireRole,
} = require("../../middleware/authMiddleware");

const SECRET = "unit-test-secret";
const ID = "64b7f0c2a1b2c3d4e5f60718";

beforeAll(() => {
  process.env.JWT_SECRET = SECRET;
});

// findById(...).select(...) resolving to `account`
const returns = (account) => ({ select: jest.fn().mockResolvedValue(account) });

const fakeRes = () => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
};

const bearer = (token) => ({ headers: { authorization: `Bearer ${token}` } });

const run = async (middleware, req) => {
  const res = fakeRes();
  const next = jest.fn();
  await middleware(req, res, next);
  return { res, next };
};

describe("signToken", () => {
  test("carries id, email, role and session version, and expires in an hour", () => {
    const token = signToken({ _id: ID, email: "w@x.com", sessionVersion: 3 }, ROLES.WARDEN);
    const payload = jwt.verify(token, SECRET);
    expect(payload).toMatchObject({ id: ID, email: "w@x.com", role: "warden", sv: 3 });
    expect(payload.exp - payload.iat).toBe(60 * 60);
  });

  test("uses session version 0 for accounts without one", () => {
    const payload = jwt.decode(signToken({ _id: ID, email: "v@x.com" }, ROLES.VISITOR));
    expect(payload.sv).toBe(0);
  });
});

describe("authenticate", () => {
  test.each([
    ["no header", { headers: {} }],
    ["another scheme", { headers: { authorization: "Basic abc" } }],
    ["Bearer without a token", { headers: { authorization: "Bearer" } }],
  ])("answers 401 for %s", async (_, req) => {
    const { res, next } = await run(authenticate, req);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ message: "Authentication required" });
    expect(next).not.toHaveBeenCalled();
  });

  test("answers 401 for a token signed with another secret", async () => {
    const token = jwt.sign({ id: ID, role: "warden" }, "another-secret");
    const { res, next } = await run(authenticate, bearer(token));
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ message: "Invalid or expired token" });
    expect(next).not.toHaveBeenCalled();
  });

  test("answers 401 for an expired token", async () => {
    const token = jwt.sign({ id: ID, role: "warden", exp: Math.floor(Date.now() / 1000) - 10 }, SECRET);
    const { res } = await run(authenticate, bearer(token));
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ message: "Invalid or expired token" });
  });

  test("answers 401 for a token with an unknown role", async () => {
    const token = jwt.sign({ id: ID, role: "admin" }, SECRET);
    const { res } = await run(authenticate, bearer(token));
    expect(res.status).toHaveBeenCalledWith(401);
  });

  test("answers 401 when the account no longer exists", async () => {
    Visitor.findById.mockReturnValue(returns(null));
    const { res, next } = await run(authenticate, bearer(signToken({ _id: ID, email: "v@x.com" }, "visitor")));
    expect(Visitor.findById).toHaveBeenCalledWith(ID);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ message: "Account no longer exists" });
    expect(next).not.toHaveBeenCalled();
  });

  test("answers 401 SESSION_ENDED when the password changed after the token was issued", async () => {
    Warden.findById.mockReturnValue(returns({ _id: ID, sessionVersion: 2 }));
    const token = signToken({ _id: ID, email: "w@x.com", sessionVersion: 1 }, "warden");
    const { res, next } = await run(authenticate, bearer(token));
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: "SESSION_ENDED" }));
    expect(next).not.toHaveBeenCalled();
  });

  test("treats a token without a session version as version 0", async () => {
    Warden.findById.mockReturnValue(returns({ _id: ID })); // account from before the field existed
    const token = jwt.sign({ id: ID, email: "w@x.com", role: "warden" }, SECRET);
    const { next } = await run(authenticate, bearer(token));
    expect(next).toHaveBeenCalled();
  });

  test("answers 401 ACCOUNT_DEACTIVATED for a deactivated jailer", async () => {
    Jailer.findById.mockReturnValue(returns({ _id: ID, isActive: false, sessionVersion: 0 }));
    const { res, next } = await run(authenticate, bearer(signToken({ _id: ID, email: "j@x.com" }, "jailer")));
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: "ACCOUNT_DEACTIVATED" }));
    expect(next).not.toHaveBeenCalled();
  });

  test("answers 500 when the account cannot be loaded", async () => {
    Jailer.findById.mockReturnValue({ select: jest.fn().mockRejectedValue(new Error("db down")) });
    const { res, next } = await run(authenticate, bearer(signToken({ _id: ID, email: "j@x.com" }, "jailer")));
    expect(res.status).toHaveBeenCalledWith(500);
    expect(next).not.toHaveBeenCalled();
  });

  test("sets req.user and calls next for a valid token", async () => {
    Jailer.findById.mockReturnValue(returns({ _id: ID, isActive: true, sessionVersion: 4 }));
    const req = bearer(signToken({ _id: ID, email: "j@x.com", sessionVersion: 4 }, "jailer"));
    const { res, next } = await run(authenticate, req);
    expect(next).toHaveBeenCalledWith();
    expect(res.status).not.toHaveBeenCalled();
    expect(req.user).toEqual({ id: ID, email: "j@x.com", role: "jailer" });
  });
});

describe("optionalAuthenticate", () => {
  test("lets a request without a header through, with no user", async () => {
    const req = { headers: {} };
    const { next } = await run(optionalAuthenticate, req);
    expect(next).toHaveBeenCalled();
    expect(req.user).toBeUndefined();
  });

  test("still rejects a bad token when a header is sent", async () => {
    const { res, next } = await run(optionalAuthenticate, bearer("not-a-jwt"));
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });
});

describe("authorize", () => {
  test("lets an allowed role through", async () => {
    const { next } = await run(authorize(...STAFF), { user: { role: "jailer" } });
    expect(next).toHaveBeenCalled();
  });

  test("answers 403 for any other role", async () => {
    const { res, next } = await run(authorize(ROLES.WARDEN), { user: { role: "jailer" } });
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  test("answers 403 when nobody is signed in", async () => {
    const { res } = await run(authorize(ROLES.WARDEN), {});
    expect(res.status).toHaveBeenCalledWith(403);
  });
});

test("requireRole is authenticate followed by authorize", () => {
  const chain = requireRole(ROLES.WARDEN);
  expect(chain).toHaveLength(2);
  expect(chain[0]).toBe(authenticate);
});
