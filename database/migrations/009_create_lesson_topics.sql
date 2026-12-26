-- =====================================================================
-- Migration 009: Canonical Lesson Topics Catalog
-- Date: 2026-12-07
-- Target: PostgreSQL 17 / Supabase
-- Description:
--   1. Creates public.lesson_topics so subjects/lessons manage a controlled
--      list of canonical topics instead of ad-hoc free-text topic tags.
--   2. Backfills existing active (lesson_id, topic_tag) pairs from questions
--      so legacy questions and exam matrices remain valid.
--   3. Grants least-privilege permissions consistent with 06_roles_and_permissions.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.lesson_topics (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id   UUID NOT NULL REFERENCES public.lessons(id) ON DELETE RESTRICT,
  code        VARCHAR(100) NOT NULL,
  name        VARCHAR(150) NOT NULL,
  description TEXT,
  order_no    INTEGER NOT NULL DEFAULT 0,
  created_by  UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ,
  deleted_by  UUID REFERENCES public.users(id) ON DELETE SET NULL,
  CONSTRAINT chk_lesson_topics_code_nonempty CHECK (length(btrim(code)) > 0),
  CONSTRAINT chk_lesson_topics_name_nonempty CHECK (length(btrim(name)) > 0),
  CONSTRAINT chk_lesson_topics_order_nonneg CHECK (order_no >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_lesson_topics_lesson_code_active
  ON public.lesson_topics (lesson_id, lower(code))
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_lesson_topics_lesson_order
  ON public.lesson_topics (lesson_id, order_no, created_at)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_lesson_topics_deleted_by
  ON public.lesson_topics (deleted_by);

-- Backfill existing active lesson + topic_tag values from questions
INSERT INTO public.lesson_topics (lesson_id, code, name, order_no, created_by)
SELECT DISTINCT ON (q.lesson_id, lower(btrim(q.topic_tag)))
  q.lesson_id,
  btrim(q.topic_tag) AS code,
  btrim(q.topic_tag) AS name,
  0 AS order_no,
  q.created_by
FROM public.questions q
JOIN public.lessons l
  ON l.id = q.lesson_id
 AND l.deleted_at IS NULL
WHERE q.deleted_at IS NULL
  AND q.lesson_id IS NOT NULL
  AND q.topic_tag IS NOT NULL
  AND btrim(q.topic_tag) <> ''
ORDER BY q.lesson_id, lower(btrim(q.topic_tag)), q.created_at ASC
ON CONFLICT (lesson_id, lower(code)) WHERE deleted_at IS NULL DO NOTHING;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'olms_api_role') THEN
    GRANT SELECT, INSERT, UPDATE ON public.lesson_topics TO olms_api_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'olms_worker_role') THEN
    GRANT SELECT ON public.lesson_topics TO olms_worker_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'olms_readonly_role') THEN
    GRANT SELECT ON public.lesson_topics TO olms_readonly_role;
  END IF;
END $$;
