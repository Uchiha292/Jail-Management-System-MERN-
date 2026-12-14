// What a new password must be, wherever one is set: visitor sign-up, adding
// a warden or jailer, changing a jailer's password, and password reset.
// Existing passwords are not checked at login, so older, shorter ones keep
// working until they are changed.
//
// The rules follow current advice (NIST SP 800-63B): long enough, not one of
// the passwords everyone tries first, not the email. No "one capital, one
// symbol" rules: they make passwords harder to remember, not to guess.

const MIN_LENGTH = 8;
// bcrypt only uses the first 72 bytes; a longer password would be cut off
// without anyone noticing.
const MAX_BYTES = 72;

// The most common passwords of 8 characters or more in public breach lists.
const COMMON = new Set([
  "password", "password1", "password12", "password123", "password1234",
  "12345678", "123456789", "1234567890", "123123123", "11111111", "00000000",
  "87654321", "qwertyui", "qwerty123", "qwertyuiop", "1q2w3e4r", "1qaz2wsx",
  "iloveyou", "sunshine", "princess", "football", "baseball", "superman",
  "welcome1", "letmein1", "abc12345", "abcd1234", "admin123", "trustno1",
  "zaq12wsx", "pakistan", "pakistan1", "pakistan123", "changeme",
]);

// Why `password` can't be used, or null if it can.
const passwordProblem = (password, { email } = {}) => {
  if (typeof password !== "string" || password.length === 0) return "Enter a password.";
  if (password.length < MIN_LENGTH) return `Use at least ${MIN_LENGTH} characters for the password.`;
  if (Buffer.byteLength(password, "utf8") > MAX_BYTES) return "That password is too long. Use a shorter one (72 characters at most, fewer with accented letters).";
  const lower = password.toLowerCase();
  if (COMMON.has(lower) || /^(.)\1+$/.test(password)) return "That password is too easy to guess. Choose another.";
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (normalizedEmail && (lower === normalizedEmail || lower === normalizedEmail.split("@")[0])) {
    return "Don't use your email address as the password.";
  }
  return null;
};

module.exports = { passwordProblem, MIN_LENGTH };
