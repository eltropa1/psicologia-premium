// =============================================================================
// SECCIÓN CONTACTO
// - Mantiene tu lógica EXACTA
// - Solo ajustamos el texto para mayor coherencia profesional
// =============================================================================

import { useState, useEffect, useRef } from "react";
import "./Contacto.css";

export default function Contacto() {
  const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;
  const turnstileContainer = useRef(null);
  const turnstileWidget = useRef(null);
  // Momento en que la persona empieza a escribir: el servidor descarta envíos instantáneos.
  const startedAt = useRef(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    message: "",
    honeypot: "",
  });

  const [status, setStatus] = useState(null);

  useEffect(() => {
    if (!turnstileSiteKey) return;
    const renderWidget = () => {
      if (!turnstileContainer.current || turnstileWidget.current !== null || !window.turnstile) return;
      turnstileWidget.current = window.turnstile.render(turnstileContainer.current, {
        sitekey: turnstileSiteKey,
        callback: setTurnstileToken,
        "expired-callback": () => setTurnstileToken(""),
        "error-callback": () => setTurnstileToken(""),
      });
    };
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = renderWidget;
    document.head.appendChild(script);
    return () => {
      if (turnstileWidget.current !== null && window.turnstile) window.turnstile.remove(turnstileWidget.current);
      turnstileWidget.current = null;
      script.remove();
    };
  }, [turnstileSiteKey]);

  const handleChange = (e) => {
    if (startedAt.current === null) startedAt.current = Date.now();
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus("enviando");

    try {
      const res = await fetch("/api/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          turnstileToken,
          elapsedMs: startedAt.current === null ? 0 : Date.now() - startedAt.current,
        }),
      });

      if (res.ok) {
        setStatus("ok");
        setForm({ name: "", email: "", phone: "", message: "", honeypot: "" });
        setTurnstileToken("");
        startedAt.current = null;
        if (turnstileWidget.current !== null && window.turnstile) window.turnstile.reset(turnstileWidget.current);
      } else if (res.status === 429) {
        setStatus("limitado");
      } else {
        setStatus("error");
      }
    } catch {
      setStatus("error");
    }
  };

  useEffect(() => {
    if (status === "ok") {
      const timeout = setTimeout(() => setStatus(null), 3000);
      return () => clearTimeout(timeout);
    }
  }, [status]);

  return (
    <section id="contacto" className="contacto-section reveal fade-in">

      <h2>Contacto</h2>

      <p className="contacto-intro">
        Estaré encantada de escucharte y acompañarte en tu proceso.
      </p>

      <form className="contacto-form" onSubmit={handleSubmit}>

        <input
          type="text"
          name="name"
          placeholder="Tu nombre"
          value={form.name}
          onChange={handleChange}
          required
          autoCapitalize="words"
        />

        <input
          type="email"
          name="email"
          placeholder="Tu correo"
          value={form.email}
          onChange={handleChange}
          required
        />

        <input
          type="text"
          name="phone"
          placeholder="Teléfono (opcional)"
          value={form.phone}
          onChange={handleChange}
        />

        <textarea
          name="message"
          rows="5"
          placeholder="Escribe tu mensaje aquí"
          value={form.message}
          onChange={handleChange}
          required
        ></textarea>

        {/* Honeypot oculto para anti-spam */}
        <input
          type="text"
          name="honeypot"
          value={form.honeypot}
          onChange={handleChange}
          style={{ display: "none" }}
        />

        {turnstileSiteKey && <div ref={turnstileContainer} />}
        <button type="submit" disabled={status === "enviando" || (turnstileSiteKey && !turnstileToken)}>Enviar</button>

        {/* MENSAJES DE ESTADO */}
        {status === "ok" && (
          <div className="contacto-alert contacto-alert-success">
            <span className="icon">✔</span>
            <p>Mensaje enviado correctamente. Gracias por contactar conmigo.</p>
          </div>
        )}

        {status === "error" && (
          <div className="contacto-alert contacto-alert-error">
            <span className="icon">✖</span>
            <p>Hubo un error al enviar el mensaje. Inténtalo más tarde.</p>
          </div>
        )}

        {status === "limitado" && (
          <div className="contacto-alert contacto-alert-error">
            <p>Has enviado varios mensajes. Prueba de nuevo más tarde.</p>
          </div>
        )}

        {(status === "error" || status === "limitado") && (
          <p>También puedes escribir a <a href="mailto:caridadfresneda@cop.es">caridadfresneda@cop.es</a>.</p>
        )}

        {status === "enviando" && (
          <div className="contacto-alert contacto-alert-sending">
            <span className="icon">⏳</span>
            <p>Enviando…</p>
          </div>
        )}

      </form>
    </section>
  );
}
