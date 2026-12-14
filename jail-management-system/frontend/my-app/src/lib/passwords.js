// Matches the backend's rule (backend/services/passwordRules.js), which also
// refuses common passwords and the email address and has the final say.
export const MIN_PASSWORD_LENGTH = 8;
export const PASSWORD_HINT = `At least ${MIN_PASSWORD_LENGTH} characters. A few unrelated words make a strong one.`;
