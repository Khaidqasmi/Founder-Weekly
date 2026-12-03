-- Agency access is separate from existing workspace memberships.
create table public.portal_agencies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 90),
  created_at timestamptz not null default now()
);
create table public.portal_brands (
  agency_id uuid not null references public.portal_agencies(id) on delete cascade,
  workspace_id uuid not null unique references public.workspaces(id) on delete cascade,
  primary key (agency_id, workspace_id)
);
create table public.portal_grants (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.portal_agencies(id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and char_length(email) <= 254 and position('@' in email) > 1),
  role text not null check (role in ('team', 'client')),
  workspace_id uuid,
  created_at timestamptz not null default now(),
  unique (agency_id, email),
  foreign key (agency_id, workspace_id) references public.portal_brands(agency_id, workspace_id) on delete cascade,
  check ((role = 'team' and workspace_id is null) or (role = 'client' and workspace_id is not null))
);
create index portal_grants_email on public.portal_grants(email);
create unique index portal_client_email_once on public.portal_grants(email) where role = 'client';

alter table public.portal_agencies enable row level security;
alter table public.portal_brands enable row level security;
alter table public.portal_grants enable row level security;
revoke all on public.portal_agencies, public.portal_brands, public.portal_grants from public, anon, authenticated;
grant select, insert, delete on public.portal_agencies, public.portal_brands, public.portal_grants to service_role;

create function public.portal_create_brand(p_agency uuid, p_owner uuid, p_name text, p_email text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare brand uuid;
begin
  if not exists (select 1 from public.portal_agencies where id = p_agency and owner_id = p_owner) then
    raise exception 'Agency access denied';
  end if;
  if char_length(btrim(p_name)) not between 2 and 90 then
    raise exception 'Invalid brand name';
  end if;
  insert into public.profiles (id, full_name, email, role)
    values (p_owner, 'Agency owner', p_email, 'user') on conflict (id) do nothing;
  insert into public.workspaces(owner_id, business_name)
    values (p_owner, btrim(p_name)) returning id into brand;
  insert into public.portal_brands(agency_id, workspace_id) values (p_agency, brand);
  return brand;
end;
$$;
revoke all on function public.portal_create_brand(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.portal_create_brand(uuid, uuid, text, text) to service_role;

-- Only the app server may call this. The data query independently checks the
-- verified actor and brand grant so even a stale switch/list cannot disclose data.
create function public.portal_brand_summary(p_actor uuid, p_verified_email text, p_workspace uuid, p_days int)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with allowed as (
    select w.id, w.business_name, w.currency
    from public.portal_brands b
    join public.portal_agencies a on a.id = b.agency_id
    join public.workspaces w on w.id = b.workspace_id
    where b.workspace_id = p_workspace and w.owner_id = a.owner_id
      and (a.owner_id = p_actor or exists (
        select 1 from public.portal_grants g
        where g.agency_id = b.agency_id and g.email = lower(btrim(p_verified_email))
          and (g.role = 'team' or (g.role = 'client' and g.workspace_id = b.workspace_id))
      ))
  ), spend as (
    select coalesce(sum(m.ad_spend),0) as cost, coalesce(sum(m.purchase_revenue),0) as attributed
    from public.ads m join allowed a on m.workspace_id = a.id
    where m.date between current_date - (least(greatest(coalesce(p_days,30),1),90) - 1) and current_date
  ), sales as (
    select count(*) as orders, coalesce(sum(o.revenue) filter (where lower(coalesce(o.order_status,'')) not in ('cancelled','canceled','returned')),0) as revenue,
      count(*) filter (where lower(coalesce(o.order_status,'')) in ('cancelled','canceled')) as cancelled,
      count(*) filter (where lower(coalesce(o.payment_method,'')) in ('cod','cash on delivery')) as cod
    from public.orders o join allowed a on o.workspace_id = a.id
    where o.order_date between current_date - (least(greatest(coalesce(p_days,30),1),90) - 1) and current_date
  ), reports as (
    select coalesce(jsonb_agg(to_jsonb(r) order by r.week_end desc), '[]'::jsonb) as rows
    from (
      select r.week_start, r.week_end, r.revenue, r.orders_count, r.ad_spend, r.roas
      from public.reports r join allowed a on r.workspace_id = a.id
      order by r.week_end desc limit 8
    ) r
  ), connections as (
    select coalesce(jsonb_agg(jsonb_build_object('provider',c.provider,'status',c.status,'last_sync_at',c.last_sync_at)), '[]'::jsonb) as rows
    from public.integration_connections c join allowed a on c.workspace_id = a.id
  )
  select jsonb_build_object(
    'brand', a.business_name, 'currency', a.currency, 'orders', s.orders, 'revenue', s.revenue,
    'cancelled', s.cancelled, 'cod', s.cod, 'adSpend', m.cost,
    'roas', case when m.cost > 0 then m.attributed/m.cost else null end,
    'reports', r.rows, 'connections', c.rows
  )
  from allowed a cross join sales s cross join spend m cross join reports r cross join connections c;
$$;
revoke all on function public.portal_brand_summary(uuid, text, uuid, int) from public, anon, authenticated;
grant execute on function public.portal_brand_summary(uuid, text, uuid, int) to service_role;
