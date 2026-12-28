-- Run ONLY on an isolated local Supabase database after all four migrations.
-- Synthetic users and records are rolled back on success.
begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('11111111-1111-4111-8111-111111111111','snapshot-owner@example.invalid',pg_catalog.now());
insert into public.codeflux_workspaces(id,name,owner_id) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Snapshot test','11111111-1111-4111-8111-111111111111');
insert into public.codeflux_files(id,workspace_id,name) values
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','one.py'),
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','two.py');
do $$ begin
  if pg_catalog.has_table_privilege('authenticated','public.codeflux_file_snapshots','select')
    or pg_catalog.has_function_privilege('authenticated','public.codeflux_create_file_snapshot(uuid,text,text,text,uuid)','execute')
    or pg_catalog.has_function_privilege('anon','public.codeflux_get_file_snapshot(uuid,uuid)','execute') then
    raise exception 'Snapshot storage must not be directly available to users';
  end if;
  if not pg_catalog.has_function_privilege('service_role','public.codeflux_get_file_snapshot(uuid,uuid)','execute') then
    raise exception 'Server role must be able to read snapshots';
  end if;
end $$;
set local role service_role;
do $$
declare f uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'; other_file uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'; snapshot_id uuid;
begin
  select id into snapshot_id from public.codeflux_create_file_snapshot(f, 'First version', 'manual', 'AQID', '11111111-1111-4111-8111-111111111111');
  if (select pg_catalog.count(*) from public.codeflux_list_file_snapshots(f,null,null)) <> 1 then raise exception 'Snapshot must be listed for its file'; end if;
  if (select state_base64 from public.codeflux_get_file_snapshot(f,snapshot_id)) <> 'AQID' then raise exception 'Snapshot state must round trip'; end if;
  if (select pg_catalog.count(*) from public.codeflux_get_file_snapshot(other_file,snapshot_id)) <> 0 then raise exception 'Snapshot must not be accessible through a different file'; end if;
  begin
    perform * from public.codeflux_create_file_snapshot(f, ' ', 'manual', 'AQID', '11111111-1111-4111-8111-111111111111');
    raise exception 'Empty snapshot labels must fail';
  exception when invalid_parameter_value then null; end;
end $$;
rollback;
