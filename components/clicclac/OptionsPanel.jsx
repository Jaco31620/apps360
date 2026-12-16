"use client";
/*
 * Clic-Clac, super-admin — « Fonctions et réglages » d'un album : le même panneau à la
 * création, dans la fiche et pour les valeurs de départ (même principe que le Jukebox) :
 *  - la VALEUR de chaque réglage, toujours appliquée ;
 *  - le DROIT de l'organisateur : 👤 Modifiable (il le voit et peut le changer) ou
 *    🔒 Figé (il ne le voit pas). Enregistré dans settings.rights.
 * Un réglage sans droit affiché suit la ligne au-dessus de lui.
 */
import { useEffect, useRef, useState } from "react";
import { Card, Row, Sub, Lock, Yes, Pick } from "@/components/admin/OptionRows";
import {
  FRAMES, FILTERS, CROPS, MAX_FRAME_TEXT, RIGHTS, RIGHT_PRESETS, rightsPresetOf,
  LIVE_LAYOUTS, LIVE_TRANSITIONS, LIVE_SPEEDS, LIVE_ORDERS, LIVE_QR_SIZES, liveSpeedLabel,
} from "@/lib/clicclac/settings";

const MODE_CHOICES = [["choice", "Au choix de l'invité"], ["imposed", "Imposé"], ["off", "Désactivés"]];
const CROP_CHOICES = [["free", "Libre (l'invité choisit)"], ["off", "Désactivé"], ...CROPS.filter((c) => c.ratio).map((c) => [c.id, `Imposé ${c.label}`])];
const CAPACITIES = [100, 200, 500, 1000, 2000, 3000, 5000];
const QUOTAS = [0, 5, 10, 15, 20, 30, 50, 100];
const labelOf = (list, id) => list.find((x) => x.id === id)?.label;

/* L'essentiel en quelques mots (fiche repliée) : valeurs appliquées, figées ou non. */
export function activeSummary(s) {
  const mode = (m, list, imposed, none, one, many) => (m === "off" ? none : m === "imposed" ? `${one} : ${labelOf(list, imposed)}` : many);
  return [
    s.moderation ? "Photos validées avant publication" : "Publication directe",
    s.guestQuota ? `${s.guestQuota} photos par invité` : "Photos illimitées par invité",
    mode(s.framesMode, FRAMES, s.imposedFrame, "Sans cadre", "Cadre imposé", "Cadres au choix"),
    mode(s.filtersMode, FILTERS, s.imposedFilter, "Sans filtre", "Filtre imposé", "Filtres au choix"),
    s.stripEnabled && "Bande de 4 photos",
    s.allowImport && "Photos de la galerie",
    `${s.maxPhotos.toLocaleString("fr-FR")} photos au maximum${s.keepHd ? ", en HD" : ""}`,
  ].filter(Boolean);
}

/* onSettings / onLive : seulement ce qui change. live null : pas encore chargé.
 * frameFile : gestion du cadre perso (fiche d'un album existant seulement). */
