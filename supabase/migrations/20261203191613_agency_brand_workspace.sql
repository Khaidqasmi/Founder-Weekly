-- Agency owners can now connect their own brands without switching accounts.
-- Existing brand operator logins keep their original, workspace-limited access.
create or replace function public.portal_save_manual_connection(p_user uuid, p_workspace uuid, p_provider text, p_account text, p_credential text, p_secondary text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare saved uuid;
begin
  if not exists (
    select 1 from public.portal_brands b
    join public.portal_agencies a on a.id = b.agency_id
    join public.workspaces w on w.id = b.workspace_id and w.owner_id = a.owner_id
    where b.workspace_id = p_workspace and a.owner_id = p_user
  ) and not exists (
    select 1 from public.portal_managed_logins l
    join public.workspace_members m on m.workspace_id = l.workspace_id and m.user_id = l.auth_user_id
    where l.auth_user_id = p_user and l.workspace_id = p_workspace and l.access_role = 'operator' and l.disabled_at is null
    for update of l
  ) then return false; end if;
  if p_provider not in ('shopify','meta') or p_credential not like 'enc:v1:%' or
     (p_secondary <> '' and p_secondary not like 'enc:v1:%') then return false; end if;
  insert into public.integration_connections
    (workspace_id,provider,status,access_token_encrypted,refresh_token_encrypted,shop_domain,ad_account_id,last_sync_at)
  values (p_workspace,p_provider,'connected',p_credential,p_secondary,
    case when p_provider = 'shopify' then p_account else '' end,
    case when p_provider = 'meta' then p_account else '' end,null)
  on conflict (workspace_id,provider) do update set
    status = excluded.status, access_token_encrypted = excluded.access_token_encrypted,
    refresh_token_encrypted = excluded.refresh_token_encrypted,
    shop_domain = excluded.shop_domain, ad_account_id = excluded.ad_account_id
  -- Do not mix existing history from a different connected account.
  where (p_provider = 'shopify' and coalesce(integration_connections.shop_domain,'') in ('',p_account))
     or (p_provider = 'meta' and regexp_replace(coalesce(integration_connections.ad_account_id,''),'^act_','') in ('',regexp_replace(p_account,'^act_','')))
  returning id into saved;
  return saved is not null;
end;
$$;
revoke all on function public.portal_save_manual_connection(uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.portal_save_manual_connection(uuid,uuid,text,text,text,text) to service_role;

-- Add All time while keeping current portal clients compatible.
create or replace function public.portal_brand_summary(p_actor uuid, p_verified_email text, p_workspace uuid, p_days int)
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
    where m.date between (case when p_days = 0 then '-infinity'::date else current_date - (least(greatest(coalesce(p_days,30),1),90) - 1) end) and current_date
  ), sales as (
    select count(*) as orders, coalesce(sum(o.revenue) filter (where lower(coalesce(o.order_status,'')) not in ('cancelled','canceled','returned')),0) as revenue,
      count(*) filter (where lower(coalesce(o.order_status,'')) in ('cancelled','canceled')) as cancelled,
      count(*) filter (where lower(coalesce(o.payment_method,'')) in ('cod','cash on delivery')) as cod
    from public.orders o join allowed a on o.workspace_id = a.id
    where o.order_date between (case when p_days = 0 then '-infinity'::date else current_date - (least(greatest(coalesce(p_days,30),1),90) - 1) end) and current_date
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

-- Return only the requested page of business data after checking the grant again.
create function public.portal_brand_rows(
  p_actor uuid, p_verified_email text, p_workspace uuid, p_days int, p_section text, p_page int
)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare page_offset int := (least(greatest(coalesce(p_page,1),1),5000) - 1) * 20;
declare start_date date := case when p_days = 0 then '-infinity'::date else current_date - (least(greatest(coalesce(p_days,30),1),90) - 1) end;
declare selected_rows jsonb;
begin
  if not exists (
    select 1 from public.portal_brands b
    join public.portal_agencies a on a.id = b.agency_id
    join public.workspaces w on w.id = b.workspace_id and w.owner_id = a.owner_id
    where b.workspace_id = p_workspace and (a.owner_id = p_actor or exists (
      select 1 from public.portal_grants g
      where g.agency_id = a.id and g.email = lower(btrim(p_verified_email))
        and (g.role = 'team' or (g.role = 'client' and g.workspace_id = b.workspace_id))
    ))
  ) then return null; end if;

  case p_section
    when 'orders' then
      select jsonb_agg(to_jsonb(o) order by o.order_date desc, o.id desc) into selected_rows
      from (select id, order_date, order_id, product_name, quantity, revenue, order_status, payment_method
        from public.orders where workspace_id = p_workspace and order_date between start_date and current_date
        order by order_date desc, id desc limit 21 offset page_offset) o;
    when 'ads' then
      select jsonb_agg(to_jsonb(a) order by a.spend desc, a.campaign_name, a.platform) into selected_rows
      from (select coalesce(campaign_name,'') as campaign_name, coalesce(platform,'') as platform,
        sum(ad_spend) as spend, sum(clicks) as clicks, sum(purchases) as purchases, sum(purchase_revenue) as attributed_sales
        from public.ads where workspace_id = p_workspace and date between start_date and current_date
        group by 1,2 order by spend desc, campaign_name, platform limit 21 offset page_offset) a;
    when 'inventory' then
      select jsonb_agg(to_jsonb(i) order by i.product_name, i.id) into selected_rows
      from (select id, product_name, sku, current_stock, reorder_level, selling_price
        from public.inventory where workspace_id = p_workspace
        order by product_name, id limit 21 offset page_offset) i;
    when 'reports' then
      select jsonb_agg(to_jsonb(r) order by r.week_end desc, r.id desc) into selected_rows
      from (select id, week_start, week_end, revenue, orders_count, ad_spend, roas
        from public.reports where workspace_id = p_workspace and week_end between start_date and current_date
        order by week_end desc, id desc limit 21 offset page_offset) r;
    else
      return null;
  end case;

  selected_rows := coalesce(selected_rows,'[]'::jsonb);
  return jsonb_build_object('rows',selected_rows - 20,'hasMore',jsonb_array_length(selected_rows) > 20);
end;
$$;
revoke all on function public.portal_brand_rows(uuid,text,uuid,int,text,int) from public, anon, authenticated;
grant execute on function public.portal_brand_rows(uuid,text,uuid,int,text,int) to service_role;
