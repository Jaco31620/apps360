"use client";
/*
 * Avis — stockage local : identifiant de l'appareil, réponse déjà donnée,
 * jetons organisateur, « Mes sessions » (avec leur programme) et « Mes
 * modèles » de questionnaire. Tout est protégé par try/catch (navigation
 * privée, stockage bloqué…).
 */
const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignoré */ } };
const del = (k) => { try { localStorage.removeItem(k); } catch (e) { /* ignoré */ } };
const list = (k) => { try { const v = JSON.parse(get(k) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } };

export function participantId() {
  let pid = get("avis_pid");
  if (!pid) {
    pid = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36);
    set("avis_pid", pid);
  }
  return pid;
}

export const isDone = (code) => !!get(`avis_done_${code}`);
export const markDone = (code) => set(`avis_done_${code}`, "1");

export const getAdminToken = (code) => get(`avis_admin_${code}`);
export const setAdminToken = (code, token) => set(`avis_admin_${code}`, token);

/* Mes sessions : { code, title, series, createdAt } */
export const mySessions = () => list("avis_mine");
export function rememberSession(code, title, series) {
  const all = mySessions();
  const old = all.find((c) => c.code === code);
  const next = { code, title, series: series ?? old?.series ?? "", createdAt: old?.createdAt || new Date().toISOString() };
  if (old && old.title === next.title && old.series === next.series) return;
  set("avis_mine", JSON.stringify([next, ...all.filter((c) => c.code !== code)].slice(0, 100)));
}
export function forgetSession(code) {
  set("avis_mine", JSON.stringify(mySessions().filter((c) => c.code !== code)));
  del(`avis_admin_${code}`);
}

/* Mes modèles de questionnaire : { name, form } */
export const myModels = () => list("avis_models");
export function saveModel(name, form) {
  const n = String(name || "").trim().slice(0, 60);
  if (!n) return;
  set("avis_models", JSON.stringify([{ name: n, form }, ...myModels().filter((m) => m.name !== n)].slice(0, 30)));
}
export function deleteModel(name) {
  set("avis_models", JSON.stringify(myModels().filter((m) => m.name !== name)));
}
