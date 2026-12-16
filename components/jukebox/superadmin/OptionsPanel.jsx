"use client";
/*
 * Super-admin — « Fonctions et réglages » d'un jukebox : le même panneau à la création,
 * dans la fiche et pour les valeurs par défaut. Deux notions séparées pour chaque ligne :
 *  - sa VALEUR (votes Oui / Non, ambiance, fondu…), réglée ici et toujours appliquée ;
 *  - le DROIT de l'organisateur : 👤 Modifiable (il voit le réglage et peut le changer)
 *    ou 🔒 Figé (il ne le voit pas). Enregistré dans `features`, la valeur dans `options`.
 * Les réglages qui dépendent d'un autre sont en retrait dessous, et grisés (jamais cachés)
 * quand ils ne servent pas.
 */
import { MAX_CHOICES, maxLabel, SEARCH_MODES, FADE_CHOICES, AUTHOR_REVEAL_CHOICES, FEATURES, FEATURE_PRESETS, presetOf, allowedModes, clampMode, MODE_FEATURE, THEMES, SOIREE_DEFAULTS } from "@/lib/jukebox";
import { Card, Row, Sub, Lock, Always, Yes, Seg, Pick } from "@/components/admin/OptionRows";
import { BLIND_MODES, BLIND_REVEAL_CHOICES, BLIND_AFTER_CHOICES, BLIND_LANGS, BLIND_HARD_CHOICES } from "@/lib/jukeboxBlind";

/* Raccourcis « Simple » / « Complet » : cochent toute la liste, modifiable ensuite une par une. */
export function FeaturePresets({ value, onChange }) {
  const cur = presetOf(value);
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {FEATURE_PRESETS.map((p) => (
        <button key={p.id} type="button" title={p.hint} aria-pressed={cur === p.id} onClick={() => cur !== p.id && onChange({ ...p.features }, p)}
          className={`text-xs font-bold px-3 py-1.5 rounded-full ${cur === p.id ? "bg-fuchsia-600 text-white" : "bg-gray-100 hover:bg-gray-200 text-gray-800"}`}>{p.label}</button>
      ))}
      {!cur && <span className="text-xs text-gray-400">personnalisé</span>}
    </span>
  );
}

/* Version courte, sans les valeurs (codes d'activation, demandes d'accès) : ce que l'organisateur
 * pourra voir et régler. onChange(liste complète, fonction changée ou raccourci). */
