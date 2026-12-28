-- Step 13: one metadata row and one persisted Yjs document per file.
-- STOP all CodeFlux servers and clients and back up the project before applying.
-- Copying the legacy single-document state is safe only while old writers are stopped.
begin;

create table public.codeflux_files (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  workspace_id uuid not null references public.codeflux_workspaces(id) on delete cascade,
  name text not null check (pg_catalog.char_length(pg_catalog.btrim(name)) between 1 and 100),
  created_at timestamptz not null default pg_catalog.now()
);
create unique index codeflux_file_name_idx on public.codeflux_files(workspace_id, pg_catalog.lower(name));
create index codeflux_files_workspace_idx on public.codeflux_files(workspace_id);
create table public.codeflux_file_documents (
  file_id uuid primary key references public.codeflux_files(id) on delete cascade,
  state bytea not null check (pg_catalog.octet_length(state) <= 5242880),
  version integer not null check (version > 0),
  updated_at timestamptz not null default pg_catalog.now()
);
alter table public.codeflux_files enable row level security;
alter table public.codeflux_file_documents enable row level security;
revoke all on table public.codeflux_files from public, anon, authenticated;
revoke all on table public.codeflux_file_documents from public, anon, authenticated;

-- Every old workspace gets a first file, with the old UUID and unchanged Yjs state.
insert into public.codeflux_files(id, workspace_id, name, created_at)
select w.id, w.id, 'scratch.txt', w.created_at from public.codeflux_workspaces w;
insert into public.codeflux_file_documents(file_id, state, version, updated_at)
select d.workspace_id, d.state, d.version, d.updated_at from public.codeflux_workspace_documents d;
-- Legacy documents are deliberately retained as a backup. Do not run old servers after migration.

create function public.codeflux_list_files(p_workspace_id uuid)
returns table(id uuid, workspace_id uuid, name text, created_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.codeflux_workspace_members m join auth.users u on u.id = m.user_id where m.workspace_id = p_workspace_id and m.user_id = auth.uid() and u.email_confirmed_at is not null) then
    raise exception 'Workspace not found or access denied' using errcode = '42501';
  end if;
  -- Create the first scratch file for workspaces created after this migration.
  insert into public.codeflux_files(id, workspace_id, name) values (p_workspace_id, p_workspace_id, 'scratch.txt') on conflict do nothing;
  return query select f.id, f.workspace_id, f.name, f.created_at from public.codeflux_files f where f.workspace_id = p_workspace_id order by f.created_at, f.id;
end;
$$;

