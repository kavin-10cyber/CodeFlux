-- Run ONLY on an isolated local Supabase database after all three migrations.
-- Inserts synthetic users inside a transaction and rolls back on success.
begin;
insert into auth.users(id, email, email_confirmed_at) values
 ('11111111-1111-4111-8111-111111111111', 'file-owner@example.invalid', pg_catalog.now()),
 ('22222222-2222-4222-8222-222222222222', 'file-outsider@example.invalid', pg_catalog.now());
insert into public.codeflux_workspaces(id,name,owner_id) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'File test', '11111111-1111-4111-8111-111111111111');
insert into public.codeflux_workspace_members(workspace_id,user_id,role) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','owner');
do $$ begin
  if pg_catalog.has_table_privilege('authenticated','public.codeflux_files','select') or pg_catalog.has_table_privilege('authenticated','public.codeflux_file_documents','select')
     or pg_catalog.has_function_privilege('authenticated','public.codeflux_load_file_document(uuid)','execute')
     or pg_catalog.has_function_privilege('anon','public.codeflux_create_file(uuid,text)','execute') then
    raise exception 'File data and privileged functions must not be directly available';
  end if;
end $$;
set local role authenticated;
select pg_catalog.set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}',true);
do $$
declare w uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; f uuid;
begin
  if (select pg_catalog.count(*) from public.codeflux_list_files(w)) <> 1 then raise exception 'Default file missing'; end if;
  select id into f from public.codeflux_create_file(w,'main.c');
  perform pg_catalog.set_config('codeflux.test_file', f::text, true);
  if (select pg_catalog.count(*) from public.codeflux_file_details(w,f)) <> 1 then raise exception 'Owner cannot access file'; end if;
  perform * from public.codeflux_rename_file(w,f,'main.py');
  begin
    perform * from public.codeflux_create_file(w,'MAIN.PY');
    raise exception 'Duplicate file names must fail';
  exception when unique_violation then null; end;
  begin
    perform * from public.codeflux_create_file(w,'../bad');
    raise exception 'Path separators must fail';
  exception when invalid_parameter_value then null; end;
end $$;
select pg_catalog.set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}',true);
do $$
declare w uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; f uuid := pg_catalog.current_setting('codeflux.test_file')::uuid;
begin
  if (select pg_catalog.count(*) from public.codeflux_file_details(w,f)) <> 0 then raise exception 'Outsider can read file'; end if;
  begin
    perform * from public.codeflux_list_files(w);
    raise exception 'Outsider can list files';
  exception when insufficient_privilege then null; end;
end $$;
set local role service_role;
do $$
declare f uuid := pg_catalog.current_setting('codeflux.test_file')::uuid;
begin
  if (select version from public.codeflux_save_file_document(f,'AQID',0)) <> 1 then raise exception 'First save failed'; end if;
  if (select state_base64 from public.codeflux_load_file_document(f)) <> 'AQID' then raise exception 'File state did not round trip'; end if;
  begin
    perform * from public.codeflux_save_file_document(f,'BAUG',0);
    raise exception 'Stale file save must fail';
  exception when serialization_failure then null; end;
end $$;
rollback;
