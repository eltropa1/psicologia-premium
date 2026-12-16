import test from "node:test";
import assert from "node:assert/strict";
import { createHandler, spamReason, validateContact } from "../api/send-email.js";

const contact = {
  name: "Ana García",
  email: "ana@example.com",
  phone: "+34 600 000 000",
  message: "Quisiera solicitar una primera cita.",
  honeypot: "",
  elapsedMs: 15000,
};
const env = { MAIL_HOST: "smtp.example.com", MAIL_PORT: "465", MAIL_SECURE: "true", MAIL_USER: "web@example.com", MAIL_PASS: "test", MAIL_TO: "clinic@example.com" };
const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});
const request = (body) => ({ method: "POST", headers: { "x-vercel-forwarded-for": "203.0.113.1" }, body });

test("legitimate contact sends one message only to the clinic", async () => {
  const sent = [];
  const handler = createHandler({
    env, rateLimit: async () => true, turnstile: async () => true,
    mailer: () => ({ sendMail: async (mail) => sent.push(mail) }),
  });
  const res = response();
  await handler(request(contact), res);
  assert.equal(res.statusCode, 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, env.MAIL_TO);
  assert.equal(sent[0].replyTo, contact.email);
});

test("honeypot, invalid body, failed verification and rate limit never send mail", async () => {
  let sends = 0;
  const mailer = () => ({ sendMail: async () => { sends++; } });
  for (const [body, turnstile, rateLimit, expected] of [
    [{ ...contact, honeypot: "robot" }, async () => true, async () => true, 200],
    [{ ...contact, message: "short" }, async () => true, async () => true, 400],
    [contact, async () => false, async () => true, 403],
    [contact, async () => true, async () => false, 429],
  ]) {
    const res = response();
    await createHandler({ env, mailer, turnstile, rateLimit })(request(body), res);
    assert.equal(res.statusCode, expected);
  }
  assert.equal(sends, 0);
});

test("HTML is escaped and malformed names are rejected", async () => {
  assert.equal(validateContact({ ...contact, name: "Bad\nBCC: victim@example.com" }), null);
  let message;
  const handler = createHandler({
    env, rateLimit: async () => true, turnstile: async () => true,
    mailer: () => ({ sendMail: async (mail) => { message = mail; } }),
  });
  await handler(request({ ...contact, message: "Hola <script>alert(1)</script> gracias" }), response());
  assert.ok(message.html.includes("&lt;script&gt;"));
  assert.ok(!message.html.includes("<script>"));
});


test("random bot submissions are rejected without sending mail", async () => {
  const bots = [
    { ...contact, name: "bgYRcry49C", email: "npdaw@verizon.net", phone: "+13127066516", message: "2myJ05mMbz3o6iYfyluhhUL034h8LKwp6rpcsPkAlqZyQqelGhQyVlU" },
    { ...contact, name: "VvdtOtauRX" },
    { ...contact, name: "PnQDmZJWEk" },
    { ...contact, message: "2myJ05mMbz3o6iYfyluhhUL034h8LKwp6rpcsPkAlqZyQqelGhQyVlU" },
    { ...contact, elapsedMs: 500 },
    { ...contact, elapsedMs: undefined },
  ];
  let sends = 0;
  const handler = createHandler({
    env, rateLimit: async () => true, turnstile: async () => true,
    mailer: () => ({ sendMail: async () => { sends++; } }),
  });
  for (const body of bots) {
    const res = response();
    await handler(request(body), res);
    assert.equal(res.statusCode, 400);
  }
  assert.equal(sends, 0);
});

test("real names and messages pass the spam filter", () => {
  for (const [name, message] of [
    ["Ana García", "Quisiera solicitar una primera cita."],
    ["María José", "Hola, ¿tenéis consulta online? Mirad https://example.com/una-ruta-muy-larga-que-no-es-spam-de-verdad"],
    ["McDonald", "Buenas tardes, me gustaría información sobre terapia de pareja."],
    ["JOSE LUIS", "Necesito cita para mi hijo."],
  ]) {
    assert.equal(spamReason({ name, message }, 8000), null, name);
  }
});
