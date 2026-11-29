// Avisos al celular de Diana (app gratuita ntfy): una notificación cuando se registra una clienta nueva.
// El canal es secreto y vive en la base (marca "cfg-ntfy:<canal>"), no en el código público. Diana lo crea desde el panel.
import { randomBytes } from "node:crypto";
import { rest, q, hayBaseDeDatos } from "./db.js";

let cache = { v: undefined, t: 0 };
export async function canalAvisos() {
  if (!hayBaseDeDatos()) return null;
  if (cache.v !== undefined && Date.now() - cache.t < 60000) return cache.v;
  const filas = await rest(`arcana_consultas?select=id&id=like.${q("cfg-ntfy:*")}&limit=1`).catch(() => []);
  const v = filas.length ? String(filas[0].id).slice("cfg-ntfy:".length) : null;
  cache = { v, t: Date.now() }; return v;
}
export async function crearCanalAvisos() {
  await rest(`arcana_consultas?id=like.${q("cfg-ntfy:*")}`, { method: "DELETE" });
  const canal = "diana-arcana-" + randomBytes(9).toString("base64url").replace(/[^A-Za-z0-9]/g, "x").toLowerCase();
  await rest("arcana_consultas", { method: "POST", body: { id: "cfg-ntfy:" + canal, dispositivo: "config", ip: null, suscriptora_id: null } });
  cache = { v: canal, t: Date.now() }; return canal;
}
export async function avisarDiana(titulo, mensaje) {
  const canal = await canalAvisos(); if (!canal) return false;
  const r = await fetch("https://ntfy.sh/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ topic: canal, title: titulo, message: mensaje, tags: ["sparkles"], click: "https://diana-arcana.vercel.app/admin.html" }) }).catch(() => null);
  return Boolean(r && r.ok);
}
