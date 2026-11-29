-- Rappels (/rappels) — traitements et rappels à envoyer. À exécuter une fois dans Supabase → SQL Editor.
-- RLS sans policy (deny-all) : accès uniquement par /api/rappels (clé service_role).
-- Pas de compte : un traitement appartient à l'appareil qui détient sa clé (seule son empreinte est stockée).
create table if not exists public.rappels_plans (
  id uuid primary key default gen_random_uuid(),
  key_hash text not null,
  sub jsonb,                       -- abonnement aux notifications de l'appareil (null : désabonné)
  plan jsonb not null default '{}'::jsonb,
  relance int not null default 0,  -- minutes avant la relance si pas « fait » (0 : aucune)
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists rappels_plans_ends_idx on public.rappels_plans(ends_at);

create table if not exists public.rappels_events (
  id bigint generated always as identity primary key,
  plan_id uuid not null references public.rappels_plans(id) on delete cascade,
  at timestamptz not null,
  title text not null,
  body text not null,
  silent boolean not null default false,
  sent_at timestamptz,
  relance_at timestamptz,
  relanced boolean not null default false,
  done_at timestamptz
);
create index if not exists rappels_events_plan_idx on public.rappels_events(plan_id, at);
create index if not exists rappels_events_due_idx on public.rappels_events(at) where sent_at is null;
create index if not exists rappels_events_relance_idx on public.rappels_events(relance_at) where done_at is null and relanced = false;

alter table public.rappels_plans enable row level security;
alter table public.rappels_events enable row level security;
grant select, insert, update, delete on public.rappels_plans to service_role;
grant select, insert, update, delete on public.rappels_events to service_role;
