# Estado — Web de psicología (Caridad Fresneda)

Última actualización: 2026-12-16

## Qué es
Web de la psicóloga (React + Vite en Vercel, dominio www.caridadfresnedapsicologa.com), con blog administrado en Supabase y formulario de contacto (`api/send-email.js`) que envía por SMTP al buzón de la clínica.

## Último trabajo (2026-12-16)
- La cliente seguía recibiendo correos masivos de bots desde el formulario (nombres y mensajes de letras al azar).
- Diagnóstico: la protección del 2026-12-03 estaba publicada, pero **Cloudflare Turnstile nunca se activó** (faltan sus claves en Vercel) y el límite por IP no frena a bots que cambian de IP.
- Arreglo: filtro en el servidor que descarta nombres con cifras o mayúsculas al azar, mensajes sin palabras reales y envíos hechos en menos de 3 segundos. Cada descarte queda en los registros de Vercel como «Formulario descartado por filtro antispam: <motivo>».

- **Cloudflare Turnstile activado (2026-12-16)**: widget creado en la cuenta de Cloudflare de Geo, claves en Vercel (Production) y web vuelta a publicar. El formulario muestra la verificación y el servidor rechaza envíos sin ella.

## Siguiente paso
- Confirmar con la cliente en unos días que han parado los correos y que le siguen llegando los mensajes reales.
