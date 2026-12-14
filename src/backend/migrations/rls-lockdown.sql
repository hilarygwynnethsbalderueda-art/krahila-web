-- Krahila Management System: Supabase PostgREST Lockdown (RLS)
-- Payload connects directly via the Postgres database role (which bypasses RLS),
-- so enabling RLS with NO permissive policies for `anon` or `authenticated`
-- prevents any public access through Supabase's PostgREST Data API.

DO $$
DECLARE
  tbl RECORD;
BEGIN
  FOR tbl IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl.tablename);
  END LOOP;
END
$$;
