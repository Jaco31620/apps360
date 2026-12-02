-- Jukebox (/jukebox) — tables.
-- À exécuter une fois dans Supabase → SQL Editor.
-- RLS activée sans policy (deny-all) : tous les accès
-- passent par les routes serveur /api/jukebox/*
-- (clé service_role), comme pour le nuage de mots.

create table if not exists public.jukebox_sessions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  admin_hash text not null,
  status text not null default 'open',
  max_per_participant int not null default 3,
  created_at timestamptz not null default now()
);

create table if not exists public.jukebox_tracks (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null
    references public.jukebox_sessions(id)
    on delete cascade,
  video_id text not null,
  title text not null,
  channel text,
  thumb text,
  duration int,
  participant_id text not null,
  author text,
  status text not null default 'queued',
  position double precision not null,
  created_at timestamptz not null default now(),
  played_at timestamptz
);

create index if not exists jukebox_tracks_idx
  on public.jukebox_tracks(session_id, status, position);

-- Cache des recherches YouTube (quota limité).
create table if not exists public.jukebox_cache (
  q text primary key,
  results jsonb not null,
  created_at timestamptz not null default now()
);

-- Réglages (clé API YouTube si absente des variables d'env).
create table if not exists public.jukebox_config (
  key text primary key,
  value text not null
);

alter table public.jukebox_sessions enable row level security;
alter table public.jukebox_tracks enable row level security;
alter table public.jukebox_cache enable row level security;
alter table public.jukebox_config enable row level security;

grant all on public.jukebox_sessions to service_role;
grant all on public.jukebox_tracks to service_role;
grant all on public.jukebox_cache to service_role;
grant all on public.jukebox_config to service_role;

-- v2 (30/10/2026) : versions karaoké en priorité (choix de la régie).
alter table public.jukebox_sessions
  add column if not exists karaoke boolean not null default false;

-- v3 (30/10/2026) : options d'affichage (file sur l'écran / chez les invités).
alter table public.jukebox_sessions
  add column if not exists options jsonb not null default '{}'::jsonb;

-- v4 (30/10/2026) : position de lecture de la régie (écran synchronisé).
alter table public.jukebox_sessions
  add column if not exists playback jsonb;

-- v5 (30/10/2026) : ordres de la télécommande (pause, lecture, volume).
alter table public.jukebox_sessions
  add column if not exists command jsonb;

-- v6 (30/10/2026) : dédicaces.
alter table public.jukebox_tracks
  add column if not exists dedication text;

-- v7 (30/10/2026) : mémoire « titre Deezer → vidéo YouTube »,
-- revérifiée chaque nuit (règle YouTube des 30 jours).
create table if not exists public.jukebox_songs (
  key text primary key,
  video_id text not null,
  duration int,
  checked_at timestamptz not null default now()
);
create index if not exists jukebox_songs_checked_idx
  on public.jukebox_songs(checked_at);
alter table public.jukebox_songs enable row level security;
grant all on public.jukebox_songs to service_role;

-- v8 (30/10/2026) : libellé lisible des titres mémorisés (super-admin).
alter table public.jukebox_songs
  add column if not exists label text;

-- v9 (30/10/2026) : vidéos validées à la main (super-admin / régie).
alter table public.jukebox_songs
  add column if not exists validated boolean not null default false;

-- v10 (31/10/2026) : blind test.
-- Titres de la mémoire utilisables en blind test automatique.
alter table public.jukebox_songs
  add column if not exists blind boolean not null default false;
-- Réponses des invités (une ligne par invité et par titre).
create table if not exists public.jukebox_answers (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null
    references public.jukebox_sessions(id)
    on delete cascade,
  track_id uuid not null,
  participant_id text not null,
  author text not null,
  artist_ok boolean not null default false,
  title_ok boolean not null default false,
  points int not null default 0,
  attempts int not null default 0,
  last_answer text,
  created_at timestamptz not null default now(),
  unique (track_id, participant_id)
);
create index if not exists jukebox_answers_session_idx
  on public.jukebox_answers(session_id);
alter table public.jukebox_answers enable row level security;
grant all on public.jukebox_answers to service_role;

-- v11 (31/10/2026) : vidéo disparue d'un titre validé / blind test
-- (gardé « à remplacer » au lieu d'être oublié).
alter table public.jukebox_songs
  add column if not exists missing boolean not null default false;

-- v12 (31/10/2026) : enrichissement de la mémoire (filtres du blind test).
-- Année de première sortie, langue des paroles, pays de l'artiste,
-- chanson française ou non (null : inconnu), date d'enrichissement.
alter table public.jukebox_songs
  add column if not exists year int;
alter table public.jukebox_songs
  add column if not exists lang text;
alter table public.jukebox_songs
  add column if not exists country text;
alter table public.jukebox_songs
  add column if not exists fr boolean;
alter table public.jukebox_songs
  add column if not exists enriched_at timestamptz;

-- v13 (31/10/2026) : étiquette « avec paroles » (la vidéo retenue affiche
-- les paroles), devinée d'après le titre YouTube, corrigée en super-admin.
alter table public.jukebox_songs
  add column if not exists lyrics boolean not null default false;

-- v14 (31/10/2026) : priorités de la revue des titres. Nombre de
-- passages en soirée, popularité Deezer (rank, à l'enrichissement).
alter table public.jukebox_songs
  add column if not exists plays int not null default 0;
alter table public.jukebox_songs
  add column if not exists rank int;

-- v15 (31/10/2026) : blind test, tous les essais d'un invité pour un titre
-- ([{ a: réponse, artist, title }]), affichés en régie.
alter table public.jukebox_answers
  add column if not exists tries jsonb not null default '[]';

-- v16 (01/11/2026) : accès régie. Code régie à 6 chiffres par soirée
-- (avec blocage après 5 essais ratés) et un jeton par appareil.
alter table public.jukebox_sessions
  add column if not exists regie_code text;
alter table public.jukebox_sessions
  add column if not exists regie_fails int not null default 0;
alter table public.jukebox_sessions
  add column if not exists regie_locked_until timestamptz;
create table if not exists public.jukebox_devices (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null
    references public.jukebox_sessions(id)
    on delete cascade,
  token_hash text not null unique,
  label text,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create index if not exists jukebox_devices_session_idx
  on public.jukebox_devices(session_id);
alter table public.jukebox_devices enable row level security;
grant all on public.jukebox_devices to service_role;

-- v17 (01/11/2026) : titre et chaîne d'origine de la vidéo YouTube retenue
-- (affichés en petit dans le super-admin sous le libellé Deezer).
alter table public.jukebox_songs
  add column if not exists video_title text;
alter table public.jukebox_songs
  add column if not exists video_channel text;
alter table public.jukebox_tracks
  add column if not exists video_title text;

-- v18 (01/11/2026) : gestion de la mémoire. Texte corrigé à la main
-- (interprète, titre), durée du titre Deezer (vidéos suspectes),
-- doublons fusionnés (alias vers la ligne gardée), date d'ajout.
alter table public.jukebox_songs
  add column if not exists artist_fix text;
alter table public.jukebox_songs
  add column if not exists title_fix text;
alter table public.jukebox_songs
  add column if not exists song_duration int;
alter table public.jukebox_songs
  add column if not exists merged_into text;
alter table public.jukebox_songs
  add column if not exists created_at timestamptz;
update public.jukebox_songs
  set created_at = checked_at
  where created_at is null;
alter table public.jukebox_songs
  alter column created_at set default now();

-- v19 (01/11/2026) : codes d'activation individuels (mode de création
-- « Avec un code »). Un code par organisateur : nombre de soirées
-- (null = illimité), expiration, désactivation, fonctions des soirées
-- créées avec ce code. Les soirées gardent le lien vers leur code dans
-- options (organizer, activationId) : pas de colonne à ajouter.
create table if not exists public.jukebox_activations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  label text not null,
  max_parties int,
  used int not null default 0,
  expires_at timestamptz,
  revoked_at timestamptz,
  features jsonb,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
alter table public.jukebox_activations enable row level security;
grant all on public.jukebox_activations to service_role;

-- v20 (01/11/2026) : rognage des vidéos (habillage au début ou à la fin :
-- intro, logo, scène parlée…). Par vidéo YouTube : la partie gardée va de
-- start_at à end_at (secondes, end_at null = jusqu'au bout). source :
-- manual (réglé à la main) ou sponsorblock (suggestion acceptée).
create table if not exists public.jukebox_trims (
  video_id text primary key,
  start_at real not null default 0,
  end_at real,
  source text not null default 'manual',
  updated_at timestamptz not null default now()
);
alter table public.jukebox_trims enable row level security;
grant all on public.jukebox_trims to service_role;

-- v21 (01/11/2026) : historique des changements de vidéo d'un titre de la
-- mémoire. « Mauvaise vidéo ? » en soirée : sur un titre validé par le
-- super-admin, le changement est seulement PROPOSÉ (status proposed) ;
-- sinon il est appliqué (applied), avec la trace de qui l'a fait et quand.
-- Le super-admin adopte / refuse les propositions, ou revient en arrière.
create table if not exists public.jukebox_video_changes (
  id uuid primary key default gen_random_uuid(),
  song_key text not null,
  old_video text,
  new_video text not null,
  new_title text,
  new_channel text,
  new_duration int,
  status text not null default 'applied',
  by_super boolean not null default false,
  session_code text,
  session_name text,
  organizer text,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists jukebox_video_changes_key_idx
  on public.jukebox_video_changes(song_key);
create index if not exists jukebox_video_changes_status_idx
  on public.jukebox_video_changes(status);
alter table public.jukebox_video_changes enable row level security;
grant all on public.jukebox_video_changes to service_role;

-- v22 (01/11/2026) : audit. Compteur atomique pour limiter les abus
-- (essais du code régie, ajouts / recherches qui consomment le quota
-- YouTube, connexion super-admin) : jukebox_hit(clé, fenêtre en s) renvoie
-- le nombre d'appels dans la fenêtre en cours. + index manquants.
create table if not exists public.jukebox_rate (
  k text primary key,
  n int not null default 0,
  until timestamptz not null
);
alter table public.jukebox_rate enable row level security;
grant all on public.jukebox_rate to service_role;

create or replace function public.jukebox_hit(p_key text, p_window_s int)
returns int language sql security definer set search_path = public as $$
  insert into public.jukebox_rate as r (k, n, until)
  values (p_key, 1, now() + make_interval(secs => p_window_s))
  on conflict (k) do update set
    n = case when r.until < now() then 1 else r.n + 1 end,
    until = case when r.until < now() then now() + make_interval(secs => p_window_s) else r.until end
  returning n;
$$;
revoke all on function public.jukebox_hit(text, int) from public, anon, authenticated;
grant execute on function public.jukebox_hit(text, int) to service_role;

create index if not exists jukebox_songs_video_idx on public.jukebox_songs(video_id);
create index if not exists jukebox_cache_created_idx on public.jukebox_cache(created_at);
create index if not exists jukebox_answers_session_idx on public.jukebox_answers(session_id);

-- v23 (01/11/2026) : demandes d'accès (formulaire de /jukebox). Chaque
-- demande attend la validation du super-admin (onglet Demandes) ; validée,
-- elle crée un code d'activation envoyé par e-mail au demandeur.
-- status : pending | approved | rejected.
create table if not exists public.jukebox_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  event_date text,
  guests text,
  message text,
  status text not null default 'pending',
  activation_id uuid,
  created_at timestamptz not null default now(),
  handled_at timestamptz
);
alter table public.jukebox_requests enable row level security;
grant all on public.jukebox_requests to service_role;

-- v24 (01/11/2026) : durée d'utilisation des soirées créées avec un code
-- d'activation (jours à partir de la création, null = sans limite), héritée
-- par ces soirées (options.validDays). Le nom de colonne est historique.
alter table public.jukebox_activations
  add column if not exists retention_days int;

-- v25 (02/11/2026) : e-mail du demandeur gardé sur son code d'activation
-- (demande validée) : renvoi du code, accès envoyés à la création d'une
-- soirée, recherche d'un client par e-mail.
alter table public.jukebox_activations
  add column if not exists email text;

-- v26 (02/11/2026) : ISRC (identifiant international de l'enregistrement,
-- donné par Deezer) sur la mémoire des titres : la même chanson sous
-- plusieurs fiches Deezer (album, single, best-of…) est reconnue et reprend
-- la vidéo déjà connue (validée d'abord). "" = Deezer n'en a pas.
alter table public.jukebox_songs
  add column if not exists isrc text;
create index if not exists jukebox_songs_isrc_idx
  on public.jukebox_songs (isrc) where isrc is not null and isrc <> '';

-- v27 (02/11/2026) : journal d'événements des soirées (qui a fait quoi et
-- quand : ajouts, sauts, pause, son pris sur un appareil, blind test,
-- erreurs du lecteur). Supprimé avec la soirée. Accès serveur seulement.
create table if not exists public.jukebox_events (
  id bigserial primary key,
  session_id uuid not null references public.jukebox_sessions(id) on delete cascade,
  at timestamptz not null default now(),
  kind text not null,
  actor text,
  data jsonb
);
create index if not exists jukebox_events_session_idx
  on public.jukebox_events (session_id, at desc);
alter table public.jukebox_events enable row level security;
grant all on public.jukebox_events to service_role;
grant usage, select on sequence public.jukebox_events_id_seq to service_role;

-- v28 (03/11/2026) : refonte du catalogue des titres — CHANSON / VERSIONS /
-- FICHES DEEZER (remplace jukebox_songs, gardée en sauvegarde).
--  - jukebox_works : la chanson (texte, ISRC, année, langue, blind test,
--    écoutes) ;
--  - jukebox_work_aliases : chaque fiche Deezer (album, single, best-of…)
--    pointe vers sa chanson ;
--  - jukebox_versions : une vidéo par chanson et par version
--    (normal = paroles, clip, karaoke), avec sa validation.
--  - vue jukebox_catalog : une ligne par version, aux colonnes de l'ancienne
--    table (lecture), clé « w:<chanson>:<version> ».
-- Remplissage : bouton « Migrer le catalogue » du super-admin.
create table if not exists public.jukebox_works (
  id uuid primary key default gen_random_uuid(),
  label text,
  artist_fix text,
  title_fix text,
  isrc text,
  song_duration int,
  year int,
  lang text,
  country text,
  fr boolean,
  enriched_at timestamptz,
  rank int,
  plays int not null default 0,
  blind boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists jukebox_works_isrc_idx on public.jukebox_works (isrc) where isrc is not null and isrc <> '';
alter table public.jukebox_works enable row level security;

create table if not exists public.jukebox_work_aliases (
  deezer_id bigint primary key,
  work_id uuid not null references public.jukebox_works(id) on delete cascade,
  label text,
  song_duration int,
  isrc text,
  created_at timestamptz not null default now()
);
create index if not exists jukebox_work_aliases_work_idx on public.jukebox_work_aliases (work_id);
alter table public.jukebox_work_aliases enable row level security;

create table if not exists public.jukebox_versions (
  work_id uuid not null references public.jukebox_works(id) on delete cascade,
  kind text not null check (kind in ('normal', 'clip', 'karaoke')),
  video_id text not null,
  duration int,
  video_title text,
  video_channel text,
  lyrics boolean not null default false,
  validated boolean not null default false,
  missing boolean not null default false,
  confidence int,
  source text,
  checked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (work_id, kind)
);
create index if not exists jukebox_versions_video_idx on public.jukebox_versions (video_id);
create index if not exists jukebox_versions_checked_idx on public.jukebox_versions (checked_at);
alter table public.jukebox_versions enable row level security;

-- vue de lecture : droits de l'appelant (RLS des tables : serveur seulement)
create or replace view public.jukebox_catalog with (security_invoker = true) as
select
  'w:' || w.id || ':' || v.kind as key,
  w.id as work_id,
  v.kind as mode,
  (select min(a.deezer_id) from public.jukebox_work_aliases a where a.work_id = w.id) as deezer_id,
  v.video_id, v.duration, v.video_title, v.video_channel, v.lyrics, v.validated, v.missing,
  v.confidence, v.source, v.checked_at, v.created_at,
  w.label, w.artist_fix, w.title_fix, w.isrc, w.song_duration, w.year, w.lang, w.country, w.fr,
  w.enriched_at, w.rank, w.plays, w.blind,
  null::text as merged_into
from public.jukebox_versions v
join public.jukebox_works w on w.id = v.work_id;
revoke all on public.jukebox_catalog from anon, authenticated;
-- droits du serveur (nouvelles tables depuis le 30/10/2026 : GRANT explicite),
-- y compris le journal v27 créé sans
grant all on public.jukebox_works to service_role;
grant all on public.jukebox_work_aliases to service_role;
grant all on public.jukebox_versions to service_role;
grant select on public.jukebox_catalog to service_role;
grant all on public.jukebox_events to service_role;
grant usage, select on sequence public.jukebox_events_id_seq to service_role;

-- v29 (04/11/2026) : rognage par usage — une même vidéo peut être rognée pour
-- la version paroles (blind test) et gardée entière pour la version clip.
-- kind '' = commun à toutes les versions (réglages existants), sinon
-- normal / clip / karaoke (réglage propre, prioritaire).
alter table public.jukebox_trims add column if not exists kind text not null default '';
alter table public.jukebox_trims drop constraint if exists jukebox_trims_pkey;
alter table public.jukebox_trims add primary key (video_id, kind);

-- v30 (05/11/2026) : difficulté au blind test (étiquette de la CHANSON).
-- 0 = normal (par défaut), 2 = très difficile (🎓) : exclu de la pioche, sauf
-- si la soirée l'inclut (au plus 1 titre sur N). difficulty_checked : niveau
-- décidé dans le super-admin (le titre ne revient plus dans « À reclasser »).
alter table public.jukebox_works add column if not exists difficulty smallint not null default 0;
alter table public.jukebox_works add column if not exists difficulty_checked boolean not null default false;
create or replace view public.jukebox_catalog with (security_invoker = true) as
select
  'w:' || w.id || ':' || v.kind as key,
  w.id as work_id,
  v.kind as mode,
  (select min(a.deezer_id) from public.jukebox_work_aliases a where a.work_id = w.id) as deezer_id,
  v.video_id, v.duration, v.video_title, v.video_channel, v.lyrics, v.validated, v.missing,
  v.confidence, v.source, v.checked_at, v.created_at,
  w.label, w.artist_fix, w.title_fix, w.isrc, w.song_duration, w.year, w.lang, w.country, w.fr,
  w.enriched_at, w.rank, w.plays, w.blind,
  null::text as merged_into,
  w.difficulty, w.difficulty_checked
from public.jukebox_versions v
join public.jukebox_works w on w.id = v.work_id;
revoke all on public.jukebox_catalog from anon, authenticated;
grant select on public.jukebox_catalog to service_role;

-- v31 (05/11/2026) : décision blind test datée (super-admin, file « 🕵️ Blind
-- test à décider »). blind_decided_at null = pas encore décidé : les « oui »
-- d'avant restent joués (à confirmer), les autres attendent une décision.
-- blind_seen / blind_seen_found : réponses des invités (total, trouvées) au
-- moment de la décision — « À reclasser » ne regarde que les suivantes.
alter table public.jukebox_works add column if not exists blind_decided_at timestamptz;
alter table public.jukebox_works add column if not exists blind_seen int;
alter table public.jukebox_works add column if not exists blind_seen_found int;
-- déjà marqués 🎓 (v30) : décidés
update public.jukebox_works set blind_decided_at = now()
  where blind_decided_at is null and (difficulty_checked or difficulty >= 2);
create or replace view public.jukebox_catalog with (security_invoker = true) as
select
  'w:' || w.id || ':' || v.kind as key,
  w.id as work_id,
  v.kind as mode,
  (select min(a.deezer_id) from public.jukebox_work_aliases a where a.work_id = w.id) as deezer_id,
  v.video_id, v.duration, v.video_title, v.video_channel, v.lyrics, v.validated, v.missing,
  v.confidence, v.source, v.checked_at, v.created_at,
  w.label, w.artist_fix, w.title_fix, w.isrc, w.song_duration, w.year, w.lang, w.country, w.fr,
  w.enriched_at, w.rank, w.plays, w.blind,
  null::text as merged_into,
  w.difficulty, w.difficulty_checked,
  w.blind_decided_at, w.blind_seen, w.blind_seen_found
from public.jukebox_versions v
join public.jukebox_works w on w.id = v.work_id;
revoke all on public.jukebox_catalog from anon, authenticated;
grant select on public.jukebox_catalog to service_role;

-- v32 (05/11/2026) : années à vérifier. L'année trouvée à l'enrichissement
-- vient parfois d'une réédition (ISRC d'un remaster) : une vérification
-- (MusicBrainz par ISRC et par artiste + titre, la plus ancienne) PROPOSE une
-- année plus ancienne, jamais appliquée d'office (file « 📅 Années à vérifier »).
alter table public.jukebox_works add column if not exists year_suggest int;
alter table public.jukebox_works add column if not exists year_suggest_src text;
alter table public.jukebox_works add column if not exists year_checked_at timestamptz;
create or replace view public.jukebox_catalog with (security_invoker = true) as
select
  'w:' || w.id || ':' || v.kind as key,
  w.id as work_id,
  v.kind as mode,
  (select min(a.deezer_id) from public.jukebox_work_aliases a where a.work_id = w.id) as deezer_id,
  v.video_id, v.duration, v.video_title, v.video_channel, v.lyrics, v.validated, v.missing,
  v.confidence, v.source, v.checked_at, v.created_at,
  w.label, w.artist_fix, w.title_fix, w.isrc, w.song_duration, w.year, w.lang, w.country, w.fr,
  w.enriched_at, w.rank, w.plays, w.blind,
  null::text as merged_into,
  w.difficulty, w.difficulty_checked,
  w.blind_decided_at, w.blind_seen, w.blind_seen_found,
  w.year_suggest, w.year_suggest_src, w.year_checked_at
from public.jukebox_versions v
join public.jukebox_works w on w.id = v.work_id;
revoke all on public.jukebox_catalog from anon, authenticated;
grant select on public.jukebox_catalog to service_role;

-- v33 (05/11/2026) : vérification des années refaite avec Wikidata (dates de
-- Wikipédia) en source principale. Pas de changement de structure : on remet
-- à vérifier les chansons déjà vérifiées, sauf les années décidées à la main
-- (year_suggest_src = 'manual', posé à partir de maintenant).
update public.jukebox_works
  set year_checked_at = null, year_suggest = null, year_suggest_src = null
  where year_suggest_src is distinct from 'manual';

-- v34 (05/11/2026) : signalements de la régie (🚩 Signaler) : problèmes vus en
-- soirée sur une vidéo, traités plus tard dans le super-admin (file
-- « 🚩 Signalements »). song_key : version du catalogue (null : titre ajouté
-- par lien, hors mémoire). position : seconde de lecture au moment du clic.
create table if not exists public.jukebox_reports (
  id uuid primary key default gen_random_uuid(),
  session_id uuid references public.jukebox_sessions(id) on delete set null,
  session_name text,
  track_title text,
  video_id text not null,
  song_key text,
  reasons text[] not null default '{}',
  comment text,
  position real,
  status text not null default 'open' check (status in ('open', 'done', 'rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists jukebox_reports_open_idx on public.jukebox_reports (status, song_key);
alter table public.jukebox_reports enable row level security;
grant all on public.jukebox_reports to service_role;

-- v35 (05/11/2026) : vidéos ajoutées par lien YouTube en soirée (hors mémoire
-- des titres) que le super-admin a choisi d'ignorer (pas une chanson, sans
-- intérêt) : elles ne reviennent plus dans « 🔗 Ajoutés par lien ».
create table if not exists public.jukebox_link_ignore (
  video_id text primary key,
  created_at timestamptz not null default now()
);
alter table public.jukebox_link_ignore enable row level security;
grant all on public.jukebox_link_ignore to service_role;

-- v36 (06/11/2026) : soirée d'où vient la vidéo d'une version (nom recopié : la
-- soirée peut être purgée). Reprise des anciennes lignes : première piste de
-- cette vidéo dans une soirée encore en base, seulement si elle existait déjà
-- à la création de la version (10 min de marge). Sinon la version préexistait
-- à la soirée (pré-remplissage, par exemple) : rien n'est attribué.
alter table public.jukebox_versions add column if not exists source_session text;
create or replace view public.jukebox_catalog with (security_invoker = true) as
select
  'w:' || w.id || ':' || v.kind as key,
  w.id as work_id,
  v.kind as mode,
  (select min(a.deezer_id) from public.jukebox_work_aliases a where a.work_id = w.id) as deezer_id,
  v.video_id, v.duration, v.video_title, v.video_channel, v.lyrics, v.validated, v.missing,
  v.confidence, v.source, v.checked_at, v.created_at,
  w.label, w.artist_fix, w.title_fix, w.isrc, w.song_duration, w.year, w.lang, w.country, w.fr,
  w.enriched_at, w.rank, w.plays, w.blind,
  null::text as merged_into,
  w.difficulty, w.difficulty_checked,
  w.blind_decided_at, w.blind_seen, w.blind_seen_found,
  w.year_suggest, w.year_suggest_src, w.year_checked_at,
  v.source_session
from public.jukebox_versions v
join public.jukebox_works w on w.id = v.work_id;
revoke all on public.jukebox_catalog from anon, authenticated;
grant select on public.jukebox_catalog to service_role;
with first_track as (
  select distinct on (t.video_id) t.video_id, t.created_at, t.author, coalesce(s.name, s.code) as session_name
  from public.jukebox_tracks t
  join public.jukebox_sessions s on s.id = t.session_id
  where t.participant_id <> 'blind-auto'
  order by t.video_id, t.created_at
)
update public.jukebox_versions v
  set source = case when f.author = 'Régie' then 'regie' else 'guest' end,
      source_session = f.session_name
  from first_track f
  where v.video_id = f.video_id
    and v.source in ('migration', 'search')
    and v.source_session is null
    and f.created_at <= v.created_at + interval '10 minutes';
select source, count(*) as versions, count(source_session) as avec_soiree
  from public.jukebox_versions group by source order by versions desc;

-- v37 (11/11/2026) : mode clip v2.
--  - jukebox_versions.no_clip : version clip décidée « pas de clip » après revue
--    (validated = true, la vidéo refusée est gardée pour mémoire, jamais jouée ;
--    seulement si la version paroles est validée au moment de la décision) ;
--  - jukebox_tracks.no_clip : titre d'une soirée clip qui passe sa version
--    paroles faute de clip validé (mention « pas de clip validé », bouton
--    « 🎬 Proposer le clip »).
alter table public.jukebox_versions add column if not exists no_clip boolean not null default false;
alter table public.jukebox_tracks add column if not exists no_clip boolean not null default false;
create or replace view public.jukebox_catalog with (security_invoker = true) as
select
  'w:' || w.id || ':' || v.kind as key,
  w.id as work_id,
  v.kind as mode,
  (select min(a.deezer_id) from public.jukebox_work_aliases a where a.work_id = w.id) as deezer_id,
  v.video_id, v.duration, v.video_title, v.video_channel, v.lyrics, v.validated, v.missing,
  v.confidence, v.source, v.checked_at, v.created_at,
  w.label, w.artist_fix, w.title_fix, w.isrc, w.song_duration, w.year, w.lang, w.country, w.fr,
  w.enriched_at, w.rank, w.plays, w.blind,
  null::text as merged_into,
  w.difficulty, w.difficulty_checked,
  w.blind_decided_at, w.blind_seen, w.blind_seen_found,
  w.year_suggest, w.year_suggest_src, w.year_checked_at,
  v.source_session, v.no_clip
from public.jukebox_versions v
join public.jukebox_works w on w.id = v.work_id;
revoke all on public.jukebox_catalog from anon, authenticated;
grant select on public.jukebox_catalog to service_role;
-- comptage avant la remise en revue des clips (même vidéo que la version paroles ou non)
select c.validated as clip_valide, (c.video_id = p.video_id) as meme_video_que_paroles, count(*) as versions
  from public.jukebox_versions c
  left join public.jukebox_versions p on p.work_id = c.work_id and p.kind = 'normal'
  where c.kind = 'clip'
  group by 1, 2 order by 1, 2;

-- v37 bis : remise en revue de TOUTES les versions clip existantes (à lancer
-- après lecture du comptage ci-dessus) : elles redeviennent « à vérifier ».
update public.jukebox_versions set validated = false, no_clip = false where kind = 'clip';

-- v38 (17/11/2026) : votes « ❤️ J'aime » des invités (option de la régie
-- options.votes). Un vote par invité et par titre ; pas sur ses propres
-- titres ni pendant le blind test (vérifié par la route /vote). Sert au
-- palmarès de la soirée (titres les plus aimés, meilleur DJ).
create table if not exists public.jukebox_votes (
  session_id uuid not null
    references public.jukebox_sessions(id)
    on delete cascade,
  track_id uuid not null,
  participant_id text not null,
  created_at timestamptz not null default now(),
  primary key (track_id, participant_id)
);
create index if not exists jukebox_votes_session_idx
  on public.jukebox_votes(session_id);
alter table public.jukebox_votes enable row level security;
revoke all on public.jukebox_votes from anon, authenticated;
grant all on public.jukebox_votes to service_role;

-- v39 (17/11/2026) : J'aime cumulés par chanson du catalogue (stats durables,
-- gardées même quand les soirées sont supprimées). Ajoutés à la FIN de chaque
-- passage d'un titre dans une soirée avec votes :
--  - likes : cœurs reçus ;
--  - like_audience : votants « présents » pendant ce passage (invités ayant
--    voté au moins une fois dans la soirée depuis 30 min avant le début du titre) ;
--  - like_passes : passages comptés (ceux où au moins un votant était présent).
-- Taux = likes / like_audience (part des votants présents qui ont aimé).
alter table public.jukebox_works add column if not exists likes int not null default 0;
alter table public.jukebox_works add column if not exists like_audience int not null default 0;
alter table public.jukebox_works add column if not exists like_passes int not null default 0;

-- v40 (20/11/2026) : suppression de l'ancien catalogue jukebox_songs (remplacé
-- le 03/11/2026 par jukebox_works / jukebox_work_aliases / jukebox_versions,
-- gardé depuis en sauvegarde ; plus lu ni écrit par l'application).
drop table if exists public.jukebox_songs;

-- v41 (21/11/2026) : recherche sans accents ni majuscules dans le catalogue
-- (« telephone » trouve « Téléphone ») : colonne calculée `search` de la vue
-- (nom affiché, interprète et titre corrigés), comparée au texte cherché
-- débarrassé de ses accents côté application (lib/jukeboxCatalog.js searchText).
create or replace view public.jukebox_catalog with (security_invoker = true) as
select
  'w:' || w.id || ':' || v.kind as key,
  w.id as work_id,
  v.kind as mode,
  (select min(a.deezer_id) from public.jukebox_work_aliases a where a.work_id = w.id) as deezer_id,
  v.video_id, v.duration, v.video_title, v.video_channel, v.lyrics, v.validated, v.missing,
  v.confidence, v.source, v.checked_at, v.created_at,
  w.label, w.artist_fix, w.title_fix, w.isrc, w.song_duration, w.year, w.lang, w.country, w.fr,
  w.enriched_at, w.rank, w.plays, w.blind,
  null::text as merged_into,
  w.difficulty, w.difficulty_checked,
  w.blind_decided_at, w.blind_seen, w.blind_seen_found,
  w.year_suggest, w.year_suggest_src, w.year_checked_at,
  v.source_session, v.no_clip,
  translate(lower(concat_ws(' ', w.label, w.artist_fix, w.title_fix)),
    'àâäáãåāçćčéèêëēěíìîïīñńóòôöõōúùûüūůýÿšžř',
    'aaaaaaaccceeeeeeiiiiinnoooooouuuuuuyyszr') as search
from public.jukebox_versions v
join public.jukebox_works w on w.id = v.work_id;
revoke all on public.jukebox_catalog from anon, authenticated;
grant select on public.jukebox_catalog to service_role;

-- v42 (22/11/2026) : prénom de l'invité qui a ajouté la vidéo d'un titre
-- (provenance affichée dans la revue et le catalogue du super-admin :
-- « invité Julie en soirée « … » ») ; vide pour les ajouts de l'organisateur,
-- les recherches de nuit, le pré-remplissage et les titres d'avant.
alter table public.jukebox_versions add column if not exists source_author text;
create or replace view public.jukebox_catalog with (security_invoker = true) as
select
  'w:' || w.id || ':' || v.kind as key,
  w.id as work_id,
  v.kind as mode,
  (select min(a.deezer_id) from public.jukebox_work_aliases a where a.work_id = w.id) as deezer_id,
  v.video_id, v.duration, v.video_title, v.video_channel, v.lyrics, v.validated, v.missing,
  v.confidence, v.source, v.checked_at, v.created_at,
  w.label, w.artist_fix, w.title_fix, w.isrc, w.song_duration, w.year, w.lang, w.country, w.fr,
  w.enriched_at, w.rank, w.plays, w.blind,
  null::text as merged_into,
  w.difficulty, w.difficulty_checked,
  w.blind_decided_at, w.blind_seen, w.blind_seen_found,
  w.year_suggest, w.year_suggest_src, w.year_checked_at,
  v.source_session, v.no_clip,
  translate(lower(concat_ws(' ', w.label, w.artist_fix, w.title_fix)),
    'àâäáãåāçćčéèêëēěíìîïīñńóòôöõōúùûüūůýÿšžř',
    'aaaaaaaccceeeeeeiiiiinnoooooouuuuuuyyszr') as search,
  v.source_author
from public.jukebox_versions v
join public.jukebox_works w on w.id = v.work_id;
revoke all on public.jukebox_catalog from anon, authenticated;
grant select on public.jukebox_catalog to service_role;

-- v43 (22/11/2026) : « 🚫 Pas de clip » sans vidéo.
-- La version clip refusée garde la décision mais plus
-- la vidéo refusée (elle ne remonte plus en doublon
-- « même vidéo » quand une autre chanson la trouve).
-- Vidéo facultative seulement pour un « pas de clip ».
alter table public.jukebox_versions
  alter column video_id drop not null;
alter table public.jukebox_versions
  drop constraint if exists jukebox_versions_video_chk;
alter table public.jukebox_versions
  add constraint jukebox_versions_video_chk
  check (video_id is not null or no_clip);
update public.jukebox_versions
  set video_id = null, duration = null,
      video_title = null, video_channel = null,
      lyrics = false
  where no_clip;
select count(*) as pas_de_clip_sans_video
  from public.jukebox_versions
  where no_clip and video_id is null;

-- v44 (23/11/2026) : chansons sans fiche Deezer (saisies à
-- la main) : rien à compléter automatiquement ; année et
-- langue à la main (filtre « année ou langue manquante »).
update public.jukebox_works w
  set enriched_at = coalesce(w.enriched_at, now()),
      isrc = coalesce(w.isrc, '')
  where not exists (
    select 1 from public.jukebox_work_aliases a
    where a.work_id = w.id)
    and (w.enriched_at is null or w.isrc is null);

-- v45 (23/11/2026) : version de la soirée (moins de
-- lectures pour les pages invités / écran : « rien de
-- neuf » si elle n'a pas changé). Augmente à chaque
-- changement de la soirée (sauf la position de lecture),
-- de ses titres et de ses votes.
alter table public.jukebox_sessions
  add column if not exists rev bigint not null default 0;

create or replace function public.jukebox_session_rev()
returns trigger language plpgsql
set search_path = public as $$
begin
  if (to_jsonb(new) - 'playback' - 'rev')
     is distinct from
     (to_jsonb(old) - 'playback' - 'rev') then
    new.rev := old.rev + 1;
  end if;
  return new;
end $$;

drop trigger if exists jukebox_session_rev
  on public.jukebox_sessions;
create trigger jukebox_session_rev
  before update on public.jukebox_sessions
  for each row
  execute function public.jukebox_session_rev();

create or replace function public.jukebox_child_rev()
returns trigger language plpgsql
set search_path = public as $$
declare sid uuid;
begin
  if tg_op = 'DELETE' then sid := old.session_id;
  else sid := new.session_id; end if;
  update public.jukebox_sessions
    set rev = rev + 1 where id = sid;
  return null;
end $$;

drop trigger if exists jukebox_tracks_rev
  on public.jukebox_tracks;
create trigger jukebox_tracks_rev
  after insert or update or delete
  on public.jukebox_tracks
  for each row
  execute function public.jukebox_child_rev();

drop trigger if exists jukebox_votes_rev
  on public.jukebox_votes;
create trigger jukebox_votes_rev
  after insert or update or delete
  on public.jukebox_votes
  for each row
  execute function public.jukebox_child_rev();

revoke all on function public.jukebox_session_rev()
  from public, anon, authenticated;
revoke all on function public.jukebox_child_rev()
  from public, anon, authenticated;

-- v46 (02/12/2026) : clip introuvable (recherche sans
-- résultat) = version clip sans vidéo, en revue
-- (file « Clips introuvables »), plus cherchée la nuit.
alter table public.jukebox_versions
  drop constraint if exists jukebox_versions_video_chk;
alter table public.jukebox_versions
  add constraint jukebox_versions_video_chk
  check (video_id is not null
    or no_clip or kind = 'clip');

-- v47 (02/12/2026) : statistiques durables.
-- 1. titres passés avant la fin (zappés), par chanson ;
alter table public.jukebox_works
  add column if not exists skips int not null default 0;

-- 2. stats par jour (heure de Paris), écrites la
-- nuit : survivent aux soirées supprimées ;
create table if not exists public.jukebox_stats_daily (
  day date primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.jukebox_stats_daily
  enable row level security;
grant all on public.jukebox_stats_daily
  to service_role;

-- 3. titres demandés en soirée sans vidéo :
-- introuvables sur YouTube, ou hors catalogue
-- (recherche coupée) — idées de pré-remplissage.
create table if not exists public.jukebox_misses (
  deezer_id bigint primary key,
  artist text,
  title text,
  duration int,
  mode text,
  reason text,
  count int not null default 1,
  last_session text,
  status text not null default 'open'
    check (status in ('open', 'queued', 'dismissed')),
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);
alter table public.jukebox_misses
  enable row level security;
grant all on public.jukebox_misses
  to service_role;

-- v48 (03/12/2026) : compteurs fiables et
-- lectures légères (côté base).
-- 1. écoutes / zappés / J'aime d'une vidéo : en
-- une seule opération (plus d'appel perdu).
create or replace function public.jukebox_work_bump(
  p_video text, p_plays int, p_skips int,
  p_likes int, p_audience int, p_passes int)
returns void language sql
set search_path = public as $$
  update public.jukebox_works set
    plays = coalesce(plays, 0) + p_plays,
    skips = skips + p_skips,
    likes = likes + p_likes,
    like_audience = like_audience + p_audience,
    like_passes = like_passes + p_passes
  where id in (select work_id
    from public.jukebox_versions
    where video_id = p_video);
$$;

-- 2. quota YouTube du jour : ajout verrouillé ;
-- renvoie le compteur de la veille au changement
-- de jour (archivé par l'app).
create or replace function public.jukebox_yt_bump(
  p_day text, p_units int,
  p_searches int, p_videos int)
returns text language plpgsql
set search_path = public as $$
declare
  old text;
  o jsonb;
  same boolean;
begin
  insert into public.jukebox_config (key, value)
    values ('yt_usage', '{}')
    on conflict (key) do nothing;
  select value into old
    from public.jukebox_config
    where key = 'yt_usage' for update;
  begin
    o := coalesce(nullif(old, '')::jsonb, '{}');
  exception when others then
    o := '{}';
  end;
  same := (o->>'day') = p_day;
  update public.jukebox_config set value =
    jsonb_build_object(
      'day', p_day,
      'units', p_units + case when same
        then coalesce((o->>'units')::int, 0) else 0 end,
      'searches', p_searches + case when same
        then coalesce((o->>'searches')::int, 0) else 0 end,
      'videos', p_videos + case when same
        then coalesce((o->>'videos')::int, 0) else 0 end
    )::text
    where key = 'yt_usage';
  return case when same or o->>'day' is null
    then null else old end;
end $$;

-- 3. titre demandé sans vidéo : +1 en une opération.
create or replace function public.jukebox_miss_bump(
  p_id bigint, p_artist text, p_title text,
  p_duration int, p_mode text, p_reason text,
  p_session text)
returns void language sql
set search_path = public as $$
  insert into public.jukebox_misses as m
    (deezer_id, artist, title, duration,
     mode, reason, last_session)
  values (p_id, p_artist, p_title, p_duration,
     p_mode, p_reason, p_session)
  on conflict (deezer_id) do update set
    count = m.count + 1,
    artist = excluded.artist,
    title = excluded.title,
    duration = excluded.duration,
    mode = excluded.mode,
    reason = excluded.reason,
    last_session = excluded.last_session,
    last_at = now(),
    status = case when m.status = 'queued'
      then 'queued' else 'open' end;
$$;

-- 4. compteurs des soirées (joués, en attente,
-- dernier titre) calculés par la base : une ligne
-- par soirée au lieu de tous les titres.
create or replace function public.jukebox_session_stats()
returns table (session_id uuid, played int,
  queued int, last_at timestamptz)
language sql stable
set search_path = public as $$
  select t.session_id,
    (count(*) filter (where t.status
      not in ('queued', 'removed')))::int,
    (count(*) filter (where t.status
      = 'queued'))::int,
    greatest(max(t.created_at), max(t.played_at))
  from public.jukebox_tracks t
  group by t.session_id;
$$;

-- 5. couverture du catalogue en une requête.
create or replace function public.jukebox_coverage()
returns jsonb language sql stable
set search_path = public as $$
  select jsonb_build_object(
    'songs', (select count(*)
      from public.jukebox_works),
    'year', (select count(*)
      from public.jukebox_works
      where year is not null),
    'lang', (select count(*)
      from public.jukebox_works
      where fr is not null),
    'validated', (select count(distinct work_id)
      from public.jukebox_versions
      where kind = 'normal' and validated
        and video_id is not null
        and not missing),
    'clip', (select count(distinct work_id)
      from public.jukebox_versions
      where kind = 'clip' and validated
        and video_id is not null
        and not missing),
    'noClip', (select count(distinct work_id)
      from public.jukebox_versions
      where kind = 'clip' and no_clip),
    'decades', (select coalesce(
        jsonb_object_agg(d, p), '{}')
      from (select coalesce(
          ((year / 10) * 10)::text, '?') d,
          sum(plays)::int p
        from public.jukebox_works
        where plays > 0 group by 1) x),
    'langs', (select jsonb_build_object(
        'fr', coalesce(sum(plays)
          filter (where fr), 0),
        'intl', coalesce(sum(plays)
          filter (where fr = false), 0),
        'unknown', coalesce(sum(plays)
          filter (where fr is null), 0))
      from public.jukebox_works
      where plays > 0)
  );
$$;

-- 6. blind test : réponses cumulées par chanson
-- (gardées même si les scores sont remis à zéro
-- ou la soirée supprimée), tenues par la base.
alter table public.jukebox_works
  add column if not exists blind_n int
    not null default 0;
alter table public.jukebox_works
  add column if not exists blind_found int
    not null default 0;

create or replace function public.jukebox_answer_count()
returns trigger language plpgsql
set search_path = public as $$
declare
  dn int := 0;
  df int := 0;
  vid text;
begin
  if tg_op = 'INSERT' then
    dn := 1;
    df := case when new.artist_ok or new.title_ok
      then 1 else 0 end;
  else
    df := (case when new.artist_ok or new.title_ok
      then 1 else 0 end)
      - (case when old.artist_ok or old.title_ok
      then 1 else 0 end);
  end if;
  if dn = 0 and df = 0 then return null; end if;
  select video_id into vid
    from public.jukebox_tracks
    where id = new.track_id;
  if vid is null then return null; end if;
  update public.jukebox_works set
    blind_n = blind_n + dn,
    blind_found = blind_found + df
  where id in (select work_id
    from public.jukebox_versions
    where video_id = vid
      and kind in ('normal', 'clip'));
  return null;
end $$;

drop trigger if exists jukebox_answers_count
  on public.jukebox_answers;
create trigger jukebox_answers_count
  after insert or update on public.jukebox_answers
  for each row
  execute function public.jukebox_answer_count();

-- reprise des réponses encore présentes (une fois)
update public.jukebox_works w set
  blind_n = s.n, blind_found = s.f
from (
  select v.work_id, count(*)::int n,
    (count(*) filter (where a.artist_ok
      or a.title_ok))::int f
  from public.jukebox_answers a
  join public.jukebox_tracks t
    on t.id = a.track_id
  join (select distinct work_id, video_id
    from public.jukebox_versions
    where kind in ('normal', 'clip')
      and video_id is not null) v
    on v.video_id = t.video_id
  group by v.work_id
) s
where w.id = s.work_id;

-- fonctions : serveur seulement
revoke all on function public.jukebox_work_bump(text, int, int, int, int, int)
  from public, anon, authenticated;
revoke all on function public.jukebox_yt_bump(text, int, int, int)
  from public, anon, authenticated;
revoke all on function public.jukebox_miss_bump(bigint, text, text, int, text, text, text)
  from public, anon, authenticated;
revoke all on function public.jukebox_session_stats()
  from public, anon, authenticated;
revoke all on function public.jukebox_coverage()
  from public, anon, authenticated;
revoke all on function public.jukebox_answer_count()
  from public, anon, authenticated;
grant execute on function public.jukebox_work_bump(text, int, int, int, int, int) to service_role;
grant execute on function public.jukebox_yt_bump(text, int, int, int) to service_role;
grant execute on function public.jukebox_miss_bump(bigint, text, text, int, text, text, text) to service_role;
grant execute on function public.jukebox_session_stats() to service_role;
grant execute on function public.jukebox_coverage() to service_role;

-- v49 (03/12/2026) : points ouverts des titres.
-- 1. la base ferme elle-même les propositions et
-- signalements d'une version tranchée (nouvelle
-- vidéo, validée, « pas de clip », oubliée).
create or replace function public.jukebox_version_settle()
returns trigger language plpgsql
set search_path = public as $$
declare
  k text;
  vid text;
begin
  if tg_op = 'DELETE' then
    k := 'w:' || old.work_id || ':' || old.kind;
    vid := null;
  else
    if not (new.video_id is distinct from old.video_id
      or (new.validated and not old.validated)
      or (new.no_clip and not old.no_clip)) then
      return null;
    end if;
    k := 'w:' || new.work_id || ':' || new.kind;
    vid := new.video_id;
  end if;
  update public.jukebox_video_changes set
    status = case when vid is not null
      and new_video = vid
      then 'applied' else 'rejected' end,
    decided_at = now()
  where song_key = k and status = 'proposed';
  update public.jukebox_reports set
    status = 'done', decided_at = now()
  where song_key = k and status = 'open';
  return null;
end $$;

drop trigger if exists jukebox_versions_settle
  on public.jukebox_versions;
create trigger jukebox_versions_settle
  after update or delete
  on public.jukebox_versions
  for each row
  execute function public.jukebox_version_settle();

-- 2. vue des points ouverts (calculée, jamais
-- stockée) : une ligne par point ; key = version
-- concernée (null : point de la chanson).
create or replace view public.jukebox_open_points
with (security_invoker = true) as
select v.work_id,
  'w:' || v.work_id || ':' || v.kind as key,
  'missing' as kind, 1 as prio,
  v.checked_at as since
from public.jukebox_versions v
where v.missing
union all
select v.work_id,
  'w:' || v.work_id || ':' || v.kind,
  'report', 2, min(r.created_at)
from public.jukebox_reports r
join public.jukebox_versions v
  on r.song_key = 'w:' || v.work_id || ':' || v.kind
where r.status = 'open' and v.validated
group by v.work_id, v.kind
union all
select v.work_id,
  'w:' || v.work_id || ':' || v.kind,
  'change', 3, min(c.created_at)
from public.jukebox_video_changes c
join public.jukebox_versions v
  on c.song_key = 'w:' || v.work_id || ':' || v.kind
where c.status = 'proposed'
group by v.work_id, v.kind
union all
select v.work_id,
  'w:' || v.work_id || ':' || v.kind,
  'notfound', 4, v.checked_at
from public.jukebox_versions v
where v.kind = 'clip' and v.video_id is null
  and not v.no_clip
union all
select v.work_id,
  'w:' || v.work_id || ':' || v.kind,
  'todo', 5, v.created_at
from public.jukebox_versions v
where not v.validated and not v.missing
  and v.video_id is not null
union all
select w.id, null, 'blindq', 6, w.created_at
from public.jukebox_works w
where w.blind_decided_at is null
  and exists (select 1
    from public.jukebox_versions v
    where v.work_id = w.id and not v.missing
      and v.kind in ('normal', 'clip'))
union all
select w.id, null, 'rerank', 7, w.blind_decided_at
from public.jukebox_works w
where w.blind
  and w.blind_n - coalesce(w.blind_seen, 0) >= 8
  and case when w.difficulty >= 2
    then (w.blind_found - coalesce(w.blind_seen_found, 0))::numeric
      / (w.blind_n - coalesce(w.blind_seen, 0)) >= 0.7
    else (w.blind_found - coalesce(w.blind_seen_found, 0))::numeric
      / (w.blind_n - coalesce(w.blind_seen, 0)) < 0.25
  end
  and exists (select 1
    from public.jukebox_versions v
    where v.work_id = w.id
      and v.kind in ('normal', 'clip'))
union all
select w.id, null, 'yearq', 8, w.year_checked_at
from public.jukebox_works w
where w.year_suggest is not null
union all
select w.id, null, 'meta', 9, w.enriched_at
from public.jukebox_works w
where w.enriched_at is not null
  and (w.fr is null or (w.year is null
    and (w.year_suggest_src is null
      or w.year_suggest_src <> 'manual')))
  and exists (select 1
    from public.jukebox_versions v
    where v.work_id = w.id);

-- 3. compteurs de toutes les files en une requête.
create or replace function public.jukebox_point_counts()
returns jsonb language sql stable
set search_path = public as $$
  select coalesce((select jsonb_object_agg(kind, n)
    from (select kind, count(distinct
        coalesce(key, work_id::text)) n
      from public.jukebox_open_points
      group by kind) x), '{}')
  || jsonb_build_object('noclip',
    (select count(*) from public.jukebox_versions
     where kind = 'clip' and no_clip));
$$;

-- 4. « Tout traiter » : une ligne par version à
-- revoir, chansons dans l'ordre d'urgence puis
-- les plus jouées ; points de la chanson joints.
create or replace function public.jukebox_open_songs(
  p_limit int default 1000)
returns table (work_id uuid, key text,
  kinds text[], prio int)
language sql stable
set search_path = public as $$
  with p as (
    select * from public.jukebox_open_points
  ), song as (
    select p.work_id, min(p.prio) sprio
    from p group by p.work_id
  ), vk as (
    select p.work_id, p.key, min(p.prio) vprio,
      array_agg(distinct p.kind) kinds
    from p where p.key is not null
    group by p.work_id, p.key
  ), sk as (
    select p.work_id,
      array_agg(distinct p.kind) kinds
    from p where p.key is null
    group by p.work_id
  ), r as (
    select vk.work_id, vk.key, vk.vprio, vk.kinds
    from vk
    union all
    select sk.work_id,
      (select 'w:' || v.work_id || ':' || v.kind
       from public.jukebox_versions v
       where v.work_id = sk.work_id
       order by (v.kind = 'normal') desc, v.kind
       limit 1),
      99, '{}'::text[]
    from sk
    where not exists (select 1 from vk
      where vk.work_id = sk.work_id)
  )
  select r.work_id, r.key,
    r.kinds || coalesce(sk.kinds, '{}'),
    song.sprio
  from r
  join song on song.work_id = r.work_id
  left join sk on sk.work_id = r.work_id
  left join public.jukebox_works w
    on w.id = r.work_id
  where r.key is not null
  order by song.sprio,
    coalesce(w.plays, 0) desc,
    r.work_id, r.vprio
  limit p_limit;
$$;

-- droits : serveur seulement
revoke all on public.jukebox_open_points
  from public, anon, authenticated;
grant select on public.jukebox_open_points
  to service_role;
revoke all on function public.jukebox_version_settle()
  from public, anon, authenticated;
revoke all on function public.jukebox_point_counts()
  from public, anon, authenticated;
revoke all on function public.jukebox_open_songs(int)
  from public, anon, authenticated;
grant execute on function public.jukebox_point_counts() to service_role;
grant execute on function public.jukebox_open_songs(int) to service_role;
