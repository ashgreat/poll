-- Polls, the time slots offered, the people who answered, and their picks.

create table if not exists polls (
  id            text primary key,
  title         text not null,
  description   text not null default '',
  location      text not null default '',
  timezone      text not null,
  owner_name    text not null,
  owner_email   text not null,
  owner_user_id text,
  status        text not null default 'open' check (status in ('open', 'closed')),
  final_slot_id bigint,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists polls_owner_email_idx on polls (owner_email);
create index if not exists polls_owner_user_id_idx on polls (owner_user_id) where owner_user_id is not null;

create table if not exists slots (
  id        bigint generated always as identity primary key,
  poll_id   text not null references polls (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at   timestamptz not null,
  check (ends_at > starts_at),
  unique (poll_id, starts_at, ends_at)
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'polls_final_slot_fk') then
    alter table polls
      add constraint polls_final_slot_fk
      foreign key (final_slot_id) references slots (id) on delete set null;
  end if;
end $$;

create table if not exists participants (
  id         bigint generated always as identity primary key,
  poll_id    text not null references polls (id) on delete cascade,
  name       text not null,
  email      text,
  token_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists participants_poll_idx on participants (poll_id, created_at);

create table if not exists votes (
  participant_id bigint not null references participants (id) on delete cascade,
  slot_id        bigint not null references slots (id) on delete cascade,
  primary key (participant_id, slot_id)
);

create index if not exists votes_slot_idx on votes (slot_id);

-- Fixed-window counters used to slow down abuse (poll creation, emails).
create table if not exists rate_limits (
  key          text not null,
  window_start timestamptz not null,
  count        integer not null default 0,
  primary key (key, window_start)
);
