"use client";
/*
 * Jukebox — écrans « 📡 Diffuser » (lien /jukebox/<code>/ecran).
 *  - Identité : un secret gardé par le navigateur (localStorage) ; son identifiant public
 *    (12 caractères) en est l'empreinte SHA-256 — le serveur la recalcule (lib/jukeboxAccess.js,
 *    speakerAccess) : connaître l'identifiant d'un écran ne permet pas de jouer à sa place.
 *  - Nom deviné (télé, téléphone, ordinateur Windows…), renommable par l'organisateur.
 *  - Présence (Supabase Realtime, canal `jukebox:<code>:screens`, rien en base) : chaque écran
 *    annonce { id, name, kind, state } ; la page Organiser en fait la liste « 🔊 Le son ici ».
 *    state : "muted" (muet) · "listening" (écoute à distance) · "sound" (joue la musique de la
 *    soirée) · "blocked" (le navigateur attend un clic pour jouer le son).
 *  - Choisi par l'organisateur : drapeau de session (sessionStorage) pour reprendre le rôle de
 *    lecteur après le rechargement de la page.
 */
import { useEffect, useRef, useState } from "react";
import { rt } from "./useLive";

const SECRET_KEY = "jukebox_screen_secret";
export const screensTopic = (code) => `jukebox:${code}:screens`;
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

/* { id, secret } de cet écran, ou null (navigateur sans crypto.subtle : page non sécurisée). */
export async function screenIdentity() {
  try {
    if (!crypto?.subtle || !crypto.getRandomValues) return null;
    let secret = localStorage.getItem(SECRET_KEY);
    if (!/^[a-f0-9]{32}$/.test(secret || "")) {
      secret = hex(crypto.getRandomValues(new Uint8Array(16)));
      localStorage.setItem(SECRET_KEY, secret);
    }
    const id = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret))).slice(0, 12);
    return { id, secret };
  } catch (e) { return null; }
}

/* Type et nom devinés d'après le navigateur. */
export function guessScreen(ua = typeof navigator !== "undefined" ? navigator.userAgent : "") {
  if (/smart-?tv|tizen|web0s|webos|netcast|hbbtv|bravia|android tv|googletv|crkey|aft[a-z]|roku|philipstv|viera|vidaa/i.test(ua)) return { kind: "tv", name: "Télé" };
  if (/ipad|tablet/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) return { kind: "tablet", name: "Tablette" };
  if (/iphone|android|mobile/i.test(ua)) return { kind: "phone", name: "Téléphone" };
  if (/windows/i.test(ua)) return { kind: "pc", name: "Ordinateur Windows" };
  if (/macintosh|mac os/i.test(ua)) return { kind: "pc", name: "Mac" };
  if (/cros/i.test(ua)) return { kind: "pc", name: "Chromebook" };
  return { kind: "pc", name: "Ordinateur" };
}
export const SCREEN_ICONS = { tv: "📺", tablet: "📱", phone: "📱", pc: "💻" };

/* Écran choisi comme lecteur (survit au rechargement de la page, pas à sa fermeture). */
const speakerKey = (code) => `jukebox_speaker_${code}`;
export function isSpeaker(code) { try { return sessionStorage.getItem(speakerKey(code)) === "1"; } catch (e) { return false; } }
export function setSpeaker(code, on) {
  try { on ? sessionStorage.setItem(speakerKey(code), "1") : sessionStorage.removeItem(speakerKey(code)); } catch (e) { /* ignoré */ }
}

/* L'écran s'annonce (info : { id, name, kind, state } ; null : rien). */
export function useScreenPresence(code, info) {
  const chRef = useRef(null);
  const infoRef = useRef(info);
  infoRef.current = info;
  const id = info?.id;
  useEffect(() => {
    const sb = rt();
    if (!sb || !code || !id) return;
    const ch = sb.channel(screensTopic(code), { config: { presence: { key: id, enabled: true } } });
    ch.subscribe((status) => {
      if (status === "SUBSCRIBED") { chRef.current = ch; ch.track(infoRef.current).catch(() => {}); }
    });
    return () => { chRef.current = null; sb.removeChannel(ch); };
  }, [code, id]);
  const key = JSON.stringify(info || null);
  useEffect(() => { if (info) chRef.current?.track(infoRef.current).catch(() => {}); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}

/* Organisateur : écrans ouverts en ce moment [{ id, name, kind, state }]. */
export function useScreenList(code, enabled = true) {
  const [list, setList] = useState([]);
  useEffect(() => {
    const sb = rt();
    if (!sb || !code || !enabled) return;
    const ch = sb.channel(screensTopic(code));
    const sync = () => {
      const st = ch.presenceState();
      setList(Object.entries(st).map(([id, metas]) => ({ ...(metas[metas.length - 1] || {}), id }))
        .filter((x) => /^[a-f0-9]{12}$/.test(x.id)));
    };
    ch.on("presence", { event: "sync" }, sync).subscribe();
    return () => { sb.removeChannel(ch); setList([]); };
  }, [code, enabled]);
  return list;
}
