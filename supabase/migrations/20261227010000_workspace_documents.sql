-- Step 12: a single Yjs document per workspace, accessible only to the server.
-- Review and apply once as the Supabase project database owner.
begin;
create table public.codeflux_workspace_documents (
  workspace_id uuid primary key references public.codeflux_workspaces(id) on delete cascade,
  state bytea not null check (pg_catalog.octet_length(state) <= 5242880),
  version integer not null check (version > 0),
  updated_at timestamptz not null default pg_catalog.now()
);
alter table public.codeflux_workspace_documents enable row level security;
revoke all on table public.codeflux_workspace_documents from public, anon, authenticated;

create function public.codeflux_load_document(p_workspace_id uuid)
returns table(state_base64 text, version integer)
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.encode(d.state, 'base64'), d.version
  from public.codeflux_workspace_documents d where d.workspace_id = p_workspace_id;
$$;

create function public.codeflux_save_document(p_workspace_id uuid, p_state_base64 text, p_expected_version integer)
returns table(version integer)
language plpgsql security definer set search_path = ''
as $$
declare
  v_state bytea := pg_catalog.decode(p_state_base64, 'base64');
  v_version integer;
begin
  if p_expected_version is null or p_expected_version < 0 or pg_catalog.octet_length(v_state) > 5242880 then
    raise exception 'Invalid document state' using errcode = '22023';
  end if;
  insert into public.codeflux_workspace_documents as d(workspace_id, state, version)
  select p_workspace_id, v_state, 1 where p_expected_version = 0
  on conflict (workspace_id) do update
    set state = excluded.state, version = d.version + 1, updated_at = pg_catalog.now()
    where d.version = p_expected_version
  returning d.version into v_version;
  if p_expected_version > 0 then
    update public.codeflux_workspace_documents as d
      set state = v_state, version = d.version + 1, updated_at = pg_catalog.now()
      where d.workspace_id = p_workspace_id and d.version = p_expected_version
      returning d.version into v_version;
  end if;
  if v_version is null then
    raise exception 'Document version conflict' using errcode = '40001';
  end if;
  return query select v_version;
end;
$$;
revoke all on function public.codeflux_load_document(uuid) from public, anon, authenticated;
revoke all on function public.codeflux_save_document(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.codeflux_load_document(uuid) to service_role;
grant execute on function public.codeflux_save_document(uuid, text, integer) to service_role;
commit;
