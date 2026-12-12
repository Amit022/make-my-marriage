import nodemailer from "nodemailer";

export function appUrl() {
  const url = new URL(process.env.APP_BASE_URL ?? "http://127.0.0.1:5173");
  const isLoopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLoopback && process.env.NODE_ENV !== "production")) {
    throw new Error("APP_BASE_URL must use HTTPS outside local development.");
  }
  return url;
}

export function authMailSettings() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, AUTH_EMAIL_FROM } = process.env;
  if (!SMTP_HOST || !AUTH_EMAIL_FROM || Boolean(SMTP_USER) !== Boolean(SMTP_PASSWORD)) return null;
  return {
    host: SMTP_HOST,
    port: Number(SMTP_PORT ?? 587),
    from: AUTH_EMAIL_FROM,
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASSWORD } : undefined,
  };
}

export function authMailer() {
  const settings = authMailSettings();
  if (!settings) return null;

  const { host, port, from, auth } = settings;
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: !["localhost", "127.0.0.1", "::1"].includes(host) && port !== 465,
    auth,
    connectionTimeout: 5_000,
    greetingTimeout: 5_000,
    socketTimeout: 8_000,
  });

  return async (email: string, token: string) => {
    const link = new URL("/reset-password", appUrl());
    link.hash = token;
    const action = "Reset your password";

    await transport.sendMail({
      from,
      to: email,
      subject: `${action} for Make My Marriage`,
      text: `${action}: ${link.href}\n\nYou can ignore this email if you did not request it.`,
    });
  };
}
