"use client";
/*
 * Avis — stockage local : identifiant de l'appareil, réponse déjà donnée,
 * jetons organisateur et liste « Mes sessions ». Tout est protégé par try/catch
 * (navigation privée, stockage bloqué…).
 */
const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignoré */ } };
const del = (k) => { try { localStorage.removeItem(k); } catch (e) { /* ignoré */ } };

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

export function mySessions() {
  try { return JSON.parse(get("avis_mine") || "[]"); } catch (e) { return []; }
}
export function rememberSession(code, title) {
  const list = mySessions();
  const old = list.find((c) => c.code === code);
  const rest = list.filter((c) => c.code !== code);
  rest.unshift({ code, title, createdAt: old?.createdAt || new Date().toISOString() });
  set("avis_mine", JSON.stringify(rest.slice(0, 50)));
}
export function forgetSession(code) {
  set("avis_mine", JSON.stringify(mySessions().filter((c) => c.code !== code)));
  del(`avis_admin_${code}`);
}
