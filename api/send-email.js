import nodemailer from "nodemailer";
import { createHash } from "node:crypto";
import process from "node:process";

const clean = (value) => typeof value === "string" ? value.trim() : "";
const escapeHtml = (value) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

export function validateContact(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const name = clean(body.name);
  const email = clean(body.email).toLowerCase();
  const phone = clean(body.phone);
  const message = clean(body.message);
  if (name.length < 2 || name.length > 100 || /[\r\n<>]/.test(name)) return null;
  if (email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) return null;
  if (phone.length > 30 || (phone && !/^[+\d\s().-]+$/.test(phone))) return null;
  if (message.length < 10 || message.length > 3000) return null;
  return { name, email, phone, message };
}

// Bots send random strings such as name "bgYRcry49C" and a message with no spaces.
export function spamReason(contact, elapsedMs) {
  const name = contact.name;
  if (/\d/.test(name)) return "name-digits";
  if (!/\s/.test(name) && name.length >= 6 && (name.slice(1).match(/[A-Z]/g) || []).length >= 2) return "name-random";
  const words = contact.message.split(/\s+/).filter((word) => !/^https?:\/\//i.test(word));
  if (words.length < 2) return "message-one-word";
  if (words.some((word) => word.length > 40)) return "message-random";
  // A person needs a few seconds to fill the form; scripts posting directly send no time at all.
  if (typeof elapsedMs !== "number" || !Number.isFinite(elapsedMs) || elapsedMs < 3000) return "too-fast";
  return null;
}

async function checkRateLimit(req, env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Rate limit configuration missing");
  // Vercel overwrites this header with the client IP. Store only a keyed hash.
  const ip = clean(req.headers["x-vercel-forwarded-for"] || req.headers["x-forwarded-for"]).split(",")[0].trim();
  if (!ip) throw new Error("Client IP missing");
  const key = createHash("sha256").update(env.SUPABASE_SERVICE_ROLE_KEY + ":" + ip).digest("hex");
  const response = await fetch(env.SUPABASE_URL + "/rest/v1/rpc/check_contact_rate_limit", {
    method: "POST",
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY,
      "content-type": "application/json",
    },
    body: JSON.stringify({ p_client_key: key }),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("Rate limit unavailable (" + response.status + ")");
  return await response.json() === true;
}

async function verifyTurnstile(token, ip, env) {
  if (!env.TURNSTILE_SECRET_KEY) return true;
  if (typeof token !== "string" || token.length < 1 || token.length > 2048) return false;
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token, remoteip: ip }),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("Turnstile unavailable (" + response.status + ")");
  return (await response.json()).success === true;
}

export function createHandler({ env = process.env, rateLimit = checkRateLimit, turnstile = verifyTurnstile, mailer = nodemailer.createTransport } = {}) {
  return async function handler(req, res) {
    if (req.method !== "POST") return res.status(405).json({ message: "Método no permitido" });
    const body = req.body;
    if (Number(req.headers["content-length"] || 0) > 12000 || JSON.stringify(body ?? "").length > 12000) {
      return res.status(413).json({ message: "Mensaje demasiado largo" });
    }
    // Give automated submissions no signal that the trap was triggered.
    if (body && typeof body.honeypot === "string" && body.honeypot.trim()) return res.status(200).json({ message: "Mensaje recibido" });
    const contact = validateContact(body);
    if (!contact) return res.status(400).json({ message: "Revisa los datos del formulario" });
    const spam = spamReason(contact, body.elapsedMs);
    if (spam) {
      console.log("Formulario descartado por filtro antispam:", spam);
      return res.status(400).json({ message: "Revisa los datos del formulario" });
    }
    const ip = clean(req.headers["x-vercel-forwarded-for"] || req.headers["x-forwarded-for"]).split(",")[0].trim();
    try {
      if (!(await turnstile(body.turnstileToken, ip, env))) return res.status(403).json({ message: "Verificación de seguridad fallida" });
      if (!(await rateLimit(req, env))) return res.status(429).json({ message: "Demasiados intentos. Prueba más tarde." });
    } catch (error) {
      console.error("Protección del formulario no disponible:", error.message);
      return res.status(503).json({ message: "Formulario temporalmente no disponible" });
    }
    if (!env.MAIL_HOST || !env.MAIL_USER || !env.MAIL_PASS || !env.MAIL_TO) {
      console.error("Configuración SMTP incompleta");
      return res.status(503).json({ message: "Formulario temporalmente no disponible" });
    }
    const transporter = mailer({
      host: env.MAIL_HOST,
      port: Number(env.MAIL_PORT),
      secure: env.MAIL_SECURE === "true",
      auth: { user: env.MAIL_USER, pass: env.MAIL_PASS },
    });
    try {
      await transporter.sendMail({
        from: "Formulario Web <" + env.MAIL_USER + ">",
        to: env.MAIL_TO,
        replyTo: contact.email,
        subject: "Nuevo mensaje desde el formulario web",
        html: `<h2>Nuevo mensaje desde la web</h2><p><strong>Nombre:</strong> ${escapeHtml(contact.name)}</p><p><strong>Email:</strong> ${escapeHtml(contact.email)}</p>${contact.phone ? `<p><strong>Teléfono:</strong> ${escapeHtml(contact.phone)}</p>` : ""}<p><strong>Mensaje:</strong></p><p style="white-space:pre-wrap">${escapeHtml(contact.message)}</p>`,
      });
      // Do not email attacker supplied addresses.
      return res.status(200).json({ message: "Mensaje recibido" });
    } catch (error) {
      console.error("Error de envío SMTP:", error.message);
      return res.status(500).json({ message: "Error enviando correo" });
    }
  };
}

export default createHandler();
