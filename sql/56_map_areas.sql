-- ══════════════════════════════════════════════════════════════
-- Camply — Aires polygonales dessinées sur les cartes
-- À exécuter après sql/55_resume_archived_map_layers.sql
-- ══════════════════════════════════════════════════════════════

BEGIN;

CREATE TABLE IF NOT EXISTS public.map_areas (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  universe_id   UUID NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  map_key       TEXT NOT NULL DEFAULT 'default',
  map_layer_id  UUID NOT NULL,
  name          TEXT NOT NULL DEFAULT '',
  description   TEXT NOT NULL DEFAULT '',
  -- Sommets dans le repère normalisé de l'image : [[x, y], ...], x/y entre 0 et 1.
  points        JSONB NOT NULL,
  fill_color    TEXT NOT NULL DEFAULT '#4c8bf5',
  stroke_color  TEXT NOT NULL DEFAULT '#cfe2ff',
  stroke_style  TEXT NOT NULL DEFAULT 'solid',
  fill_opacity  NUMERIC(3,2) NOT NULL DEFAULT 0.25,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT map_areas_name_check CHECK (length(name) <= 80),
  CONSTRAINT map_areas_description_check CHECK (length(description) <= 1000),
  CONSTRAINT map_areas_points_check CHECK (
    CASE WHEN jsonb_typeof(points) = 'array'
      THEN jsonb_array_length(points) BETWEEN 3 AND 300
      ELSE FALSE
    END
  ),
  CONSTRAINT map_areas_fill_color_check CHECK (fill_color ~ '^#[0-9A-Fa-f]{6}$'),
  CONSTRAINT map_areas_stroke_color_check CHECK (stroke_color ~ '^#[0-9A-Fa-f]{6}$'),
  CONSTRAINT map_areas_stroke_style_check CHECK (stroke_style IN ('none', 'dotted', 'dashed', 'solid')),
  CONSTRAINT map_areas_fill_opacity_check CHECK (fill_opacity >= 0 AND fill_opacity <= 1),
  CONSTRAINT map_areas_layer_owner_map_fkey
    FOREIGN KEY (map_layer_id, user_id, universe_id, map_key)
    REFERENCES public.map_layers (id, user_id, universe_id, map_key)
    ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS map_areas_layer_idx ON public.map_areas (map_layer_id);
CREATE INDEX IF NOT EXISTS map_areas_owner_map_idx
  ON public.map_areas (universe_id, user_id, map_key);

DROP TRIGGER IF EXISTS on_map_areas_updated ON public.map_areas;
CREATE TRIGGER on_map_areas_updated
  BEFORE UPDATE ON public.map_areas
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.map_areas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "map_areas_select_shared" ON public.map_areas;
CREATE POLICY "map_areas_select_shared" ON public.map_areas FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.map_layers AS layer
      WHERE layer.id = map_areas.map_layer_id
        AND layer.is_public = TRUE
        AND public.shares_campaign_with(layer.universe_id, layer.user_id, auth.uid())
        AND (
          NOT public.campaign_content_restricted(layer.universe_id)
          OR EXISTS (
            SELECT 1
            FROM public.campaign_members AS member
            JOIN public.campaigns AS campaign ON campaign.id = member.campaign_id
            JOIN public.campaign_visible_maps AS visible_map ON visible_map.campaign_id = campaign.id
            WHERE campaign.universe_id = layer.universe_id
              AND member.user_id = auth.uid()
              AND visible_map.map_layer_id = layer.id
          )
        )
    )
  );

DROP POLICY IF EXISTS "map_areas_all_own" ON public.map_areas;
CREATE POLICY "map_areas_all_own" ON public.map_areas FOR ALL
  TO authenticated
  USING (
    auth.uid() = user_id
    OR (
      EXISTS (
        SELECT 1 FROM public.map_layers AS layer
        WHERE layer.id = map_areas.map_layer_id AND layer.is_public = TRUE
      )
      AND public.can_gm_edit(universe_id, user_id, auth.uid())
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    OR (
      EXISTS (
        SELECT 1 FROM public.map_layers AS layer
        WHERE layer.id = map_areas.map_layer_id AND layer.is_public = TRUE
      )
      AND public.can_gm_edit(universe_id, user_id, auth.uid())
    )
  );

COMMIT;
