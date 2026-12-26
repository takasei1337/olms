-- =====================================================================
-- Migration 008: OMR Subsystem, Approval Lifecycle & Worker Queue
-- Date: 2026-11-20
-- Target: PostgreSQL 17 / Supabase
-- Description:
--   1. Adds approval tracking columns to scan_images (approval_status, approved_by, approved_at).
--   2. Seeds the canonical form template OLMS_STANDARD_40 if not already present.
--   3. Updates olms_bind_omr_scan to permit ADMIN users in addition to exam creators.
--   4. Adds olms_claim_omr_scans for atomic lease-based worker queue processing.
-- =====================================================================

-- 1. Add approval columns to scan_images if not exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'scan_images' AND column_name = 'approval_status'
  ) THEN
    ALTER TABLE scan_images
      ADD COLUMN approval_status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
      ADD COLUMN approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
      ADD COLUMN approved_at TIMESTAMPTZ;

    ALTER TABLE scan_images
      ADD CONSTRAINT chk_scan_images_approval_status
      CHECK (approval_status IN ('PENDING', 'APPROVED', 'REJECTED'));
  END IF;
END $$;

-- Index for approval queries
CREATE INDEX IF NOT EXISTS idx_scan_images_approval_status
  ON scan_images(exam_id, approval_status, association_status);

-- 2. Seed canonical OLMS_STANDARD_40 form template
INSERT INTO form_templates (
  id,
  code,
  version,
  name,
  num_questions,
  is_active,
  layout_config,
  created_at,
  updated_at
) VALUES (
  '0199ac14-a9bc-7001-8000-000000000040',
  'OLMS_STANDARD_40',
  '1.0',
  'Phiếu trả lời trắc nghiệm chuẩn 40 câu (A-D)',
  40,
  TRUE,
  '{
    "markers": {
      "top_left": { "x": 0.045, "y": 0.035, "width": 0.032, "height": 0.024 },
      "top_right": { "x": 0.923, "y": 0.035, "width": 0.032, "height": 0.024 },
      "bottom_left": { "x": 0.045, "y": 0.941, "width": 0.032, "height": 0.024 },
      "bottom_right": { "x": 0.923, "y": 0.941, "width": 0.032, "height": 0.024 }
    },
    "roi": {
      "student_code": {
        "x": 0.50, "y": 0.15, "width": 0.22, "height": 0.22,
        "digits": 6, "rows": 10, "labels": ["0","1","2","3","4","5","6","7","8","9"]
      },
      "variant_code": {
        "x": 0.74, "y": 0.15, "width": 0.18, "height": 0.22,
        "digits": 3, "rows": 10, "labels": ["0","1","2","3","4","5","6","7","8","9"]
      },
      "questions_col1": {
        "start_q": 1, "end_q": 20, "x": 0.08, "y": 0.40, "width": 0.40, "height": 0.52,
        "rows": 20, "choices": ["A", "B", "C", "D"]
      },
      "questions_col2": {
        "start_q": 21, "end_q": 40, "x": 0.52, "y": 0.40, "width": 0.40, "height": 0.52,
        "rows": 20, "choices": ["A", "B", "C", "D"]
      }
    },
    "bubble_dimensions": {
      "shape": "circle",
      "radius_pt": 5.5,
      "fill_threshold": 0.35,
      "ambiguous_low": 0.20,
      "ambiguous_high": 0.35,
      "min_delta": 0.12
    }
  }'::JSONB,
  now(),
  now()
) ON CONFLICT (code) WHERE deleted_at IS NULL DO NOTHING;

-- 3. Update olms_bind_omr_scan to permit ADMIN users in addition to exam owner
CREATE OR REPLACE FUNCTION olms_bind_omr_scan(
  p_scan_id UUID,
  p_participant_id UUID,
  p_variant_id UUID,
  p_actor_id UUID,
  p_reason TEXT
) RETURNS UUID LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_scan scan_images%ROWTYPE;
  v_participant participants%ROWTYPE;
  v_variant exam_variants%ROWTYPE;
  v_submissions submissions%ROWTYPE;
  v_submission_id UUID;
  v_exam_mode TEXT;
  v_exam_owner UUID;
  v_is_admin BOOLEAN := FALSE;
