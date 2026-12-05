// Voz natural de Arcano con Azure (Servicios de voz). GET: ¿está activa? POST { texto } -> audio MP3.
// La clave vive solo en Vercel (AZURE_SPEECH_KEY, AZURE_SPEECH_REGION). Si falta o falla, la app usa la voz del teléfono.
import * as cu from "../lib/cuentas.js";
import { leerCuerpo, ipDe } from "../lib/acceso.js";

const VOZ = process.env.AZURE_VOZ || "es-CL-LorenzoNeural";     // voz masculina (Chile), elegida por Diana
const VELOCIDAD = process.env.AZURE_VELOCIDAD || "-6%";         // un poco más pausada, tono sereno
const MAX_TEXTO = 1200;                                          // letras por pedido (la app manda la lectura por partes)
const TOPE_DIA = Number(process.env.VOZ_LETRAS_DIA || 40000);    // letras por persona al día (~15 lecturas largas)
const uso = new Map(); // persona -> { d, n } (por instancia; tope de cortesía para cuidar el nivel gratis)

const activa = () => Boolean(process.env.AZURE_SPEECH_KEY && process.env.AZURE_SPEECH_REGION);
const xml = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
// Quita emojis y marcas que la voz leería en voz alta.
const limpiar = (t) => String(t || "").replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}✦✧★☆•·]/gu, " ").replace(/[*_#>`~|]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_TEXTO);

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET") return res.status(200).json({ activa: activa(), voz: activa() ? VOZ : null });
  if (req.method !== "POST") return res.status(405).json({ error: "Método no permitido" });
  if (!activa()) return res.status(503).json({ error: "Voz no configurada" });
  let b; try { b = leerCuerpo(req); } catch { return res.status(400).json({ error: "Pedido inválido" }); }
  const texto = limpiar(b.texto);
  if (!texto) return res.status(400).json({ error: "Sin texto" });
  // Quién pide: su cuenta si tiene sesión; si no, su conexión.
  let quien = "ip:" + ipDe(req);
  try { const c = await cu.cuentaDeToken(cu.tokenDe(req)); if (c) quien = "c:" + c.id; } catch {}
  const hoy = new Date().toISOString().slice(0, 10), u = uso.get(quien);
  const n = u && u.d === hoy ? u.n : 0;
  if (n + texto.length > TOPE_DIA) return res.status(429).json({ error: "Tope diario de voz" });
  uso.set(quien, { d: hoy, n: n + texto.length }); if (uso.size > 20000) uso.clear();
  const ssml = `<speak version="1.0" xml:lang="${VOZ.slice(0, 5)}" xmlns="http://www.w3.org/2001/10/synthesis"><voice name="${VOZ}"><prosody rate="${VELOCIDAD}">${xml(texto)}</prosody></voice></speak>`;
  const region = String(process.env.AZURE_SPEECH_REGION).trim();
  try {
    const r = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: "POST",
      headers: { "Ocp-Apim-Subscription-Key": String(process.env.AZURE_SPEECH_KEY).trim(), "Content-Type": "application/ssml+xml", "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3", "User-Agent": "diana-arcana" },
      body: ssml,
    });
    if (!r.ok) { console.error("Azure voz", r.status, (await r.text().catch(() => "")).slice(0, 200)); return res.status(502).json({ error: "La voz no respondió", codigo: r.status }); }
    const audio = Buffer.from(await r.arrayBuffer());
    res.setHeader("Content-Type", "audio/mpeg");
    return res.status(200).send(audio);
  } catch (e) {
    console.error("Azure voz", e);
    return res.status(502).json({ error: "La voz no respondió" });
  }
}
