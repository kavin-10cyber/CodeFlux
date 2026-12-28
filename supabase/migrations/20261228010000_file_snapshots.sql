-- Step 14: named snapshots of a file's encoded Yjs state.
-- Apply once as the Supabase project database owner, after the Step 13 migration.
begin;
create table public.codeflux_file_snapshots (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  file_id uuid not null references public.codeflux_files(id) on delete cascade,
  label text not null check (pg_catalog.char_length(pg_catalog.btrim(label)) between 1 and 80),
  kind text not null check (kind in ('manual', 'pre_restore')),
  state bytea not null check (pg_catalog.octet_length(state) <= 5242880),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default pg_catalog.now()
);
create index codeflux_snapshots_file_created_idx on public.codeflux_file_snapshots(file_id, created_at desc, id);
alter table public.codeflux_file_snapshots enable row level security;
revoke all on table public.codeflux_file_snapshots from public, anon, authenticated;

-- These functions are only callable with the server secret. The application
-- checks the user's identity and membership in the file's workspace first.
create function public.codeflux_create_file_snapshot(p_file_id uuid, p_label text, p_kind text, p_state_base64 text, p_created_by uuid)
returns table(id uuid, file_id uuid, label text, kind text, created_by uuid, created_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_label text := pg_catalog.btrim(p_label);
  v_state bytea := pg_catalog.decode(p_state_base64, 'base64');
begin
  if v_label is null or pg_catalog.char_length(v_label) not between 1 and 80
     or p_kind is null or p_kind not in ('manual','pre_restore')
     or v_state is null or pg_catalog.octet_length(v_state) > 5242880
     or p_created_by is null then
    raise exception 'Invalid snapshot' using errcode = '22023';
  end if;
  insert into public.codeflux_file_snapshots(file_id, label, kind, state, created_by)
  values (p_file_id, v_label, p_kind, v_state, p_created_by)
  returning codeflux_file_snapshots.id into v_id;
  return query select s.id, s.file_id, s.label, s.kind, s.created_by, s.created_at
    from public.codeflux_file_snapshots s where s.id = v_id;
end;
$$;
create function public.codeflux_list_file_snapshots(p_file_id uuid, p_before_created_at timestamptz, p_before_id uuid)
returns table(id uuid, file_id uuid, label text, kind text, created_by uuid, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select s.id, s.file_id, s.label, s.kind, s.created_by, s.created_at
    from public.codeflux_file_snapshots s
    where s.file_id = p_file_id
      and ((p_before_created_at is null and p_before_id is null)
        or (p_before_created_at is not null and p_before_id is not null
          and (s.created_at, s.id) < (p_before_created_at, p_before_id)))
    order by s.created_at desc, s.id desc limit 50;
$$;
create function public.codeflux_get_file_snapshot(p_file_id uuid, p_snapshot_id uuid)
returns table(id uuid, file_id uuid, label text, kind text, created_by uuid, created_at timestamptz, state_base64 text)
language sql stable security definer set search_path = ''
as $$
  select s.id, s.file_id, s.label, s.kind, s.created_by, s.created_at, pg_catalog.encode(s.state, 'base64')
    from public.codeflux_file_snapshots s where s.file_id = p_file_id and s.id = p_snapshot_id;
$$;
revoke all on function public.codeflux_create_file_snapshot(uuid,text,text,text,uuid) from public, anon, authenticated;
revoke all on function public.codeflux_list_file_snapshots(uuid,timestamptz,uuid) from public, anon, authenticated;
revoke all on function public.codeflux_get_file_snapshot(uuid,uuid) from public, anon, authenticated;
grant execute on function public.codeflux_create_file_snapshot(uuid,text,text,text,uuid) to service_role;
grant execute on function public.codeflux_list_file_snapshots(uuid,timestamptz,uuid) to service_role;
grant execute on function public.codeflux_get_file_snapshot(uuid,uuid) to service_role;
commit;
