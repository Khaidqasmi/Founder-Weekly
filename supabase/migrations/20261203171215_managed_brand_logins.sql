-- Managed brand credentials use internal Auth identities. The supplied login
-- label is never placed in auth.users as a verified third-party email.
create table public.portal_managed_logins (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null,
  workspace_id uuid not null,
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  login_email text not null check (login_email = lower(btrim(login_email)) and char_length(login_email) <= 254),
  auth_alias text not null unique check (auth_alias ~ '^brand-[0-9a-f-]{36}@accounts\.founder-weekly-omega\.vercel\.app$'),
  access_role text not null check (access_role in ('operator','viewer')),
  created_at timestamptz not null default now(),
  disabled_at timestamptz,
  unique (workspace_id, login_email),
  foreign key (agency_id, workspace_id) references public.portal_brands(agency_id, workspace_id) on delete cascade
);

alter table public.portal_managed_logins enable row level security;
revoke all on public.portal_managed_logins from public, anon, authenticated;
grant select, insert, update on public.portal_managed_logins to service_role;

create function public.portal_register_brand_login(
  p_owner uuid, p_agency uuid, p_workspace uuid, p_auth_user uuid,
  p_login_email text, p_alias text, p_role text
)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare login_id uuid;
begin
  if not exists (
    select 1 from public.portal_agencies a
    join public.portal_brands b on b.agency_id = a.id
    join public.workspaces w on w.id = b.workspace_id and w.owner_id = a.owner_id
    where a.id = p_agency and a.owner_id = p_owner and b.workspace_id = p_workspace
  ) then raise exception 'Brand access denied'; end if;

  insert into public.portal_managed_logins (agency_id, workspace_id, auth_user_id, login_email, auth_alias, access_role)
    values (p_agency, p_workspace, p_auth_user, lower(btrim(p_login_email)), p_alias, p_role)
    returning id into login_id;

  if p_role = 'operator' then
    insert into public.profiles(id, full_name, email, role) values (p_auth_user, 'Brand operator', p_alias, 'user');
    insert into public.workspace_members(workspace_id, user_id, role) values (p_workspace, p_auth_user, 'member');
  else
    insert into public.portal_grants (agency_id, email, role, workspace_id)
      values (p_agency, p_alias, 'client', p_workspace);
  end if;
  return login_id;
end;
$$;
revoke all on function public.portal_register_brand_login(uuid,uuid,uuid,uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.portal_register_brand_login(uuid,uuid,uuid,uuid,text,text,text) to service_role;

create function public.portal_set_brand_login_active(p_owner uuid, p_agency uuid, p_workspace uuid, p_login uuid, p_enable boolean)
returns void language plpgsql security invoker set search_path = '' as $$
declare managed public.portal_managed_logins%rowtype;
begin
  if not exists (
    select 1 from public.portal_agencies a
    join public.portal_brands b on b.agency_id = a.id
    join public.workspaces w on w.id = b.workspace_id and w.owner_id = a.owner_id
    where a.id = p_agency and a.owner_id = p_owner and b.workspace_id = p_workspace
  ) then raise exception 'Brand access denied'; end if;

  select * into managed from public.portal_managed_logins
    where id = p_login and agency_id = p_agency and workspace_id = p_workspace for update;
  if not found then raise exception 'Account not found'; end if;

  if p_enable then
    if managed.access_role = 'operator' then
      insert into public.workspace_members (workspace_id, user_id, role)
        values (p_workspace, managed.auth_user_id, 'member') on conflict (workspace_id,user_id) do nothing;
    else
      insert into public.portal_grants (agency_id,email,role,workspace_id)
        values (p_agency,managed.auth_alias,'client',p_workspace) on conflict (agency_id,email) do nothing;
    end if;
  else
    if managed.access_role = 'operator' then
      delete from public.workspace_members where workspace_id = p_workspace and user_id = managed.auth_user_id;
    else
      delete from public.portal_grants where agency_id = p_agency and email = managed.auth_alias and workspace_id = p_workspace;
    end if;
  end if;
  update public.portal_managed_logins set disabled_at = case when p_enable then null else now() end where id = managed.id;
end;
$$;
revoke all on function public.portal_set_brand_login_active(uuid,uuid,uuid,uuid,boolean) from public, anon, authenticated;
grant execute on function public.portal_set_brand_login_active(uuid,uuid,uuid,uuid,boolean) to service_role;

-- Validate the logged-in operator again at the point where credentials are saved.
create function public.portal_save_manual_connection(p_user uuid, p_workspace uuid, p_provider text, p_account text, p_credential text, p_secondary text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare saved uuid;
begin
  if not exists (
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
