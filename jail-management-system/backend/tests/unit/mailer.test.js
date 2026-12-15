// The mailer caches its SMTP connection in the module, so every test loads a
// fresh copy of it with the environment that test sets up.
jest.mock("nodemailer", () => ({ createTransport: jest.fn() }));

const SMTP_VARS = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "MAIL_FROM"];
const saved = {};

beforeEach(() => {
  for (const key of SMTP_VARS) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of SMTP_VARS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

// A fresh mailer, and the nodemailer mock it uses.
const load = () => {
  let mailer;
  let nodemailer;
  jest.isolateModules(() => {
    nodemailer = require("nodemailer");
    mailer = require("../../services/mailer");
  });
  const sendMail = jest.fn().mockResolvedValue({});
  nodemailer.createTransport.mockReturnValue({ sendMail });
  return { ...mailer, createTransport: nodemailer.createTransport, smtpSend: sendMail };
};

const message = { to: "a@x.com", subject: "Reset", text: "Open this link" };

test("without SMTP_HOST, prints the email to the console instead of sending it", async () => {
  const log = jest.spyOn(console, "log").mockImplementation(() => {});
  const { sendMail, createTransport } = load();

  await sendMail(message);

  expect(createTransport).not.toHaveBeenCalled();
  const printed = log.mock.calls.flat().join("\n");
  expect(printed).toContain("SMTP_HOST is not set");
  expect(printed).toContain("To: a@x.com");
  expect(printed).toContain("Open this link");
});

test("with SMTP_HOST, sends through SMTP on port 587 with STARTTLS by default", async () => {
  process.env.SMTP_HOST = "smtp.example.com";
  process.env.SMTP_USER = "mailer@example.com";
  process.env.SMTP_PASS = "secret";
  const { sendMail, createTransport, smtpSend } = load();

  await sendMail(message);

  expect(createTransport).toHaveBeenCalledWith({
    host: "smtp.example.com",
    port: 587,
    secure: false,
    auth: { user: "mailer@example.com", pass: "secret" },
  });
  expect(smtpSend).toHaveBeenCalledWith({ from: "mailer@example.com", ...message });
});

test("port 465 uses TLS from the start, and MAIL_FROM is the sender when set", async () => {
  process.env.SMTP_HOST = "smtp.example.com";
  process.env.SMTP_PORT = "465";
  process.env.MAIL_FROM = "Jail Management <no-reply@example.com>";
  const { sendMail, createTransport, smtpSend } = load();

  await sendMail(message);

  expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ port: 465, secure: true, auth: undefined }));
  expect(smtpSend).toHaveBeenCalledWith(expect.objectContaining({ from: "Jail Management <no-reply@example.com>" }));
});

test("opens one SMTP connection and reuses it", async () => {
  process.env.SMTP_HOST = "smtp.example.com";
  const { sendMail, createTransport, smtpSend } = load();

  await sendMail(message);
  await sendMail(message);

  expect(createTransport).toHaveBeenCalledTimes(1);
  expect(smtpSend).toHaveBeenCalledTimes(2);
});

test("passes SMTP failures on to the caller", async () => {
  process.env.SMTP_HOST = "smtp.example.com";
  const { sendMail, smtpSend } = load();
  smtpSend.mockRejectedValue(new Error("connection refused"));

  await expect(sendMail(message)).rejects.toThrow("connection refused");
});
