create table if not exists chat_messages (
  id text primary key,
  match_id text not null,
  nickname text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_match_created_idx
  on chat_messages (match_id, created_at);
