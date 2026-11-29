create function public.processlens_session_active() returns boolean language sql stable security invoker set search_path='' as $$ select processlens_private.session_owner() is not null $$;
revoke all on function public.processlens_session_active() from public,anon;
grant execute on function public.processlens_session_active() to authenticated;