export default function OptionsPanel({ settings: s, live, onSettings, onLive, frameFile }) {
  const set = (k) => (v) => onSettings({ [k]: v });
  const setLive = (k) => (v) => onLive({ [k]: v });
  const lock = (id) => <Lock label={RIGHTS.find((x) => x.id === id).label} on={!!s.rights[id]} onClick={() => onSettings({ rights: { ...s.rights, [id]: !s.rights[id] } })} />;
  const preset = rightsPresetOf(s.rights);
  // cadre perso : proposé seulement si l'album a son fichier (ou s'il est déjà choisi)
  const frames = FRAMES.filter((f) => f.id !== "custom" || s.customFrame || s.imposedFrame === "custom");
  const withCurrent = (list, v) => [...new Set([...list, v])].sort((a, b) => a - b);

  return (
    <div className="space-y-3 text-sm" style={{ "--opt": "#ff5a5f", "--opt-soft": "#ffb3b5" }}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="inline-flex flex-wrap items-center gap-1.5">
          {RIGHT_PRESETS.map((p) => (
            <button key={p.id} type="button" title={p.hint} aria-pressed={preset === p.id} onClick={() => preset !== p.id && onSettings({ rights: { ...p.rights } })}
              className={`text-xs font-bold px-3 py-1.5 rounded-full ${preset === p.id ? "bg-[#ff5a5f] text-white" : "bg-gray-100 hover:bg-gray-200 text-gray-800"}`}>{p.label}</button>
          ))}
          {!preset && <span className="text-xs text-gray-400">personnalisé</span>}
        </span>
        <p className="text-xs text-gray-500"><b>👤 Modifiable</b> : l'organisateur voit le réglage et peut le changer. <b>🔒 Figé</b> : il ne le voit pas, votre valeur s'applique.</p>
      </div>
      <div className="grid gap-3 lg:grid-cols-2 items-start">
        <div className="space-y-3 min-w-0">
          <Card title="👥 Invités">
            <Row label="Valider les photos avant publication" lock={lock("moderation")}><Yes label="Valider les photos avant publication" on={s.moderation} onChange={set("moderation")} /></Row>
            <Row label="Photos par invité" hint="La borne n'a pas de limite." lock={lock("guestQuota")}>
              <Pick label="Photos par invité" value={s.guestQuota} onChange={set("guestQuota")} choices={withCurrent(QUOTAS, s.guestQuota).map((n) => [n, n ? String(n) : "Illimité"])} />
            </Row>
            <Row label="Télécharger les photos" hint="Une par une." lock={lock("guestDownload")}><Yes label="Télécharger les photos" on={s.guestDownload} onChange={set("guestDownload")} /></Row>
            <Row label="Bande « cabine » de 4 photos" lock={lock("strip")}><Yes label="Bande cabine de 4 photos" on={s.stripEnabled} onChange={set("stripEnabled")} /></Row>
            <Row label="Ajouter des photos de sa galerie" lock={lock("import")}><Yes label="Ajouter des photos de sa galerie" on={s.allowImport} onChange={set("allowImport")} /></Row>
            <Sub off={!s.allowImport}>
              <Row label="Plusieurs à la fois" hint="Envoi direct, sans passer par l'édition."><Yes label="Plusieurs à la fois" on={s.importMany} onChange={set("importMany")} /></Row>
            </Sub>
          </Card>

          <Card title="📺 Écran d'affichage">
            {!live ? <p className="py-3 text-gray-400">Chargement…</p> : (
              <>
                <Row label="Affichage" hint="Le droit vaut pour tout ce bloc. Pause et choix des photos restent toujours sur la télécommande." lock={lock("live")}>
                  <Pick label="Affichage" value={live.layout} onChange={setLive("layout")} choices={LIVE_LAYOUTS} />
                </Row>
                <Sub off={live.layout !== "single"}>
                  <Row label="Transition"><Pick label="Transition" value={live.transition} onChange={setLive("transition")} choices={LIVE_TRANSITIONS} /></Row>
                </Sub>
                <Row label={liveSpeedLabel(live.layout)}><Pick label={liveSpeedLabel(live.layout)} value={live.speed} onChange={setLive("speed")} choices={LIVE_SPEEDS.map((n) => [n, `${n} s`])} /></Row>
                <Row label="Ordre"><Pick label="Ordre" value={live.order} onChange={setLive("order")} choices={LIVE_ORDERS} /></Row>
                <Row label="Nouvelles photos en priorité" hint="Avec un bandeau."><Yes label="Nouvelles photos en priorité" on={live.newFirst} onChange={setLive("newFirst")} /></Row>
                <Row label="Prénom et légende"><Yes label="Prénom et légende" on={live.captions} onChange={setLive("captions")} /></Row>
                <Row label="QR code pour participer"><Yes label="QR code pour participer" on={live.qr} onChange={setLive("qr")} /></Row>
                <Sub off={!live.qr}>
                  <Row label="Taille du QR code"><Pick label="Taille du QR code" value={live.qrSize} onChange={setLive("qrSize")} choices={LIVE_QR_SIZES} /></Row>
                </Sub>
              </>
            )}
          </Card>
        </div>

        <div className="space-y-3 min-w-0">
          <Card title="🖼️ Cadres">
            <Row label="Cadres" lock={lock("frames")}><Pick label="Cadres" value={s.framesMode} onChange={set("framesMode")} choices={MODE_CHOICES} /></Row>
            {s.framesMode === "choice" && <Chips list={frames} value={s.frames} onChange={set("frames")} />}
            {s.framesMode === "imposed" && (
              <Row label="Cadre imposé"><Pick label="Cadre imposé" value={s.imposedFrame} onChange={set("imposedFrame")} choices={frames.map((f) => [f.id, f.label])} /></Row>
            )}
            <Row label="Cadre perso" hint={s.rights.frames ? "PNG transparent, 3 Mo max. Modifiable : l'organisateur peut envoyer le sien." : "PNG transparent, 3 Mo max. Les cadres sont figés : l'organisateur ne peut pas en envoyer."} lock={s.rights.frames ? lock("customFrame") : null}>
              {frameFile && <FrameFile has={!!s.customFrame} {...frameFile} />}
            </Row>
            <Row label="Texte et couleur" hint="Couleur : ruban adhésif, confettis, timbre." lock={lock("frameStyle")}>
              <Color value={s.frameAccent} onChange={set("frameAccent")} />
              <Pick label="Texte sur les cadres" value={s.frameText} onChange={set("frameText")} choices={[["none", "Sans texte"], ["date", "Date"], ["free", "Texte libre"]]} />
            </Row>
            {s.frameText === "free" && <FreeText value={s.frameFreeText} onChange={set("frameFreeText")} />}
          </Card>

          <Card title="📦 Capacité">
            <Row label="Photos au maximum" hint="Réservé au super-admin, comme la HD.">
              <Pick label="Photos au maximum" value={s.maxPhotos} onChange={set("maxPhotos")} choices={withCurrent(CAPACITIES, s.maxPhotos).map((n) => [n, n.toLocaleString("fr-FR")])} />
            </Row>
            <Row label="Garder la HD" hint="Pour l'impression."><Yes label="Garder la HD" on={s.keepHd} onChange={set("keepHd")} /></Row>
          </Card>

          <Card title="🎨 Retouche">
            <Row label="Recadrage" hint="Un format imposé donne un album homogène." lock={lock("crop")}><Pick label="Recadrage" value={s.crop} onChange={set("crop")} choices={CROP_CHOICES} /></Row>
            <Row label="Filtres" lock={lock("filters")}><Pick label="Filtres" value={s.filtersMode} onChange={set("filtersMode")} choices={MODE_CHOICES} /></Row>
            {s.filtersMode === "choice" && <Chips list={FILTERS} value={s.filters} onChange={set("filters")} />}
            {s.filtersMode === "imposed" && (
              <Row label="Filtre imposé"><Pick label="Filtre imposé" value={s.imposedFilter} onChange={set("imposedFilter")} choices={FILTERS.map((f) => [f.id, f.label])} /></Row>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

/* Choix proposés aux invités : au moins un. */
function Chips({ list, value, onChange }) {
  return (
    <div className="flex flex-wrap gap-1.5 py-2">
      {list.map((x) => {
        const on = value.includes(x.id);
        return (
          <button key={x.id} type="button" aria-pressed={on} disabled={on && value.length === 1} onClick={() => onChange(on ? value.filter((id) => id !== x.id) : [...value, x.id])}
            className={`text-xs font-bold px-2.5 py-1.5 rounded-full ${on ? "bg-[#ff5a5f] text-white" : "bg-gray-100 hover:bg-gray-200 text-gray-500"}`}>{on ? "✓ " : ""}{x.label}</button>
        );
      })}
    </div>
  );
}

/* Valeur en cours de saisie : transmise une fois la saisie finie. */
function useDraft(value, onChange) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return { v, setV, done: () => { if (v !== value) onChange(v); } };
}

function FreeText({ value, onChange }) {
  const { v, setV, done } = useDraft(value, onChange);
  return (
    <div className="py-2">
      <input value={v} maxLength={MAX_FRAME_TEXT} onChange={(e) => setV(e.target.value)} onBlur={done} aria-label="Texte libre sur les cadres" placeholder="Ex. Léa & Tom · 20.11.26"
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
        className="w-full border-2 border-gray-200 rounded-xl px-3 py-1.5 focus:border-[#ff5a5f] outline-none" />
    </div>
  );
}

/* Le sélecteur de couleur envoie chaque nuance survolée : on attend que le choix se pose. */
function Color({ value, onChange }) {
  const [v, setV] = useState(value);
  const timer = useRef(null);
  useEffect(() => { if (!timer.current) setV(value); }, [value]);
  const change = (c) => {
    setV(c);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; onChange(c); }, 400);
  };
  return <input type="color" value={v} onChange={(e) => change(e.target.value)} aria-label="Couleur de l'événement" className="w-8 h-8 shrink-0 cursor-pointer" />;
}

function FrameFile({ has, upload, remove }) {
  const ref = useRef(null);
  const btn = "text-xs font-bold px-2.5 py-1.5 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-700";
  return (
    <>
      <input ref={ref} type="file" accept="image/png" className="hidden" onChange={(e) => { if (e.target.files?.[0]) upload(e.target.files[0]); e.target.value = ""; }} />
      <button type="button" onClick={() => ref.current?.click()} className={btn}>{has ? "Changer" : "Envoyer"}</button>
      {has && <button type="button" onClick={remove} className="text-xs text-red-500 underline">Retirer</button>}
    </>
  );
}
