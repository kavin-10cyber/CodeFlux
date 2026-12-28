-- Run ONLY in an isolated local Supabase database, after both migrations.
-- Creates a synthetic user and workspace inside a transaction; rolls back on success.
begin;
insert into auth.users (id, email, email_confirmed_at)
values ('11111111-1111-4111-8111-111111111111', 'codeflux-document-test@example.invalid', pg_catalog.now());
insert into public.codeflux_workspaces(id, name, owner_id)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Document test', '11111111-1111-4111-8111-111111111111');
do $$ begin
  if pg_catalog.has_function_privilege('anon', 'public.codeflux_load_document(uuid)', 'execute')
    or pg_catalog.has_function_privilege('authenticated', 'public.codeflux_save_document(uuid,text,integer)', 'execute')
    or pg_catalog.has_table_privilege('authenticated', 'public.codeflux_workspace_documents', 'select') then
    raise exception 'Document data must not be accessible through user roles';
  end if;
  if not pg_catalog.has_function_privilege('service_role', 'public.codeflux_load_document(uuid)', 'execute')
    or not pg_catalog.has_function_privilege('service_role', 'public.codeflux_save_document(uuid,text,integer)', 'execute') then
    raise exception 'Server role must be able to execute document functions';
  end if;
end $$;
set local role service_role;
do $$
declare v_id uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
begin
  if (select pg_catalog.count(*) from public.codeflux_load_document(v_id)) <> 0 then raise exception 'New document should be empty'; end if;
  if (select version from public.codeflux_save_document(v_id, 'AQID', 0)) <> 1 then raise exception 'First save must use version 1'; end if;
  if (select state_base64 from public.codeflux_load_document(v_id)) <> 'AQID' then raise exception 'Saved state did not round trip'; end if;
  if (select version from public.codeflux_save_document(v_id, 'BAUG', 1)) <> 2 then raise exception 'Second save must use version 2'; end if;
  begin
    perform public.codeflux_save_document(v_id, 'BwgJ', 1);
    raise exception 'Stale writes must fail';
  exception when serialization_failure then null; end;
  if (select state_base64 from public.codeflux_load_document(v_id)) <> 'BAUG' then raise exception 'Stale write modified data'; end if;
end $$;
rollback;
