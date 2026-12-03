-- Oshi events contain only normalized tracking metadata; no customer details.
create table public.oshi_parcel_events (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  tracking_number text not null check (tracking_number ~ '^[A-Z0-9][A-Z0-9-]{4,39}$'),
  event_type text not null check (event_type in ('created','shipped','delivered','failed')),
  event_key text not null check (event_key ~ '^([a-f0-9]{64})$'),
  event_at timestamptz not null,
  received_at timestamptz not null default now(),
  primary key (workspace_id, event_key)
);
create index oshi_parcel_events_workspace_tracking
  on public.oshi_parcel_events (workspace_id, tracking_number, event_at desc);
alter table public.oshi_parcel_events enable row level security;
revoke all on public.oshi_parcel_events from public, anon, authenticated;
grant select, insert on public.oshi_parcel_events to service_role;

create function public.oshi_parcel_feed(p_workspace uuid, p_from date, p_to date)
returns table (tracking_number text, event_type text, first_seen_date date, status_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  with received as (
    select e.tracking_number, min(e.received_at) as first_seen
    from public.oshi_parcel_events e where e.workspace_id = p_workspace
    group by e.tracking_number
  ), page as (
    select * from received r
    where (r.first_seen at time zone 'Asia/Karachi')::date between p_from and p_to
    order by r.first_seen desc, r.tracking_number
    limit 101
  )
  select p.tracking_number, s.event_type, (p.first_seen at time zone 'Asia/Karachi')::date, s.event_at
    from page p cross join lateral (
      select e.event_type, e.event_at from public.oshi_parcel_events e
      where e.workspace_id = p_workspace and e.tracking_number = p.tracking_number
      order by (e.event_type = 'delivered') desc, (e.event_type <> 'created') desc,
        e.event_at desc, case e.event_type when 'delivered' then 4 when 'failed' then 3
        when 'shipped' then 2 else 1 end desc, e.event_key
      limit 1
    ) s
    order by p.first_seen desc, p.tracking_number;
$$;
revoke all on function public.oshi_parcel_feed(uuid, date, date) from public, anon, authenticated;
grant execute on function public.oshi_parcel_feed(uuid, date, date) to service_role;
