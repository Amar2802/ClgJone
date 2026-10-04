import nodemailer from "nodemailer";
import logger from "./logger.js";

const sendEmail = async ({ to, subject, text, html }) => {
  const host = process.env.SMTP_HOST;
  const port = process.env.SMTP_PORT || 587;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || `"ClgJone Support" <noreply@clgjone.edu>`;

  // Fallback: If no SMTP credentials are configured, log to the terminal console
  if (!host || !user || !pass) {
    logger.info("---------------- SMTP EMAIL FALLBACK ----------------");
    logger.info(`To: ${to}`);
    logger.info(`Subject: ${subject}`);
    logger.info(`Content: ${text}`);
    logger.info("-----------------------------------------------------");
    return { mock: true, message: "Email logged to console (no SMTP config)" };
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port: Number(port),
      secure: Number(port) === 465,
      auth: {
        user,
        pass,
      },
    });

    const info = await transporter.sendMail({
      from,
      to,
      subject,
      text,
      html,
    });

    logger.info(`Email sent successfully: ${info.messageId}`);
    return info;
  } catch (error) {
    logger.error(`Error sending email to ${to}: ${error.message}`);
    // Return mock success so the local development doesn't crash on invalid credentials
    logger.info("---------------- SMTP EMAIL FALLBACK (ERROR FALLBACK) ----------------");
    logger.info(`To: ${to}`);
    logger.info(`Subject: [FAILED SMTP] ${subject}`);
    logger.info(`Content: ${text}`);
    logger.info("-----------------------------------------------------");
    return { mock: true, error: error.message };
  }
};

export default sendEmail;
