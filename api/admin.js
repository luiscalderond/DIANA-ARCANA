// /api/admin — lista y activa suscriptoras. Protegido con la variable ADMIN_CLAVE.
import { timingSafeEqual } from "node:crypto";
import * as db from "../lib/db.js";
import { leerCuerpo, PLANES, planDeReferencia, premiarReferida, modoLibre, ponerModoLibre } from "../lib/acceso.js";
import * as cu from "../lib/cuentas.js";
import { informeSemanal } from "../lib/informe.js";
import { canalAvisos, crearCanalAvisos, avisarDiana } from "../lib/avisos.js";

function autorizado(req) {
  const esperada = process.env.ADMIN_CLAVE || "";
  const dada = String(req.headers["x-admin-clave"] || "");
  if (esperada.length < 8 || dada.length !== esperada.length) return false;
  return timingSafeEqual(Buffer.from(dada), Buffer.from(esperada));
}

// Máximo 10 intentos fallidos por hora y conexión (aproximado: memoria de cada servidor).
const fallos = new Map();
export default async function handler(req, res) {
  const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "anon";
  const hora = new Date().toISOString().slice(0, 13), k = hora + "|" + ip;
  if ((fallos.get(k) || 0) >= 10) return res.status(429).json({ error: "Demasiados intentos. Espera una hora." });
  if (!autorizado(req)) {
    fallos.set(k, (fallos.get(k) || 0) + 1); if (fallos.size > 2000) fallos.clear();
    return res.status(401).json({ error: "Clave incorrecta." });
  }
  if (!db.hayBaseDeDatos()) return res.status(503).json({ error: "Falta conectar la base de datos." });
  try {
    if (req.method === "GET" && /[?&]ver=conversaciones/.test(req.url || "")) {
      try { await db.borrarConversacionesViejas().catch(() => {}); return res.status(200).json({ conversaciones: await db.listarConversaciones() }); }
      catch (e) { return res.status(200).json({ conversaciones: [], aviso: "Falta crear la tabla de conversaciones en Supabase (conversaciones.sql)." }); }
    }
    if (req.method === "GET" && /[?&]ver=informe/.test(req.url || "")) return res.status(200).json({ informe: await informeSemanal() });
    if (req.method === "GET" && /[?&]ver=opiniones/.test(req.url || "")) {
      try { return res.status(200).json({ opiniones: await db.listarOpiniones() }); }
      catch (e) { return res.status(200).json({ opiniones: [], aviso: "Falta crear la tabla de opiniones en Supabase (supabase/esquema.sql)." }); }
    }
    if (req.method === "GET" && /[?&]ver=cuentas/.test(req.url || "")) {
      try { return res.status(200).json({ cuentas: (await cu.listarCuentas()).map((c) => ({ ...c, email: cu.emailReal(c.email), clave: cu.claveDeCuenta(c.id) })) }); }
      catch (e) { return res.status(200).json({ cuentas: [], aviso: "Falta crear las tablas de cuentas en Supabase (cuentas.sql)." }); }
    }
    if (req.method === "GET") { const [suscriptoras, libre, avisos] = await Promise.all([db.listarSuscriptoras(), modoLibre().catch(() => false), canalAvisos().catch(() => null)]); return res.status(200).json({ suscriptoras, libre, avisos }); }
    if (req.method !== "POST") return res.status(405).json({ error: "Método no permitido" });
    const b = leerCuerpo(req);
    // Modo prueba: deja libre el teléfono de Diana por un año, sin pasar por el pago.
    // Cambiar la contraseña de una clienta que la olvidó (se le cierran las sesiones abiertas).
    if (b.accion === "clave") {
      const clave = String(b.clave || "");
      if (!/^\d{4}$/.test(clave) && clave.length < 6) return res.status(400).json({ error: "La clave nueva debe tener 4 dígitos." });
      if (!/^[0-9a-f-]{36}$/i.test(String(b.cuentaId || ""))) return res.status(400).json({ error: "Cuenta no válida." });
      await cu.cambiarClave(b.cuentaId, clave);
      return res.status(200).json({ ok: true, aviso: "Listo, cuenta desbloqueada. Envíale la clave nueva por WhatsApp." });
    }
    // Limpiar datos mezclados: borra fecha, ciudad, personas y resúmenes de lecturas (Arcano los vuelve a pedir), o elimina la cuenta.
    if (b.accion === "borrar_nacimiento" || b.accion === "eliminar") {
      if (!/^[0-9a-f-]{36}$/i.test(String(b.cuentaId || ""))) return res.status(400).json({ error: "Cuenta no válida." });
      if (b.accion === "eliminar") { await cu.eliminarCuenta(b.cuentaId); return res.status(200).json({ ok: true, aviso: "Cuenta eliminada. Esa persona puede crearla de nuevo con su WhatsApp." }); }
      await cu.borrarNacimiento(b.cuentaId);
      return res.status(200).json({ ok: true, aviso: "Listo: en su próxima consulta Arcano le pedirá de nuevo su fecha y ciudad de nacimiento." });
    }
    if (b.accion === "crear_avisos") return res.status(200).json({ ok: true, avisos: await crearCanalAvisos() });
    if (b.accion === "probar_avisos") return res.status(200).json({ ok: await avisarDiana("✨ Prueba de avisos", "Así te llegará el aviso de cada clienta nueva en Arcano.") });
    if (b.accion === "modo_libre") { await ponerModoLibre(Boolean(b.libre)); return res.status(200).json({ ok: true, libre: Boolean(b.libre) }); }
    if (b.accion === "probar") {
      // Modo prueba para la cuenta con la que Diana entró en el chat de este teléfono.
      const suya = await cu.cuentaDeToken(String(b.token || "")).catch(() => null);
      const dispositivo = suya ? cu.claveDeCuenta(suya.id) : String(b.dispositivo || "");
      if (!suya && !b.dispositivo) return res.status(400).json({ error: "Abre primero el chat de Arcano en este teléfono, entra con tu cuenta y vuelve aquí." });
      if (!/^[A-Za-z0-9-]{8,64}$/.test(dispositivo)) return res.status(400).json({ error: "Abre primero el chat de Arcano en este teléfono, entra con tu cuenta y vuelve aquí." });
      const ya = (await db.suscripcionesActivasDe(dispositivo)).find((x) => String(x.referencia).startsWith("DP-"));
      if (ya) return res.status(200).json({ ok: true, aviso: suya ? `La cuenta de ${suya.nombre} ya está en modo prueba.` : "Este teléfono ya está en modo prueba." });
      const nueva = await db.crearSolicitud({ nombre: "Diana (pruebas)", telefono: "-", email: "-", dispositivo, referencia: "DP-" + dispositivo.slice(0, 6).toUpperCase() });
      await db.actualizarSuscriptora(nueva.id, { estado: "activa", activa_hasta: new Date(Date.now() + 365 * 864e5).toISOString() });
      return res.status(200).json({ ok: true, aviso: suya ? `Listo: la cuenta de ${suya.nombre} quedó en modo prueba por un año, con tiradas sin límite, en cualquier equipo.` : "Listo: este teléfono quedó en modo prueba por un año, con tiradas sin límite." });
    }
    const s = await db.obtenerSuscriptora(String(b.id || ""));
    if (!s) return res.status(404).json({ error: "No existe esa suscriptora." });
    if (b.accion === "activar") {
      const base = s.activa_hasta && new Date(s.activa_hasta) > new Date() ? new Date(s.activa_hasta) : new Date();
      const plan = PLANES[b.plan] ? b.plan : planDeReferencia(s.referencia);
      base.setTime(base.getTime() + PLANES[plan].horas * 3600 * 1000);
      await db.actualizarSuscriptora(s.id, { estado: "activa", activa_hasta: base.toISOString() });
      // Programa de referidas: si llegó invitada, quien la invitó gana 1 tirada (solo la primera vez).
      const premiada = await premiarReferida(s).catch((e) => { console.error("Referida", e); return null; });
      if (premiada) return res.status(200).json({ ok: true, aviso: `Esta clienta llegó referida por el código ${premiada}. Ya se regaló 1 tirada a quien la invitó.` });
    } else if (b.accion === "desactivar") {
      await db.actualizarSuscriptora(s.id, { estado: "inactiva" });
    } else return res.status(400).json({ error: "Acción no válida." });
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error("Admin", e);
    return res.status(500).json({ error: "Algo salió mal." });
  }
}