export function FeatureChips({ value, onChange }) {
  return (
    <div className="space-y-2">
      <FeaturePresets value={value} onChange={onChange} />
      <div className="flex flex-wrap gap-1.5">
        {FEATURES.map((f) => {
          const on = !!value?.[f.id];
          return (
            <button key={f.id} type="button" aria-pressed={on} title={f.hint} onClick={() => onChange({ ...value, [f.id]: !on }, f)}
              className={`text-xs font-bold px-3 py-1.5 rounded-full whitespace-nowrap ${on ? "bg-fuchsia-100 text-fuchsia-700" : "bg-gray-100 text-gray-400 line-through"}`}>
              {f.icon} {f.label}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-gray-400">Les valeurs de départ (votes, ambiance, fondu…) viennent de ⚙️ Réglages › Nouveaux jukebox.</p>
    </div>
  );
}

/* Ce qui est actif, en quelques mots (fiche repliée) : valeurs appliquées, figées ou non. */
export function activeSummary(features, options) {
  const f = features || {}, o = options || {};
  return [
    f.search ? "Catalogue + recherche" : "Catalogue seul",
    ...SEARCH_MODES.filter((m) => allowedModes(f).includes(m.id)).map((m) => m.label),
    o.dedications && "Dédicaces",
    o.votes && "Votes",
    o.distance && "Écoute à distance",
    f.blindtest && "Blind test",
    f.history && "Historique",
    f.phonePlayer && "Téléphone lecteur",
    o.palette && `Thème ${THEMES.find((t) => t.id === o.palette)?.label}`,
  ].filter(Boolean);
}

/* onFeatures(liste complète, fonction changée ou raccourci) ; onOptions(seulement ce qui change). */
export default function OptionsPanel({ features, options, onFeatures, onOptions }) {
  const f = features || {};
  const v = { ...SOIREE_DEFAULTS, ...options, blind: { ...SOIREE_DEFAULTS.blind, ...options?.blind } };
  const feat = (id) => onFeatures({ ...f, [id]: !f[id] }, FEATURES.find((x) => x.id === id));
  const set = (k) => (val) => onOptions({ [k]: val });
  const blind = (k) => (val) => onOptions({ blind: { [k]: val } });
  const lock = (id) => <Lock label={FEATURES.find((x) => x.id === id).label} on={!!f[id]} onClick={() => feat(id)} />;
  const modes = allowedModes(f);
  const num = (list) => list.map((c) => [c.v, c.label]);

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <FeaturePresets value={f} onChange={onFeatures} />
        <p className="text-xs text-gray-500"><b>👤 Modifiable</b> : l'organisateur voit le réglage et peut le changer. <b>🔒 Figé</b> : il ne le voit pas, votre valeur s'applique.</p>
      </div>
      <div className="grid gap-3 lg:grid-cols-2 items-start">
        <div className="space-y-3">
          <Card title="🎬 Musique">
            <Row label="Titres proposés" hint={f.search ? "Le catalogue, plus les titres cherchés ailleurs et les liens YouTube." : "Seulement les titres validés, pour l'organisateur aussi."}>
              <Seg value={!!f.search} onChange={() => feat("search")} choices={[[false, "Catalogue seul"], [true, "Catalogue + recherche"]]} />
            </Row>
            <Sub off={!f.search}>
              <Row label="Recherche ouverte aux invités" hint="Sinon, réservée à l'organisateur." lock={<Always />}><Yes label="Recherche ouverte aux invités" on={v.guestSearch} onChange={set("guestSearch")} /></Row>
            </Sub>
            <Row label="Versions permises" hint="Au moins une. À partir de deux, l'organisateur choisit.">
              <div className="flex flex-wrap gap-1 justify-end">
                {SEARCH_MODES.map((m) => {
                  const on = modes.includes(m.id);
                  return (
                    <button key={m.id} type="button" aria-pressed={on} disabled={on && modes.length === 1} onClick={() => feat(MODE_FEATURE[m.id])}
                      className={`text-xs font-bold px-2.5 py-1.5 rounded-full ${on ? "bg-fuchsia-600 text-white" : "bg-gray-100 hover:bg-gray-200 text-gray-500"}`}>{on ? "✓ " : ""}{m.label}</button>
                  );
                })}
              </div>
            </Row>
            <Sub off={modes.length < 2}>
              <Row label="Version jouée" lock={modes.length > 1 ? <Always /> : null}>
                <Pick label="Version jouée" value={clampMode(v.searchMode, f)} onChange={set("searchMode")} choices={SEARCH_MODES.filter((m) => modes.includes(m.id)).map((m) => [m.id, m.label])} />
              </Row>
            </Sub>
          </Card>

          <Card title="👥 Invités">
            <Row label="Titres en attente par invité" lock={<Always />}>
              <Pick label="Titres en attente par invité" value={v.maxPerParticipant} onChange={set("maxPerParticipant")} choices={MAX_CHOICES.map((n) => [n, maxLabel(n)])} />
            </Row>
            <Row label="💌 Dédicaces" lock={lock("dedications")}><Yes label="Dédicaces" on={v.dedications} onChange={set("dedications")} /></Row>
            <Row label="❤️ Votes et palmarès" lock={lock("votes")}><Yes label="Votes et palmarès" on={v.votes} onChange={set("votes")} /></Row>
          </Card>

          <Card title="📺 Affichage">
            <Row label="🎨 Thème" hint={f.theme ? "L'organisateur change l'ambiance, et ajoute titre, message et logo." : "Ambiance de couleurs de l'écran et des invités."} lock={lock("theme")}>
              <span className="inline-flex items-center gap-2">
                <span aria-hidden className="w-6 h-6 rounded-full border border-gray-200 shrink-0" style={{ background: THEMES.find((t) => t.id === v.palette)?.guestBg }} />
                <Pick label="Thème" value={v.palette} onChange={set("palette")} choices={THEMES.map((t) => [t.id, t.label])} />
              </span>
            </Row>
            <Row label="🎧 Écoute à distance" hint="Le lien de l'écran propose « 🔊 Écouter ici »." lock={lock("distance")}><Yes label="Écoute à distance" on={v.distance} onChange={set("distance")} /></Row>
          </Card>
        </div>

        <div className="space-y-3">
          <Card title="🎚️ Réglages fins">
            <Row label="Nom de l'invité affiché" lock={lock("authorReveal")}><Pick label="Nom de l'invité affiché" value={v.authorReveal} onChange={set("authorReveal")} choices={num(AUTHOR_REVEAL_CHOICES)} /></Row>
            <Row label="File à suivre sur l'écran" lock={lock("screenQueue")}><Yes label="File à suivre sur l'écran" on={v.screenQueue} onChange={set("screenQueue")} /></Row>
            <Row label="File visible par les invités" lock={lock("guestQueue")}><Yes label="File visible par les invités" on={v.guestQueue} onChange={set("guestQueue")} /></Row>
            <Row label="Fondu enchaîné" lock={lock("fade")}><Pick label="Fondu enchaîné" value={v.fade} onChange={set("fade")} choices={FADE_CHOICES.map((n) => [n, n ? `${n} s` : "Non"])} /></Row>
            <Row label="File équitable" hint="Les titres alternent entre les invités." lock={lock("fairQueue")}><Yes label="File équitable" on={v.fairQueue} onChange={set("fairQueue")} /></Row>
          </Card>

          <Card title="🎛️ Outils de l'organisateur">
            <Row label="🕘 Historique" hint="Titres joués, export, rejouer."><Yes label="Historique" on={!!f.history} onChange={() => feat("history")} /></Row>
            <Row label="📱 Jouer la musique sur son téléphone" hint="Sinon, le téléphone est seulement une télécommande."><Yes label="Jouer la musique sur son téléphone" on={!!f.phonePlayer} onChange={() => feat("phonePlayer")} /></Row>
            <Row label="🕵️ Blind test"><Yes label="Blind test" on={!!f.blindtest} onChange={() => feat("blindtest")} /></Row>
            <Sub off={!f.blindtest} note="Valeurs de départ, que l'organisateur peut changer.">
              <Row label="Façon de jouer"><Pick label="Façon de jouer" value={v.blind.mode} onChange={blind("mode")} choices={BLIND_MODES.map((m) => [m.id, m.label])} /></Row>
              <Row label="Dévoiler la réponse"><Pick label="Dévoiler la réponse" value={v.blind.reveal} onChange={blind("reveal")} choices={num(BLIND_REVEAL_CHOICES)} /></Row>
              <Row label="Titre suivant"><Pick label="Titre suivant" value={v.blind.after} onChange={blind("after")} choices={num(BLIND_AFTER_CHOICES)} /></Row>
              <Row label="Titres piochés"><Pick label="Titres piochés" value={v.blind.lang} onChange={blind("lang")} choices={BLIND_LANGS.map((l) => [l.id, l.label])} /></Row>
              <Row label="Titres difficiles"><Pick label="Titres difficiles" value={v.blind.hard || 0} onChange={blind("hard")} choices={BLIND_HARD_CHOICES.map((c) => [c.v, c.v ? `Au plus ${c.label}` : "Exclus"])} /></Row>
            </Sub>
          </Card>
        </div>
      </div>
    </div>
  );
}
