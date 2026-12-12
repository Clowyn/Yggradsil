-- ==============================================================================
-- Migration: 14_feedback_reports.sql
-- Description: Creates public.feedback_reports for player & GM bug reports and
--              feature suggestions with strict per-account RLS using
--              SECURITY DEFINER role helpers (public.is_gm / public.is_admin)
--              to avoid 42P17 recursion.
-- Safe & Idempotent: Yes (CREATE TABLE IF NOT EXISTS, DROP POLICY IF EXISTS)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.feedback_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL CONSTRAINT feedback_reports_profile_id_fkey REFERENCES public.profiles(id) ON DELETE CASCADE,
  campaign_id uuid REFERENCES public.campaigns(id) ON DELETE SET NULL,
  category text NOT NULL DEFAULT 'bug' CHECK (category IN ('bug', 'suggestion', 'general')),
  severity text NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'planned', 'resolved', 'closed')),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 3 AND 160),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 5 AND 4000),
  page_path text,
  platform text,
  admin_response text,
  resolved_by uuid CONSTRAINT feedback_reports_resolved_by_fkey REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_feedback_reports_profile_created
  ON public.feedback_reports (profile_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_feedback_reports_status_created
  ON public.feedback_reports (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_feedback_reports_category
  ON public.feedback_reports (category);

ALTER TABLE IF EXISTS public.feedback_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users view own feedback or GM/Admin view all" ON public.feedback_reports;
DROP POLICY IF EXISTS "Users insert own feedback" ON public.feedback_reports;
DROP POLICY IF EXISTS "GMs and Admins update feedback" ON public.feedback_reports;
DROP POLICY IF EXISTS "Users delete own open feedback or GM/Admin delete any" ON public.feedback_reports;

CREATE POLICY "Users view own feedback or GM/Admin view all" ON public.feedback_reports
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND (
      profile_id = auth.uid()
      OR public.is_gm()
      OR public.is_admin()
    )
  );

CREATE POLICY "Users insert own feedback" ON public.feedback_reports
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL AND profile_id = auth.uid()
  );

CREATE POLICY "GMs and Admins update feedback" ON public.feedback_reports
  FOR UPDATE USING (
    auth.uid() IS NOT NULL AND (public.is_gm() OR public.is_admin())
  )
  WITH CHECK (
    auth.uid() IS NOT NULL AND (public.is_gm() OR public.is_admin())
  );

CREATE POLICY "Users delete own open feedback or GM/Admin delete any" ON public.feedback_reports
  FOR DELETE USING (
    auth.uid() IS NOT NULL AND (
      (profile_id = auth.uid() AND status = 'open')
      OR public.is_gm()
      OR public.is_admin()
    )
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.feedback_reports;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