BEGIN
  -- 1. Lock and fetch scan
  SELECT * INTO v_scan FROM scan_images WHERE id = p_scan_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'OMR_SCAN_NOT_FOUND';
  END IF;

  -- 2. Check if already linked
  IF v_scan.association_status = 'LINKED' THEN
    IF EXISTS (
      SELECT 1 FROM submissions s
      WHERE s.id = v_scan.submission_id
        AND s.participant_id = p_participant_id
        AND s.variant_id = p_variant_id
    ) THEN
      RETURN v_scan.submission_id;
    END IF;
    RAISE EXCEPTION 'SCAN_ALREADY_LINKED';
  END IF;

  -- 3. Reject invalid states
  IF v_scan.association_status = 'REJECTED' OR
     v_scan.processing_status IN ('REJECTED', 'NEEDS_RESCAN') THEN
    RAISE EXCEPTION 'SCAN_NEEDS_REVIEW_OR_RESCAN';
  END IF;

  -- 4. Audit reason check
  IF p_reason IS NULL OR length(btrim(p_reason)) < 8 THEN
    RAISE EXCEPTION 'BINDING_REASON_REQUIRED';
  END IF;

  -- 5. Exam mode & ownership check (permit creator OR admin)
  SELECT delivery_mode, created_by INTO v_exam_mode, v_exam_owner
  FROM exams WHERE id = v_scan.exam_id;

  IF v_exam_mode NOT IN ('PAPER', 'BOTH') THEN
    RAISE EXCEPTION 'EXAM_NOT_PAPER';
  END IF;

  SELECT (role = 'ADMIN') INTO v_is_admin FROM users WHERE id = p_actor_id;

  IF v_exam_owner IS DISTINCT FROM p_actor_id AND NOT coalesce(v_is_admin, FALSE) THEN
    RAISE EXCEPTION 'EXAM_OWNERSHIP_DENIED';
  END IF;

  -- 6. Lock and verify participant
  SELECT * INTO v_participant FROM participants
  WHERE id = p_participant_id AND exam_id = v_scan.exam_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PARTICIPANT_NOT_IN_EXAM';
  END IF;

  -- 7. Verify variant
  SELECT * INTO v_variant FROM exam_variants
  WHERE id = p_variant_id AND exam_id = v_scan.exam_id AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'VARIANT_NOT_IN_EXAM';
  END IF;

  -- If participant already has an assigned variant, it must match
  IF v_participant.variant_id IS NOT NULL AND v_participant.variant_id <> p_variant_id THEN
    RAISE EXCEPTION 'ASSIGNED_VARIANT_MISMATCH';
  END IF;

  -- If participant didn't have a variant yet, bind it now
  IF v_participant.variant_id IS NULL THEN
    UPDATE participants SET variant_id = p_variant_id WHERE id = p_participant_id;
  END IF;

  -- 8. Find or create PAPER submission
  SELECT * INTO v_submissions FROM submissions
  WHERE participant_id = p_participant_id FOR UPDATE;

  IF FOUND THEN
    IF v_submissions.source <> 'PAPER' OR v_submissions.exam_id <> v_scan.exam_id
       OR v_submissions.variant_id <> p_variant_id THEN
      RAISE EXCEPTION 'EXISTING_SUBMISSION_CONFLICT';
    END IF;
    v_submission_id := v_submissions.id;
  ELSE
    INSERT INTO submissions (
      participant_id,
      exam_id,
      variant_id,
      source,
      started_at,
      submitted_at,
      status
    ) VALUES (
      p_participant_id,
      v_scan.exam_id,
      p_variant_id,
      'PAPER',
      now(),
      now(),
      'SUBMITTED'
    ) RETURNING id INTO v_submission_id;
  END IF;

  -- 9. Check for duplicate page_no on same submission
  IF EXISTS (
    SELECT 1 FROM scan_images
    WHERE submission_id = v_submission_id
      AND page_no = v_scan.page_no
      AND id <> p_scan_id
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_PAPER_PAGE';
  END IF;

  -- 10. Update scan to LINKED
  UPDATE scan_images
  SET submission_id = v_submission_id,
      association_status = 'LINKED',
      binding_actor = p_actor_id,
      binding_at = now(),
      binding_note = p_reason
  WHERE id = p_scan_id
    AND association_status IN ('UNMATCHED', 'NEEDS_REVIEW');

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONCURRENT_SCAN_BINDING';
  END IF;

  RETURN v_submission_id;
END;
$$;

-- 4. Atomic worker claim function with lease
CREATE OR REPLACE FUNCTION olms_claim_omr_scans(
  p_batch_size INT DEFAULT 5,
  p_lease_seconds INT DEFAULT 60
) RETURNS SETOF scan_images LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN QUERY
  WITH candidates AS (
    SELECT id
    FROM scan_images
    WHERE (processing_status = 'QUEUED')
       OR (processing_status = 'PROCESSING' AND lease_until < now())
    ORDER BY uploaded_at ASC, id ASC
    LIMIT p_batch_size
    FOR UPDATE SKIP LOCKED
  )
  UPDATE scan_images s
  SET processing_status = 'PROCESSING',
      lease_until = now() + (p_lease_seconds || ' seconds')::INTERVAL,
      last_attempt_at = now(),
      retry_count = s.retry_count + 1
  FROM candidates c
  WHERE s.id = c.id
  RETURNING s.*;
END;
$$;