create function public.codeflux_file_details(p_workspace_id uuid, p_file_id uuid)
returns table(id uuid, workspace_id uuid, name text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select f.id, f.workspace_id, f.name, f.created_at
  from public.codeflux_files f join public.codeflux_workspace_members m on m.workspace_id = f.workspace_id
  join auth.users u on u.id = m.user_id
  where f.workspace_id = p_workspace_id and f.id = p_file_id and m.user_id = auth.uid() and u.email_confirmed_at is not null;
$$;

create function public.codeflux_create_file(p_workspace_id uuid, p_name text)
returns table(id uuid, workspace_id uuid, name text, created_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_name text := pg_catalog.btrim(p_name);
begin
  if not exists (select 1 from public.codeflux_workspace_members m join auth.users u on u.id = m.user_id where m.workspace_id = p_workspace_id and m.user_id = auth.uid() and u.email_confirmed_at is not null) then
    raise exception 'Workspace not found or access denied' using errcode = '42501';
  end if;
  if v_name is null or pg_catalog.char_length(v_name) not between 1 and 100 or v_name in ('.','..') or v_name ~ '[[:cntrl:]]' or pg_catalog.strpos(v_name, '/') > 0 or pg_catalog.strpos(v_name, E'\\') > 0 then
    raise exception 'Invalid file name' using errcode = '22023';
  end if;
  insert into public.codeflux_files(workspace_id, name) values (p_workspace_id, v_name) returning codeflux_files.id into v_id;
  return query select f.id, f.workspace_id, f.name, f.created_at from public.codeflux_files f where f.id = v_id;
end;
$$;

create function public.codeflux_rename_file(p_workspace_id uuid, p_file_id uuid, p_name text)
returns table(id uuid, workspace_id uuid, name text, created_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare v_name text := pg_catalog.btrim(p_name);
begin
  if not exists (select 1 from public.codeflux_workspace_members m join auth.users u on u.id = m.user_id where m.workspace_id = p_workspace_id and m.user_id = auth.uid() and u.email_confirmed_at is not null) then
    raise exception 'Workspace not found or access denied' using errcode = '42501';
  end if;
  if v_name is null or pg_catalog.char_length(v_name) not between 1 and 100 or v_name in ('.','..') or v_name ~ '[[:cntrl:]]' or pg_catalog.strpos(v_name, '/') > 0 or pg_catalog.strpos(v_name, E'\\') > 0 then
    raise exception 'Invalid file name' using errcode = '22023';
  end if;
  update public.codeflux_files f set name = v_name where f.id = p_file_id and f.workspace_id = p_workspace_id;
  if not found then raise exception 'File not found' using errcode = 'P0002'; end if;
  return query select f.id, f.workspace_id, f.name, f.created_at from public.codeflux_files f where f.id = p_file_id and f.workspace_id = p_workspace_id;
end;
$$;

create function public.codeflux_load_file_document(p_file_id uuid)
returns table(state_base64 text, version integer)
language sql stable security definer set search_path = ''
as $$ select pg_catalog.encode(d.state, 'base64'), d.version from public.codeflux_file_documents d where d.file_id = p_file_id; $$;
create function public.codeflux_save_file_document(p_file_id uuid, p_state_base64 text, p_expected_version integer)
returns table(version integer)
language plpgsql security definer set search_path = ''
as $$
declare v_state bytea := pg_catalog.decode(p_state_base64, 'base64'); v_version integer;
begin
  if p_expected_version is null or p_expected_version < 0 or pg_catalog.octet_length(v_state) > 5242880 then raise exception 'Invalid document state' using errcode = '22023'; end if;
  insert into public.codeflux_file_documents as d(file_id, state, version)
  select p_file_id, v_state, 1 where p_expected_version = 0
  on conflict (file_id) do update set state = excluded.state, version = d.version + 1, updated_at = pg_catalog.now() where d.version = p_expected_version
  returning d.version into v_version;
  if p_expected_version > 0 then
    update public.codeflux_file_documents as d set state = v_state, version = d.version + 1, updated_at = pg_catalog.now()
    where d.file_id = p_file_id and d.version = p_expected_version returning d.version into v_version;
  end if;
  if v_version is null then raise exception 'Document version conflict' using errcode = '40001'; end if;
  return query select v_version;
end;
$$;

revoke all on function public.codeflux_list_files(uuid) from public, anon, authenticated;
revoke all on function public.codeflux_file_details(uuid,uuid) from public, anon, authenticated;
revoke all on function public.codeflux_create_file(uuid,text) from public, anon, authenticated;
revoke all on function public.codeflux_rename_file(uuid,uuid,text) from public, anon, authenticated;
revoke all on function public.codeflux_load_file_document(uuid) from public, anon, authenticated;
revoke all on function public.codeflux_save_file_document(uuid,text,integer) from public, anon, authenticated;
grant execute on function public.codeflux_list_files(uuid) to authenticated;
grant execute on function public.codeflux_file_details(uuid,uuid) to authenticated;
grant execute on function public.codeflux_create_file(uuid,text) to authenticated;
grant execute on function public.codeflux_rename_file(uuid,uuid,text) to authenticated;
grant execute on function public.codeflux_load_file_document(uuid) to service_role;
grant execute on function public.codeflux_save_file_document(uuid,text,integer) to service_role;
commit;
