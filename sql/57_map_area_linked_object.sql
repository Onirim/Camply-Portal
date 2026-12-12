-- ══════════════════════════════════════════════════════════════
-- Camply — Lien d'une aire de carte vers un objet de l'univers
-- À exécuter après sql/56_map_areas.sql
-- ══════════════════════════════════════════════════════════════

BEGIN;

ALTER TABLE public.map_areas
  ADD COLUMN IF NOT EXISTS linked_type TEXT,
  ADD COLUMN IF NOT EXISTS linked_id UUID;

ALTER TABLE public.map_areas
  DROP CONSTRAINT IF EXISTS map_areas_linked_type_check;

ALTER TABLE public.map_areas
  ADD CONSTRAINT map_areas_linked_type_check
  CHECK (linked_type IN ('char', 'doc', 'map'));

COMMIT;
