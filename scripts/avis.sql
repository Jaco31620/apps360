-- Avis (retours d'atelier, charte Perf360) — /avis
-- À appliquer dans Supabase (éditeur SQL). Idempotent : peut être relancé.
-- Accès : RLS activée SANS policy (deny-all pour anon / authenticated) ; tout
-- passe par les routes serveur /api/avis/* (service_role).

create table if not exists public.avis_sessions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^\d{6}$'),
  title text not null,
  status text not null default 'open' check (status in ('open', 'closed')),
  presenter_code text not null,
  note text not null default '',
  created_at timestamptz not null default now(),
  active_at timestamptz not null default now()
);

create table if not exists public.avis_responses (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.avis_sessions(id) on delete cascade,
  participant_id text not null,
  satisfaction smallint not null check (satisfaction between 1 and 5),
  recommend smallint not null check (recommend between 0 and 10),
  liked text not null default '' check (char_length(liked) <= 1000),
  improve text not null default '' check (char_length(improve) <= 1000),
  quote_ok boolean not null default false,
  created_at timestamptz not null default now(),
  unique (session_id, participant_id)
);

create index if not exists avis_responses_session_idx on public.avis_responses(session_id);
create index if not exists avis_sessions_active_idx on public.avis_sessions(active_at);

alter table public.avis_sessions enable row level security;
alter table public.avis_responses enable row level security;

-- nouvelles tables du schéma public : droits explicites (service_role seul)
revoke all on public.avis_sessions, public.avis_responses from anon, authenticated;
grant all on public.avis_sessions, public.avis_responses to service_role;

-- ── v2 (09/12/2026) : questionnaire administrable, habillage, programmes ──
-- Habillage : null = apps360 (défaut), 'perf360' = réglé par le super-admin.
-- Les sessions existantes (créées avant la v2) passent en Perf360 : la colonne
-- est créée avec 'perf360' par défaut, puis le défaut est retiré.
alter table public.avis_sessions add column if not exists brand text default 'perf360';
alter table public.avis_sessions alter column brand drop default;
alter table public.avis_sessions add column if not exists form jsonb not null default '{}'::jsonb;
alter table public.avis_sessions add column if not exists series text not null default '';

-- questions désactivables : notes facultatives ; réponses aux questions ajoutées
alter table public.avis_responses alter column satisfaction drop not null;
alter table public.avis_responses alter column recommend drop not null;
alter table public.avis_responses add column if not exists answers jsonb not null default '{}'::jsonb;

-- ── v3 (09/12/2026) : statut « en préparation » (draft) ────────────────────
-- Une nouvelle session est en préparation (questionnaire à vérifier) : personne
-- ne peut répondre avant « C'est prêt ». Tant que ce SQL manque, l'app crée
-- les sessions ouvertes, comme avant.
alter table public.avis_sessions drop constraint if exists avis_sessions_status_check;
alter table public.avis_sessions add constraint avis_sessions_status_check check (status in ('draft', 'open', 'closed'));
