-- Step 10: workspace metadata only. This migration does not secure the demo WebSocket.
-- Apply as the project database owner in Supabase; review before running.
begin;

create table public.codeflux_workspaces (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  name text not null check (pg_catalog.char_length(pg_catalog.btrim(name)) between 1 and 80),
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now()
);

create table public.codeflux_workspace_members (
  workspace_id uuid not null references public.codeflux_workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  created_at timestamptz not null default pg_catalog.now(),
  primary key (workspace_id, user_id)
);
create index codeflux_members_user_idx on public.codeflux_workspace_members(user_id);

-- Raw tables are not available through the Data API. The narrowly scoped
-- functions below check auth.uid() and perform every permitted operation.
alter table public.codeflux_workspaces enable row level security;
alter table public.codeflux_workspace_members enable row level security;
revoke all on table public.codeflux_workspaces from public, anon, authenticated;
revoke all on table public.codeflux_workspace_members from public, anon, authenticated;

create function public.codeflux_create_workspace(p_name text)
returns table(id uuid, name text, owner_id uuid, created_at timestamptz, role text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_workspace uuid;
  v_name text := pg_catalog.btrim(p_name);
begin
  if v_user is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if not exists (select 1 from auth.users u where u.id = v_user and u.email_confirmed_at is not null) then
    raise exception 'Confirmed account required' using errcode = '28000';
  end if;
  if v_name is null or pg_catalog.char_length(v_name) not between 1 and 80 then
    raise exception 'Workspace name must contain 1 to 80 characters' using errcode = '22023';
  end if;
  insert into public.codeflux_workspaces(name, owner_id) values (v_name, v_user) returning codeflux_workspaces.id into v_workspace;
  insert into public.codeflux_workspace_members(workspace_id, user_id, role) values (v_workspace, v_user, 'owner');
  return query select w.id, w.name, w.owner_id, w.created_at, 'owner'::text from public.codeflux_workspaces w where w.id = v_workspace;
end;
$$;

create function public.codeflux_list_workspaces()
returns table(id uuid, name text, owner_id uuid, created_at timestamptz, role text)
language sql stable security definer set search_path = ''
as $$
  select w.id, w.name, w.owner_id, w.created_at, m.role
  from public.codeflux_workspaces w
  join public.codeflux_workspace_members m on m.workspace_id = w.id
  where auth.uid() is not null and m.user_id = auth.uid()
    and exists (select 1 from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null)
  order by w.created_at desc, w.id;
$$;

create function public.codeflux_workspace_details(p_workspace_id uuid)
returns table(id uuid, name text, owner_id uuid, created_at timestamptz, role text)
language sql stable security definer set search_path = ''
as $$
  select w.id, w.name, w.owner_id, w.created_at, m.role
  from public.codeflux_workspaces w
  join public.codeflux_workspace_members m on m.workspace_id = w.id
  where auth.uid() is not null and m.user_id = auth.uid() and w.id = p_workspace_id
    and exists (select 1 from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null);
$$;

create function public.codeflux_list_workspace_members(p_workspace_id uuid)
returns table(user_id uuid, email text, role text, joined_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if not exists (select 1 from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null) then
    raise exception 'Confirmed account required' using errcode = '28000';
  end if;
  if not exists (select 1 from public.codeflux_workspace_members m where m.workspace_id = p_workspace_id and m.user_id = auth.uid()) then
    raise exception 'Workspace not found or access denied' using errcode = '42501';
  end if;
  return query select m.user_id, u.email::text, m.role, m.created_at
    from public.codeflux_workspace_members m join auth.users u on u.id = m.user_id
    where m.workspace_id = p_workspace_id order by m.created_at, m.user_id;
end;
$$;

create function public.codeflux_add_workspace_member(p_workspace_id uuid, p_email text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_member uuid;
  v_email text := pg_catalog.lower(pg_catalog.btrim(p_email));
begin
  if v_user is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if not exists (select 1 from auth.users u where u.id = v_user and u.email_confirmed_at is not null) then
    raise exception 'Confirmed account required' using errcode = '28000';
  end if;
  if not exists (select 1 from public.codeflux_workspaces w where w.id = p_workspace_id and w.owner_id = v_user) then
    raise exception 'Workspace not found or access denied' using errcode = '42501';
  end if;
  if v_email is null or pg_catalog.char_length(v_email) not between 3 and 254 then
    raise exception 'Invalid email address' using errcode = '22023';
  end if;
  begin
    select u.id into strict v_member from auth.users u
      where pg_catalog.lower(u.email) = v_email and u.email_confirmed_at is not null;
  exception when no_data_found or too_many_rows then
    raise exception 'Registered user not available' using errcode = 'P0002';
  end;
  insert into public.codeflux_workspace_members(workspace_id, user_id, role)
    values (p_workspace_id, v_member, 'member');
exception when unique_violation then
  raise exception 'User is already a workspace member' using errcode = '23505';
end;
$$;

revoke all on function public.codeflux_create_workspace(text) from public, anon, authenticated;
revoke all on function public.codeflux_list_workspaces() from public, anon, authenticated;
revoke all on function public.codeflux_workspace_details(uuid) from public, anon, authenticated;
revoke all on function public.codeflux_list_workspace_members(uuid) from public, anon, authenticated;
revoke all on function public.codeflux_add_workspace_member(uuid, text) from public, anon, authenticated;
grant execute on function public.codeflux_create_workspace(text) to authenticated;
grant execute on function public.codeflux_list_workspaces() to authenticated;
grant execute on function public.codeflux_workspace_details(uuid) to authenticated;
grant execute on function public.codeflux_list_workspace_members(uuid) to authenticated;
grant execute on function public.codeflux_add_workspace_member(uuid, text) to authenticated;

commit;
