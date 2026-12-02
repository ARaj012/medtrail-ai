-- Security Advisor fix (owner: Member 3).
-- Supabase created public.rls_auto_enable() (a SECURITY DEFINER helper that switches RLS on for new
-- tables). The advisor warns that the website roles (anon, authenticated) may call it through
-- /rest/v1/rpc. Nobody needs to call it by hand, so only the database itself keeps that right.
-- Safe to run more than once, and on databases where the function does not exist (the local stack).
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;
