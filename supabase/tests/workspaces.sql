-- Run ONLY against an isolated local Supabase test database after the migration.
-- Example: psql "$LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/workspaces.sql
-- It creates test auth users inside a transaction that is always rolled back on success.
begin;
insert into auth.users (id, email, email_confirmed_at)
values
  ('11111111-1111-4111-8111-111111111111', 'codeflux-owner-test@example.invalid', pg_catalog.now()),
  ('22222222-2222-4222-8222-222222222222', 'codeflux-member-test@example.invalid', pg_catalog.now()),
  ('33333333-3333-4333-8333-333333333333', 'codeflux-outsider-test@example.invalid', pg_catalog.now()),
  ('44444444-4444-4444-8444-444444444444', 'codeflux-unconfirmed-test@example.invalid', null);

do $$ begin
  if pg_catalog.has_function_privilege('anon', 'public.codeflux_create_workspace(text)', 'execute') then
    raise exception 'Anonymous users must not execute workspace functions';
  end if;
  if pg_catalog.has_table_privilege('authenticated', 'public.codeflux_workspaces', 'select')
     or pg_catalog.has_table_privilege('authenticated', 'public.codeflux_workspace_members', 'insert') then
    raise exception 'Authenticated users must not directly access workspace tables';
  end if;
end $$;

set local role authenticated;
select pg_catalog.set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
select pg_catalog.set_config('codeflux.test_workspace', id::text, true) from public.codeflux_create_workspace('Team Alpha');
select public.codeflux_add_workspace_member(pg_catalog.current_setting('codeflux.test_workspace')::uuid, 'codeflux-member-test@example.invalid');

do $$ begin
  if (select pg_catalog.count(*) from public.codeflux_list_workspaces()) <> 1 then raise exception 'Owner must see workspace'; end if;
  if (select pg_catalog.count(*) from public.codeflux_list_workspace_members(pg_catalog.current_setting('codeflux.test_workspace')::uuid)) <> 2 then raise exception 'Owner must see both members'; end if;
  begin
    perform public.codeflux_add_workspace_member(pg_catalog.current_setting('codeflux.test_workspace')::uuid, 'codeflux-member-test@example.invalid');
    raise exception 'Duplicate membership must fail';
  exception when unique_violation then null; end;
end $$;

select pg_catalog.set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);
do $$ begin
  if (select pg_catalog.count(*) from public.codeflux_list_workspaces()) <> 1 then raise exception 'Member must see workspace'; end if;
  if (select pg_catalog.count(*) from public.codeflux_list_workspace_members(pg_catalog.current_setting('codeflux.test_workspace')::uuid)) <> 2 then raise exception 'Member must see member list'; end if;
  begin
    perform public.codeflux_add_workspace_member(pg_catalog.current_setting('codeflux.test_workspace')::uuid, 'codeflux-outsider-test@example.invalid');
    raise exception 'Member must not add people';
  exception when insufficient_privilege then null; end;
end $$;

select pg_catalog.set_config('request.jwt.claims', '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated"}', true);
do $$ begin
  if (select pg_catalog.count(*) from public.codeflux_list_workspaces()) <> 0 then raise exception 'Outsider must not see workspace'; end if;
  if (select pg_catalog.count(*) from public.codeflux_workspace_details(pg_catalog.current_setting('codeflux.test_workspace')::uuid)) <> 0 then raise exception 'Outsider must not see details'; end if;
  begin
    perform * from public.codeflux_list_workspace_members(pg_catalog.current_setting('codeflux.test_workspace')::uuid);
    raise exception 'Outsider must not list members';
  exception when insufficient_privilege then null; end;
end $$;

select pg_catalog.set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-8444-444444444444","role":"authenticated"}', true);
do $$ begin
  begin
    perform * from public.codeflux_create_workspace('Must fail');
    raise exception 'Unconfirmed accounts must not create workspaces';
  exception when sqlstate '28000' then null; end;
end $$;

rollback;
