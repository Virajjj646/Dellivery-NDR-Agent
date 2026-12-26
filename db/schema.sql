-- Safe to run on every start: everything is "if not exists".

create table if not exists tms_accounts (
  id       integer generated always as identity primary key,
  api_key  text not null unique
);

-- One row per NDR. It holds the shipment details and the conversation about them.
create table if not exists conversations (
  id               uuid primary key default gen_random_uuid(),
  chat_token       uuid not null unique default gen_random_uuid(),
  tms_account_id   integer not null references tms_accounts(id),
  ndr_id           text not null,
  awb              text not null,
  brand            text not null,
  reason_code      text not null,
  courier_remark   text,
  attempt_no       integer,
  attempted_at     timestamptz,
  payment_mode     text,
  cod_amount       numeric(10,2),
  customer_name    text,
  customer_phone   text,
  address          jsonb not null default '{}',
  language         text not null default 'en',
  status           text not null default 'active'
                   check (status in ('active','needs_human','human','resolved','closed','opted_out')),
  outcome          text check (outcome in ('reattempt','address_update','prepaid','rto')),
  state            jsonb not null default '{}',
  contacted_at     timestamptz,
  last_customer_at timestamptz,
  reminded_at      timestamptz,
  resolved_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (tms_account_id, ndr_id)      -- polling the same NDR twice cannot create two chats
);
-- Set only for simulated customers (1 to 12). Added later, so existing databases get it too.
alter table conversations add column if not exists demo_case integer;
create index if not exists conversations_updated on conversations (updated_at desc);

create table if not exists messages (
  id              integer generated always as identity primary key,
  conversation_id uuid not null references conversations(id),
  sender          text not null check (sender in ('agent','customer','human')),
  text            text not null,
  created_at      timestamptz not null default now()
);
create index if not exists messages_conversation on messages (conversation_id, id);

-- The timeline shown for each shipment.
create table if not exists events (
  id              integer generated always as identity primary key,
  conversation_id uuid not null references conversations(id),
  type            text not null,
  detail          text not null default '',
  created_at      timestamptz not null default now()
);
create index if not exists events_conversation on events (conversation_id, id);

-- The outbox: a write is saved here before the TMS is called, so a crash cannot lose it.
create table if not exists tms_writes (
  id              integer generated always as identity primary key,
  conversation_id uuid not null references conversations(id),
  action          text not null check (action in ('reattempt','address_update','prepaid','rto','opt_out')),
  payload         jsonb not null default '{}',
  idempotency_key text not null unique,
  status          text not null default 'pending' check (status in ('pending','done','rejected')),
  attempts        integer not null default 0,
  last_error      text,
  created_at      timestamptz not null default now(),
  done_at         timestamptz
);
-- The database itself refuses a second live re-attempt for the same NDR.
create unique index if not exists one_live_reattempt
  on tms_writes (conversation_id) where action = 'reattempt' and status in ('pending','done');

create table if not exists llm_calls (
  id              integer generated always as identity primary key,
  conversation_id uuid not null references conversations(id),
  provider        text not null,
  model           text not null,
  input_tokens    integer not null default 0,
  output_tokens   integer not null default 0,
  cost_inr        numeric(12,6) not null default 0,
  created_at      timestamptz not null default now()
);
