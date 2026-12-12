-- Authenticated through the site's existing server-side member sessions.
create table public.balta_desk (
 member_id uuid not null references public.balta_members(id) on delete cascade,
 slot text not null check(length(slot) between 1 and 100),
 payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<65536),
 updated_at timestamptz not null default now(),
 primary key (member_id,slot)
);
create index balta_desk_slot on public.balta_desk(slot,updated_at);
create table public.balta_devices (
 id text primary key,
 member_id uuid not null references public.balta_members(id) on delete cascade,
 subscription jsonb not null,
 updated_at timestamptz not null default now()
);
create index balta_devices_owner on public.balta_devices(member_id);
create table public.balta_dispatch (
 id text primary key,
 config jsonb not null
);
insert into public.balta_dispatch values ('scheduler',jsonb_build_object('secret',encode(extensions.gen_random_bytes(32),'hex')));
alter table public.balta_desk enable row level security;
alter table public.balta_devices enable row level security;
alter table public.balta_dispatch enable row level security;
revoke all on public.balta_desk,public.balta_devices,public.balta_dispatch from public,anon,authenticated;
grant select,insert,update,delete on public.balta_desk,public.balta_devices to service_role;
grant select,insert on public.balta_dispatch to service_role;
