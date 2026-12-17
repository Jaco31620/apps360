/*
 * Mentions légales : éditeur commun à apps360.fr (app/mentions-legales) et à
 * perf360.fr (lib/perf360Legal.js, servi par le middleware). Chaque page ne
 * nomme que son propre site (consigne du 17/12/2026). Un champ vide (null) n'est
 * pas affiché.
 */
export const EDITOR = {
  name: "COMDEV",
  form: "SARL unipersonnelle (EURL)",
  capital: null,        // volontairement non affiché pour le moment (17/12/2026)
  address: null,        // adresse du siège : idem
  siren: "834 638 850",
  siret: "834 638 850 00018",
  vat: "FR78834638850",
  director: "Jacques-Olivier BARRAL",
};
export const HOST = "Vercel Inc.";

/* Lignes « Éditeur » (libellé, valeur), sans les champs vides. */
export const editorLines = () => [
  ["Raison sociale", EDITOR.name],
  ["Forme", EDITOR.capital ? `${EDITOR.form} au capital de ${EDITOR.capital}` : EDITOR.form],
  ["Siège social", EDITOR.address],
  ["SIREN", EDITOR.siren],
  ["SIRET", EDITOR.siret],
  ["TVA intracommunautaire", EDITOR.vat],
].filter(([, v]) => v);
