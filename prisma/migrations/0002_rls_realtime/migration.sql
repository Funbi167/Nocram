-- Row Level Security + Supabase Realtime wiring.
--
-- Threat model: the Next.js API connects with the DB owner role (Prisma) and enforces authorization in code.
-- Browser clients hold the Supabase anon key + a user JWT, so they can reach tables via PostgREST/Realtime.
-- We therefore (1) enable RLS on every table with NO policies (deny-all) and (2) add only the narrow
-- SELECT policies needed for realtime chat. There are deliberately NO INSERT/UPDATE/DELETE policies:
-- all writes go through the API, which validates membership, content and rate limits.
--
-- Supabase-specific objects (auth schema, roles, publication) are guarded so this migration also runs
-- on a plain Postgres instance (CI / shadow database).

ALTER TABLE "users"           ENABLE ROW LEVEL SECURITY;
ALTER TABLE "schools"         ENABLE ROW LEVEL SECURITY;
ALTER TABLE "departments"     ENABLE ROW LEVEL SECURITY;
ALTER TABLE "courses"         ENABLE ROW LEVEL SECURITY;
ALTER TABLE "enrollments"     ENABLE ROW LEVEL SECURITY;
ALTER TABLE "topics"          ENABLE ROW LEVEL SECURITY;
ALTER TABLE "lessons"         ENABLE ROW LEVEL SECURITY;
ALTER TABLE "lesson_progress" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "streaks"         ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_access_logs"  ENABLE ROW LEVEL SECURITY;
ALTER TABLE "study_groups"    ENABLE ROW LEVEL SECURITY;
ALTER TABLE "group_members"   ENABLE ROW LEVEL SECURITY;
ALTER TABLE "group_messages"  ENABLE ROW LEVEL SECURITY;

-- Membership check used by policies. SECURITY DEFINER avoids recursive RLS evaluation on group_members.
-- plpgsql (not sql) so the body is not resolved at creation time when auth.uid() is absent (plain Postgres).
CREATE OR REPLACE FUNCTION public.is_group_member(p_group_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.group_members gm
    WHERE gm.group_id = p_group_id AND gm.user_id = auth.uid()
  );
END;
$$;

DO $$
BEGIN
  -- Tie profile rows to Supabase Auth identities (cascade when the auth user is deleted).
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'auth')
     AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_id_auth_fkey') THEN
    EXECUTE 'ALTER TABLE public.users ADD CONSTRAINT users_id_auth_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    -- Remove Supabase's permissive default grants, then grant back only what the chat UI needs.
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated';
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.is_group_member(uuid) FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.is_group_member(uuid) TO authenticated';
    EXECUTE 'GRANT SELECT ON public.group_messages, public.group_members, public.study_groups TO authenticated';

    EXECUTE 'DROP POLICY IF EXISTS group_messages_select_members ON public.group_messages';
    EXECUTE 'CREATE POLICY group_messages_select_members ON public.group_messages FOR SELECT TO authenticated USING (public.is_group_member(group_id))';

    EXECUTE 'DROP POLICY IF EXISTS group_members_select_co_members ON public.group_members';
    EXECUTE 'CREATE POLICY group_members_select_co_members ON public.group_members FOR SELECT TO authenticated USING (public.is_group_member(group_id))';

    EXECUTE 'DROP POLICY IF EXISTS study_groups_select_members ON public.study_groups';
    EXECUTE 'CREATE POLICY study_groups_select_members ON public.study_groups FOR SELECT TO authenticated USING (public.is_group_member(id))';
  END IF;

  -- Publish chat inserts to Supabase Realtime (Postgres Changes). RLS above filters who receives each row.
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'group_messages'
     ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.group_messages';
  END IF;
END
$$;
