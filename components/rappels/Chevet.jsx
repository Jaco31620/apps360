"use client";
/*
 * Rappels — « mode chevet » : l'app reste ouverte la nuit, écran allumé et sombre.
 * À l'heure d'une prise, c'est la page qui sonne, par le volume MULTIMÉDIA : ce son
 * passe même téléphone en vibreur, contrairement aux notifications. Il se répète
 * jusqu'à « C'est fait » ou « Couper le son » (5 min au plus). Les prises réglées
 * en alerte silencieuse ne sonnent pas. La notification arrive aussi, en secours.
 */
import { useEffect, useRef, useState } from "react";
import { Check, VolumeX, Volume2, X } from "lucide-react";
import { useWakeLock } from "@/components/jukebox/useWakeLock";
import { fmtTime, momentSilent, MIN } from "@/lib/rappels";

let ac = null;
let buf = null;
/* À appeler dans un geste de l'utilisateur (sinon le navigateur bloque le son). */
export function unlockAudio() {
  try {
    if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
    ac.resume();
    if (!buf) {
      // alarme : bips aigus hachés, niveau plein (même esprit que l'« Alarme » de Timer)
      const sr = ac.sampleRate, d = 1.2, n = Math.ceil(sr * d);
      buf = ac.createBuffer(1, n, sr);
      const x = buf.getChannelData(0);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const on = (t * 8) % 1 < 0.5 && t < 1;
        const y = on ? Math.tanh(5 * (Math.sin(2 * Math.PI * 2050 * t) + 0.5 * Math.sin(2 * Math.PI * 4100 * t))) : 0;
        x[i] = 0.98 * y * Math.min(1, (t * 8 % 1) / 0.01);
      }
    }
  } catch (e) { /* pas de son possible */ }
}
function ring() {
  try {
    if (!ac || !buf) return;
    ac.resume();
    const s = ac.createBufferSource();
    s.buffer = buf;
    s.connect(ac.destination);
    s.start();
  } catch (e) { /* ignoré */ }
}
const vibrate = () => { try { navigator.vibrate?.([400, 200, 400]); } catch (e) { /* non géré */ } };

const RING_FOR = 5 * MIN;

export default function Chevet({ plan, moments, done, onDone, onExit }) {
  const [now, setNow] = useState(Date.now());
  const [muted, setMuted] = useState({}); // instants dont le son a été coupé
  const started = useRef(Date.now());
  useWakeLock(true);

  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(i);
  }, []);

  // prise en cours : arrivée depuis l'ouverture du mode chevet, il y a moins de 5 min, pas faite
  const due = moments.filter((m) => m.at <= now && m.at > now - RING_FOR && m.at >= started.current - MIN && !done?.[m.at]);
  const current = due[due.length - 1] || null;
  const loud = current && !muted[current.at] && !momentSilent(current, plan);

  useEffect(() => {
    if (!loud) return;
    ring(); vibrate();
    const i = setInterval(() => { ring(); vibrate(); }, 2000);
    return () => clearInterval(i);
  }, [loud, current?.at]);

  const next = moments.find((m) => m.at > now);
  const d = new Date(now);
  const clock = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  const left = next ? Math.max(1, Math.ceil((next.at - now) / MIN)) : 0;

  if (current) {
    return (
      <div className="fixed inset-0 z-50 bg-[#0B2530] text-white font-outfit flex flex-col p-5 overflow-y-auto">
        <p className="text-center text-lg font-bold text-cyan-200 mt-4">Prise de {fmtTime(current.at)}</p>
        <div className="mt-6 space-y-3">
          {current.items.map((i) => (
            <div key={i.id} className="rounded-2xl p-4 bg-white/10" style={{ borderLeft: `8px solid ${i.color}` }}>
              <p className="text-3xl font-extrabold">{i.name}</p>
              {i.dose && <p className="text-2xl font-bold text-cyan-100 mt-1">{i.dose}</p>}
            </div>
          ))}
        </div>
        <div className="mt-auto pt-8 space-y-3">
          <button type="button" className="w-full rounded-full bg-emerald-500 text-white text-2xl font-extrabold py-5 flex items-center justify-center gap-2" onClick={() => onDone(current)}>
            <Check size={28} /> C'est fait
          </button>
          {loud && (
            <button type="button" className="w-full rounded-full border border-white/40 text-white text-lg font-bold py-3 flex items-center justify-center gap-2" onClick={() => setMuted((m) => ({ ...m, [current.at]: true }))}>
              <VolumeX size={20} /> Couper le son
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black text-gray-500 font-outfit flex flex-col items-center justify-center p-6 text-center select-none">
      <p className="text-7xl font-extrabold tabular-nums text-gray-400">{clock}</p>
      {next ? (
        <div className="mt-8">
          <p className="text-sm">Prochaine prise</p>
          <p className="text-3xl font-extrabold tabular-nums text-gray-400">{fmtTime(next.at)}</p>
          <p className="text-sm mt-1">{next.items.map((i) => i.name).join(" + ")} · dans {left < 60 ? `${left} min` : `${Math.floor(left / 60)} h ${String(left % 60).padStart(2, "0")}`}</p>
          {momentSilent(next, plan) && <p className="text-xs mt-1">alerte silencieuse : pas de son</p>}
        </div>
      ) : <p className="mt-8">Plus aucune prise prévue.</p>}
      <p className="text-xs mt-10 max-w-xs leading-relaxed">Laissez l'app ouverte, téléphone branché. Le son passe par le volume multimédia, même en vibreur : montez-le.</p>
      <div className="flex gap-3 mt-5">
        <button type="button" className="rounded-full border border-gray-700 px-4 py-2 text-sm font-bold flex items-center gap-2" onClick={() => { unlockAudio(); ring(); }}><Volume2 size={16} /> Tester le son</button>
        <button type="button" className="rounded-full border border-gray-700 px-4 py-2 text-sm font-bold flex items-center gap-2" onClick={onExit}><X size={16} /> Quitter</button>
      </div>
    </div>
  );
}
