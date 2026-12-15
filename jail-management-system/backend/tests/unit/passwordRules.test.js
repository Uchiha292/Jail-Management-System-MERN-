const { passwordProblem, MIN_LENGTH } = require("../../services/passwordRules");

describe("passwordProblem", () => {
  test("accepts a reasonable password", () => {
    expect(passwordProblem("correct horse battery")).toBeNull();
    expect(passwordProblem("Xk9#mq2!")).toBeNull();
  });

  test.each([undefined, null, "", 12345678, {}])("asks for a password when given %p", (value) => {
    expect(passwordProblem(value)).toBe("Enter a password.");
  });

  test(`requires at least ${MIN_LENGTH} characters`, () => {
    expect(MIN_LENGTH).toBe(8);
    expect(passwordProblem("a1b2c3d")).toMatch(/at least 8 characters/);
    expect(passwordProblem("a1b2c3d4")).toBeNull();
  });

  test("rejects passwords longer than bcrypt's 72 bytes", () => {
    expect(passwordProblem("a".repeat(71) + "b")).toBeNull();
    expect(passwordProblem("a".repeat(72) + "b")).toMatch(/too long/);
  });

  test("counts bytes, not characters, against the 72-byte limit", () => {
    // "é" is 2 bytes in UTF-8: 37 of them are 74 bytes but only 37 characters.
    const accented = "é".repeat(37);
    expect(accented.length).toBeLessThan(72);
    expect(passwordProblem(accented)).toMatch(/too long/);
  });

  test.each(["password", "PASSWORD123", "12345678", "Qwertyuiop", "pakistan123"])(
    "rejects the common password %p, whatever the letter case",
    (common) => {
      expect(passwordProblem(common)).toMatch(/too easy to guess/);
    }
  );

  test("rejects one character repeated", () => {
    expect(passwordProblem("aaaaaaaa")).toMatch(/too easy to guess/);
    expect(passwordProblem("zzzzzzzzzzzz")).toMatch(/too easy to guess/);
    expect(passwordProblem("aaaaaaab")).toBeNull();
  });

  test("rejects the email address or its local part", () => {
    const email = "  Jane.Doe@Example.com ";
    expect(passwordProblem("jane.doe@example.com", { email })).toMatch(/email address/);
    expect(passwordProblem("JANE.DOE", { email })).toMatch(/email address/);
    expect(passwordProblem("jane.doe1", { email })).toBeNull();
  });

  test("ignores a missing or non-string email", () => {
    expect(passwordProblem("jane.doe", {})).toBeNull();
    expect(passwordProblem("jane.doe", { email: 42 })).toBeNull();
  });
});
