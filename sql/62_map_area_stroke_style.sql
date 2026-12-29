-- ══════════════════════════════════════════════════════════════
-- Camply — Style de bordure des aires de carte
-- À exécuter après sql/61_shared_universe_tags.sql
-- ══════════════════════════════════════════════════════════════

BEGIN;

ALTER TABLE public.map_areas
  ADD COLUMN IF NOT EXISTS stroke_style TEXT NOT NULL DEFAULT 'solid';

ALTER TABLE public.map_areas
  DROP CONSTRAINT IF EXISTS map_areas_stroke_style_check;

ALTER TABLE public.map_areas
  ADD CONSTRAINT map_areas_stroke_style_check
  CHECK (stroke_style IN ('none', 'dotted', 'dashed', 'solid'));

COMMIT;
