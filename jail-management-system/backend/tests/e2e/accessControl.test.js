// Who may call what: every protected route, asked by nobody, a visitor, a
// jailer and a warden. Only the answer to the permission check matters here
// (401/403 or not), so the IDs in the URLs need not exist.
const { api, createWarden, createJailer, createVisitor } = require("./helpers");

const ID = "64b7f0c2a1b2c3d4e5f60718";

// [method, path, roles allowed]
const W = ["warden"];
const STAFF = ["warden", "jailer"];
const VISITOR = ["visitor"];
const ROUTES = [
  ["get", "/api/prisoners", STAFF],
  ["post", "/api/prisoners/add", STAFF],
  ["get", "/api/prisoners/lookup?q=someone", [...VISITOR, ...STAFF]],
  ["get", `/api/prisoners/${ID}`, STAFF],
  ["put", `/api/prisoners/${ID}`, STAFF],
  ["delete", `/api/prisoners/${ID}`, W],
  ["get", "/api/cells", STAFF],
  ["post", "/api/cells/add", STAFF],
  ["put", "/api/cells/add-prisoner", STAFF],
  ["put", "/api/cells/remove-prisoner", STAFF],
  ["put", `/api/cells/${ID}`, STAFF],
  ["delete", `/api/cells/${ID}`, STAFF],
  ["get", "/api/incidents", STAFF],
  ["post", "/api/incidents/add", STAFF],
  ["put", `/api/incidents/${ID}`, STAFF],
  ["delete", `/api/incidents/${ID}`, STAFF],
  ["post", "/api/transfer", STAFF],
  ["get", "/api/transfer/history", STAFF],
  ["get", "/api/transfer/facilities", STAFF],
  ["get", `/api/transfer/history/${ID}`, STAFF],
  ["get", "/api/transfer/unapproved-transfers", STAFF],
  ["put", `/api/transfer/unapproved-transfers/approve/${ID}`, W],
  ["put", `/api/transfer/unapproved-transfers/reject/${ID}`, W],
  ["post", "/api/guidelines", W],
  ["put", `/api/guidelines/${ID}`, W],
  ["delete", `/api/guidelines/${ID}`, W],
  ["post", "/api/jailer/add", W],
  ["get", "/api/jailer", W],
  ["put", `/api/jailer/${ID}`, W],
  ["patch", `/api/jailer/${ID}/deactivate`, W],
  ["patch", `/api/jailer/${ID}/activate`, W],
  ["get", "/api/warden-report/incident-frequency", W],
  ["get", "/api/warden-report/prisoner-demographics", W],
  ["get", "/api/warden-report/incidents-by-month", W],
  ["get", "/api/dashboard", STAFF],
  ["get", "/api/visitors", STAFF],
  ["get", "/api/visitors/me", VISITOR],
  ["get", `/api/visitors/${ID}`, STAFF],
  ["post", "/api/visitation-request/request", VISITOR],
  ["get", "/api/visitation-request/requests", STAFF],
  ["get", `/api/visitation-request/requests/${ID}`, STAFF],
  ["put", `/api/visitation-request/requests/${ID}`, STAFF],
  ["delete", `/api/visitation-request/requests/${ID}`, W],
  ["get", "/api/audit-log", W],
  ["post", `/api/audit-log/${ID}/restore`, W],
  ["get", "/api/visitation-requests", STAFF],
  ["put", "/api/visitation-requests/approve", STAFF],
  ["put", "/api/visitation-requests/deny", STAFF],
];

let tokens;
beforeEach(async () => {
  // setup.js empties the database after every test, so the accounts are made again
  const [warden, jailer, visitor] = await Promise.all([createWarden(), createJailer(), createVisitor()]);
  tokens = { warden: warden.auth, jailer: jailer.auth, visitor: visitor.auth };
});

describe.each(ROUTES)("%s %s", (method, path, allowed) => {
  test("needs a login", async () => {
    const res = await api()[method](path).send({});
    expect(res.status).toBe(401);
  });

  test.each(["visitor", "jailer", "warden"])("as %s", async (role) => {
    const res = await api()[method](path).set(tokens[role]).send({});
    if (allowed.includes(role)) {
      expect([401, 403]).not.toContain(res.status);
    } else {
      expect(res.status).toBe(403);
    }
  });
});

describe("public routes", () => {
  test.each([
    ["/", /Server is running/],
    ["/privacy-policy", /Privacy Policy/],
    ["/terms-of-service", /Terms of Service/],
  ])("GET %s", async (path, text) => {
    const res = await api().get(path);
    expect(res.status).toBe(200);
    expect(res.text).toMatch(text);
  });

  test("guidelines can be read without logging in", async () => {
    expect((await api().get("/api/guidelines")).status).toBe(200);
  });

  test("a token that is not a JWT is refused", async () => {
    const res = await api().get("/api/prisoners").set("Authorization", "Bearer nonsense");
    expect(res.status).toBe(401);
  });
});

describe("CORS", () => {
  test("allows the configured frontend origin and no other", async () => {
    const allowed = await api().get("/").set("Origin", "http://localhost:5173");
    expect(allowed.headers["access-control-allow-origin"]).toBe("http://localhost:5173");

    const other = await api().get("/").set("Origin", "https://evil.example.com");
    expect(other.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
