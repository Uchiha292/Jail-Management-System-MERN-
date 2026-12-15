// Two kinds of tests:
// - unit (tests/unit): one module at a time, its database models and other
//   dependencies replaced by mocks. No MongoDB, no network. Fast.
// - e2e (tests/e2e): real HTTP requests to the whole Express app (app.js)
//   through supertest, against a throwaway MongoDB that mongodb-memory-server
//   starts for the run. Only email and Google's token check are faked.
//
// npm test runs both; npm run test:unit / npm run test:e2e run one kind.
module.exports = {
  projects: [
    {
      displayName: "unit",
      testEnvironment: "node",
      testMatch: ["<rootDir>/tests/unit/**/*.test.js"],
      clearMocks: true,
      restoreMocks: true,
    },
    {
      displayName: "e2e",
      testEnvironment: "node",
      testMatch: ["<rootDir>/tests/e2e/**/*.test.js"],
      globalSetup: "<rootDir>/tests/e2e/globalSetup.js",
      globalTeardown: "<rootDir>/tests/e2e/globalTeardown.js",
      setupFilesAfterEnv: ["<rootDir>/tests/e2e/setup.js"],
      clearMocks: true,
      restoreMocks: true,
    },
  ],
};
