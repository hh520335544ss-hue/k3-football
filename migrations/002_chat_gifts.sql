alter table chat_messages add column if not exists kind text not null default 'text';
alter table chat_messages add column if not exists gift_id text;
alter table chat_messages add column if not exists gift_qty integer;
alter table chat_messages add column if not exists gift_target text;
