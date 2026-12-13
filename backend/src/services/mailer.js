/**
 * Mailer service.
 *
 * SMTP delivery via nodemailer when SMTP_HOST/SMTP_USER/SMTP_PASS are set.
 * Without them (DEV=1) the "email" is printed to the backend console — the
 * 6-digit OTP or reset link is visible in the terminal running the server.
 */

const nodemailer = require('nodemailer');

const smtpConfigured = () =>
  Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

let transporter = null;
if (smtpConfigured()) {
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === '1',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
}

async function sendMail({ to, subject, text }) {
  if (transporter) {
    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to,
      subject,
      text,
    });
    return { delivered: true };
  }
  console.log('──────────────────────────────────────────');
  console.log(`[mail:DEV] to: ${to}`);
  console.log(`[mail:DEV] subject: ${subject}`);
  console.log(text);
  console.log('──────────────────────────────────────────');
  return { delivered: false };
}

function otpEmail(code) {
  return {
    subject: 'NEXORA — your verification code',
    text:
      `Your NEXORA verification code is ${code}.\n` +
      `It expires in 10 minutes. If you did not request it, ignore this email.`,
  };
}

function resetEmail(token) {
  return {
    subject: 'NEXORA — reset your password',
    text:
      `Reset your NEXORA password with this link (valid 30 minutes):\n` +
      `${process.env.APP_URL || 'http://localhost:5174'}/reset-password?token=${token}\n` +
      `If you did not request it, ignore this email.`,
  };
}

module.exports = { sendMail, otpEmail, resetEmail, smtpConfigured };
