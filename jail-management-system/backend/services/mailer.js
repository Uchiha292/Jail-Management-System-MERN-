// Sends the app's emails (password reset and email confirmation links).
//
// With SMTP_HOST set in .env, mail goes out through that SMTP server. Without
// it (local development), the message is printed to the server console
// instead, so the reset link can be copied from there.
const nodemailer = require("nodemailer");

let transport = null;
const getTransport = () => {
  if (!process.env.SMTP_HOST) return null;
  if (!transport) {
    const port = Number(process.env.SMTP_PORT) || 587;
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465, // 465 is TLS from the start; 587 upgrades with STARTTLS
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
  }
  return transport;
};

const sendMail = async ({ to, subject, text }) => {
  const smtp = getTransport();
  if (!smtp) {
    console.log(`\n[mail not sent: SMTP_HOST is not set]\nTo: ${to}\nSubject: ${subject}\n\n${text}\n`);
    return;
  }
  await smtp.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to,
    subject,
    text,
  });
};

module.exports = { sendMail };
