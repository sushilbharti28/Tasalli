-- v1.9 (backend round, founder 1 Dec 2026). Mirrors packages/contracts/schema.sql.
-- Terms acceptance on the account; new medicine kinds; every N days/weeks/months on schedules; medicine names table.
alter table users add column if not exists terms_version text;
alter table users add column if not exists terms_accepted_at timestamptz;

alter type medicine_kind add value if not exists 'drops';
alter type medicine_kind add value if not exists 'inhaler';
alter type medicine_kind add value if not exists 'sachet';
alter type medicine_kind add value if not exists 'injection';

alter table schedules add column if not exists repeat_every int check (repeat_every between 1 and 12);
alter table schedules add column if not exists repeat_unit text check (repeat_unit in ('day','week','month'));

create table if not exists medicine_names (
  name         text primary key,
  kind         medicine_kind not null,
  source       text not null,
  created_at   timestamptz not null default now()
);
create index if not exists medicine_names_prefix on medicine_names (lower(name) text_pattern_ops);
