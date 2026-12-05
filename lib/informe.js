// Informe de la semana para el panel de Diana: se calcula con los datos de Supabase, sin IA (costo $0).
import { rest, q } from "./db.js";
import { PLANES, planDeReferencia, modoLibre } from "./acceso.js";

const DIA = 864e5;
const ecuador = (iso) => new Date(new Date(iso).getTime() - 5 * 36e5); // hora de Ecuador
const diaEc = (iso) => ecuador(iso).toISOString().slice(0, 10);
// Trae todas las filas (Supabase devuelve como máximo 1000 por pedido).
async function todas(ruta) {
  const out = [];
  for (let desde = 0; desde < 50000; desde += 1000) {
    const filas = await rest(`${ruta}&limit=1000&offset=${desde}`).catch(() => null);
    if (!filas) return out.length ? out : null;
    out.push(...filas); if (filas.length < 1000) break;
  }
  return out;
}
const cambio = (a, b) => (b ? Math.round(((a - b) / b) * 100) : null);

export async function informeSemanal(dias = 7) {
  const ahora = Date.now(), ini = new Date(ahora - dias * DIA).toISOString(), ant = new Date(ahora - 2 * dias * DIA).toISOString();
  const [cuentas, lecturas, marcas, consultas, opiniones, convs, subs, libre] = await Promise.all([
    todas(`arcana_cuentas?select=id,creada,ultimo_ingreso,datos&order=creada.asc`),
    todas(`arcana_lecturas?select=cuenta_id,creada,nombre&creada=gte.${q(ant)}&order=creada.asc`),
    todas(`arcana_consultas?select=id,dispositivo,creada&id=like.${q("m:*")}&creada=gte.${q(ini)}`),
    todas(`arcana_consultas?select=id,dispositivo,suscriptora_id,creada&id=not.like.${q("*:*")}&creada=gte.${q(ant)}`),
    todas(`arcana_opiniones?select=estrellas,comentario,tirada,creada&creada=gte.${q(ant)}&order=creada.desc`),
    todas(`arcana_conversaciones?select=consulta,actualizada&actualizada=gte.${q(ini)}`),
    todas(`arcana_suscriptoras?select=nombre,referencia,estado,activa_hasta,creada&order=creada.desc`),
    modoLibre().catch(() => false),
  ]);
  const en = (f, campo = "creada") => (x) => x[campo] >= f;
  const semana = (arr, campo) => (arr || []).filter(en(ini, campo));
  const previa = (arr, campo) => (arr || []).filter((x) => x[campo || "creada"] >= ant && x[campo || "creada"] < ini);

  // Personas
  const cNuevas = semana(cuentas), cNuevasAnt = previa(cuentas);
  const activos = (cuentas || []).filter((c) => c.ultimo_ingreso && c.ultimo_ingreso >= ini);
  const conDatos = cNuevas.filter((c) => c.datos && c.datos.fecha).length;
  // Tiradas (lecturas guardadas en el historial: cuentan también en modo libre)
  const lSem = semana(lecturas), lAnt = previa(lecturas);
  const tSem = semana(consultas), tAnt = previa(consultas);
  const tiradas = Math.max(lSem.length, tSem.length), tiradasAnt = Math.max(lAnt.length, tAnt.length);
  const porTirada = {};
  for (const l of lSem) { const n = String(l.nombre || "Tirada").replace(/^Tu tirada con tu propio mazo$/, "Con su propio mazo (foto)"); porTirada[n] = (porTirada[n] || 0) + 1; }
  const consultantes = new Set(lSem.map((l) => l.cuenta_id));
  const repiten = [...consultantes].filter((id) => lSem.filter((l) => l.cuenta_id === id).length > 1).length;
  // Mensajes y horarios
  const msgs = marcas || [];
  const horas = Array(24).fill(0); for (const m of msgs) horas[ecuador(m.creada).getUTCHours()]++;
  const franjas = [["Madrugada (0-6)", 0, 6], ["Mañana (6-12)", 6, 12], ["Tarde (12-19)", 12, 19], ["Noche (19-24)", 19, 24]].map(([n, a, b]) => ({ nombre: n, mensajes: horas.slice(a, b).reduce((x, y) => x + y, 0) }));
  const horaPico = msgs.length ? horas.indexOf(Math.max(...horas)) : null;
  // Por día
  const dias_ = []; for (let i = dias - 1; i >= 0; i--) dias_.push(diaEc(new Date(ahora - i * DIA).toISOString()));
  const cuenta = (arr) => { const m = {}; for (const x of arr || []) { const d = diaEc(x.creada); m[d] = (m[d] || 0) + 1; } return m; };
  const dc = cuenta(cNuevas), dl = cuenta(lSem.length >= tSem.length ? lSem : tSem), dm = cuenta(msgs);
  const porDia = dias_.map((d) => ({ dia: d, cuentas: dc[d] || 0, tiradas: dl[d] || 0, mensajes: dm[d] || 0 }));
  // Opiniones
  const oSem = semana(opiniones), oAnt = previa(opiniones);
  const prom = (arr) => (arr.length ? Math.round((arr.reduce((a, o) => a + o.estrellas, 0) / arr.length) * 10) / 10 : null);
  const estrellas = [5, 4, 3, 2, 1].map((n) => ({ n, total: oSem.filter((o) => o.estrellas === n).length }));
  const comentarios = oSem.filter((o) => o.comentario && o.comentario.trim()).slice(0, 8).map((o) => ({ estrellas: o.estrellas, texto: String(o.comentario).slice(0, 300), tirada: o.tirada || "" }));
  // Planes y ventas
  const reales = (subs || []).filter((s) => !String(s.referencia).startsWith("DP-"));
  const pedidos = semana(reales);
  const activadas = reales.filter((s) => {
    if (!s.activa_hasta || s.estado === "pendiente") return false;
    const p = PLANES[planDeReferencia(s.referencia)];
    const inicio = new Date(new Date(s.activa_hasta).getTime() - p.horas * 36e5).toISOString();
    return inicio >= ini;
  });
  const ingresos = Math.round(activadas.reduce((a, s) => a + PLANES[planDeReferencia(s.referencia)].precio, 0) * 100) / 100;
  const pendientes = reales.filter((s) => s.estado === "pendiente").length;
  const vigentes = reales.filter((s) => s.estado === "activa" && s.activa_hasta > new Date().toISOString()).length;
  const costoIA = Math.round(tiradas * 0.1 * 100) / 100;

  return {
    desde: diaEc(ini), hasta: diaEc(new Date().toISOString()), libre,
    personas: { nuevas: cNuevas.length, nuevasAnt: cNuevasAnt.length, cambio: cambio(cNuevas.length, cNuevasAnt.length), activas: activos.length, total: (cuentas || []).length, conDatos },
    tiradas: { total: tiradas, anterior: tiradasAnt, cambio: cambio(tiradas, tiradasAnt), consultantes: consultantes.size, repiten, porPersona: consultantes.size ? Math.round((lSem.length / consultantes.size) * 10) / 10 : null, porTipo: Object.entries(porTirada).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([nombre, total]) => ({ nombre, total })) },
    conversacion: { mensajes: msgs.length, personas: new Set(msgs.map((m) => m.dispositivo)).size, conversaciones: (convs || []).length, horaPico, franjas },
    porDia,
    opiniones: { total: oSem.length, promedio: prom(oSem), promedioAnt: prom(oAnt), estrellas, comentarios },
    ventas: { pedidos: pedidos.length, activadas: activadas.length, ingresos, pendientes, vigentes, detalle: activadas.slice(0, 10).map((s) => ({ nombre: String(s.nombre).split(/\s+/)[0], plan: PLANES[planDeReferencia(s.referencia)].nombre })) },
    costoIA,
    faltan: [cuentas, lecturas, opiniones, subs].some((x) => x === null),
  };
}
