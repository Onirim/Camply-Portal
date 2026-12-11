-- ══════════════════════════════════════════════════════════════
-- CAMPLY — Couches de marqueurs indépendantes par carte
-- À exécuter après sql/53_admin_pause_stale_universes.sql
-- ══════════════════════════════════════════════════════════════
-- Une couche devient un ensemble de marqueurs autonome. Les couches
-- publiques restent sélectionnées par campagne via campaign_visible_maps.
-- Les lignes existantes deviennent les couches par défaut.
-- ══════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. Métadonnées de couche et règle de couche par défaut ─────
ALTER TABLE public.map_layers
  ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_default BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS sort_order INT NOT NULL DEFAULT 0;

-- Conserve une couche par défaut existante par propriétaire et carte.
-- Cette forme permet de relancer le script sans transformer les couches
-- secondaires créées depuis son premier passage.
UPDATE public.map_layers AS layer
SET is_default = TRUE
WHERE NOT EXISTS (
  SELECT 1
  FROM public.map_layers AS existing_default
  WHERE existing_default.universe_id = layer.universe_id
    AND existing_default.user_id = layer.user_id
    AND existing_default.map_key = layer.map_key
    AND existing_default.is_default = TRUE
);

ALTER TABLE public.map_layers
  DROP CONSTRAINT IF EXISTS map_layers_user_id_key,
  DROP CONSTRAINT IF EXISTS map_layers_user_id_map_key_key,
  DROP CONSTRAINT IF EXISTS map_layers_universe_user_map_key;

-- Les marqueurs privés qui n'avaient pas encore de ligne map_layers reçoivent
-- eux aussi leur couche par défaut avant le rattachement par identifiant.
INSERT INTO public.map_layers (universe_id, user_id, map_key, name, is_default, is_public, sort_order)
SELECT DISTINCT marker.universe_id, marker.user_id, marker.map_key, '', TRUE, FALSE, 0
FROM public.map_markers AS marker
WHERE NOT EXISTS (
  SELECT 1
  FROM public.map_layers AS layer
  WHERE layer.universe_id = marker.universe_id
    AND layer.user_id = marker.user_id
    AND layer.map_key = marker.map_key
);

CREATE UNIQUE INDEX IF NOT EXISTS map_layers_one_default_per_owner_map_idx
  ON public.map_layers (universe_id, user_id, map_key)
  WHERE is_default = TRUE;

CREATE INDEX IF NOT EXISTS map_layers_owner_map_sort_idx
  ON public.map_layers (universe_id, user_id, map_key, sort_order);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'map_layers_name_check'
      AND conrelid = 'public.map_layers'::regclass
  ) THEN
    ALTER TABLE public.map_layers
      ADD CONSTRAINT map_layers_name_check CHECK (length(name) <= 80);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'map_layers_named_when_secondary_check'
      AND conrelid = 'public.map_layers'::regclass
  ) THEN
    ALTER TABLE public.map_layers
      ADD CONSTRAINT map_layers_named_when_secondary_check
      CHECK (is_default = TRUE OR length(trim(name)) > 0);
  END IF;
END $$;

-- ── 2. Rattachement des marqueurs à leur couche ────────────────
ALTER TABLE public.map_markers
  ADD COLUMN IF NOT EXISTS map_layer_id UUID;

UPDATE public.map_markers AS marker
SET map_layer_id = layer.id
FROM public.map_layers AS layer
WHERE marker.map_layer_id IS NULL
  AND layer.universe_id = marker.universe_id
  AND layer.user_id = marker.user_id
  AND layer.map_key = marker.map_key;

ALTER TABLE public.map_markers
  ALTER COLUMN map_layer_id SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'map_layers_id_owner_map_key_key'
      AND conrelid = 'public.map_layers'::regclass
  ) THEN
    ALTER TABLE public.map_layers
      ADD CONSTRAINT map_layers_id_owner_map_key_key
      UNIQUE (id, user_id, universe_id, map_key);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'map_markers_layer_owner_map_fkey'
      AND conrelid = 'public.map_markers'::regclass
  ) THEN
    ALTER TABLE public.map_markers
      ADD CONSTRAINT map_markers_layer_owner_map_fkey
      FOREIGN KEY (map_layer_id, user_id, universe_id, map_key)
      REFERENCES public.map_layers (id, user_id, universe_id, map_key)
      ON UPDATE CASCADE ON DELETE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS map_markers_layer_idx
  ON public.map_markers (map_layer_id);

-- ── 3. RLS des marqueurs à partir de la couche référencée ──────
DROP POLICY IF EXISTS "map_markers_select_shared" ON public.map_markers;
CREATE POLICY "map_markers_select_shared" ON public.map_markers FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.map_layers AS layer
      WHERE layer.id = map_markers.map_layer_id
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

DROP POLICY IF EXISTS "map_markers_all_own" ON public.map_markers;
CREATE POLICY "map_markers_all_own" ON public.map_markers FOR ALL
  TO authenticated
  USING (
    auth.uid() = user_id
    OR (
      EXISTS (
        SELECT 1
        FROM public.map_layers AS layer
        WHERE layer.id = map_markers.map_layer_id
          AND layer.is_public = TRUE
      )
      AND public.can_gm_edit(universe_id, user_id, auth.uid())
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    OR (
      EXISTS (
        SELECT 1
        FROM public.map_layers AS layer
        WHERE layer.id = map_markers.map_layer_id
          AND layer.is_public = TRUE
      )
      AND public.can_gm_edit(universe_id, user_id, auth.uid())
    )
  );

-- ── 4. Transfert d'une couche précise ──────────────────────────
CREATE OR REPLACE FUNCTION public.transfer_item(
  p_item_type   TEXT,
  p_item_id     UUID,
  p_to_username TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id    UUID := auth.uid();
  v_target_id    UUID;
  v_item_user_id UUID;
  v_map_key      TEXT;
  v_universe_id  UUID;
  v_is_default   BOOLEAN;
BEGIN
  IF v_caller_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_authenticated');
  END IF;

  SELECT id INTO v_target_id
  FROM public.profiles
  WHERE lower(username) = lower(trim(p_to_username))
  LIMIT 1;

  IF v_target_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'user_not_found');
  END IF;
  IF v_target_id = v_caller_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'same_user');
  END IF;

  IF p_item_type = 'char' THEN
    SELECT user_id INTO v_item_user_id FROM public.characters WHERE id = p_item_id;
    IF v_item_user_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'item_not_found'); END IF;
    IF v_item_user_id <> v_caller_id THEN RETURN jsonb_build_object('ok', false, 'error', 'not_owner'); END IF;
    UPDATE public.characters SET user_id = v_target_id, updated_at = NOW() WHERE id = p_item_id;
  ELSIF p_item_type = 'chr' THEN
    SELECT user_id INTO v_item_user_id FROM public.chronicles WHERE id = p_item_id;
    IF v_item_user_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'item_not_found'); END IF;
    IF v_item_user_id <> v_caller_id THEN RETURN jsonb_build_object('ok', false, 'error', 'not_owner'); END IF;
    UPDATE public.chronicles SET user_id = v_target_id, updated_at = NOW() WHERE id = p_item_id;
  ELSIF p_item_type = 'doc' THEN
    SELECT user_id INTO v_item_user_id FROM public.documents WHERE id = p_item_id;
    IF v_item_user_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'item_not_found'); END IF;
    IF v_item_user_id <> v_caller_id THEN RETURN jsonb_build_object('ok', false, 'error', 'not_owner'); END IF;
    UPDATE public.documents SET user_id = v_target_id, updated_at = NOW() WHERE id = p_item_id;
  ELSIF p_item_type = 'map' THEN
    SELECT user_id, map_key, universe_id, is_default
      INTO v_item_user_id, v_map_key, v_universe_id, v_is_default
      FROM public.map_layers WHERE id = p_item_id;
    IF v_item_user_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'item_not_found'); END IF;
    IF v_item_user_id <> v_caller_id THEN RETURN jsonb_build_object('ok', false, 'error', 'not_owner'); END IF;

    IF v_is_default AND EXISTS (
      SELECT 1 FROM public.map_layers
      WHERE universe_id = v_universe_id AND user_id = v_target_id
        AND map_key = v_map_key AND is_default = TRUE
    ) THEN
      UPDATE public.map_layers
      SET is_default = FALSE,
          name = COALESCE(NULLIF(trim(name), ''), v_map_key),
          updated_at = NOW()
      WHERE id = p_item_id;
    END IF;

    -- La FK composée propage le propriétaire aux marqueurs de cette seule couche.
    UPDATE public.map_layers SET user_id = v_target_id, updated_at = NOW() WHERE id = p_item_id;
  ELSE
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_type');
  END IF;

  RETURN jsonb_build_object('ok', true, 'item_id', p_item_id, 'to_user_id', v_target_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.transfer_item(TEXT, UUID, TEXT) TO authenticated;

-- ── 5. Départ d'un membre : conserver séparément ses couches ───
CREATE OR REPLACE FUNCTION public.remove_universe_member(
  p_universe_id UUID,
  p_user_id     UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_id UUID;
  v_layer RECORD;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT owner_id INTO v_owner_id
  FROM public.universes
  WHERE id = p_universe_id;
  IF v_owner_id IS NULL THEN RAISE EXCEPTION 'Univers introuvable'; END IF;
  IF p_user_id = v_owner_id THEN RAISE EXCEPTION 'Le propriétaire ne peut pas quitter son propre univers'; END IF;
  IF auth.uid() <> p_user_id AND NOT public.has_universe_role(p_universe_id, ARRAY['owner','admin']) THEN
    RAISE EXCEPTION 'Non autorisé';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.universe_members
    WHERE universe_id = p_universe_id AND user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Cet utilisateur n''est pas membre de cet univers';
  END IF;

  UPDATE public.characters SET user_id = v_owner_id, updated_at = NOW()
    WHERE universe_id = p_universe_id AND user_id = p_user_id;
  UPDATE public.chronicles SET user_id = v_owner_id, updated_at = NOW()
    WHERE universe_id = p_universe_id AND user_id = p_user_id;
  UPDATE public.documents SET user_id = v_owner_id, updated_at = NOW()
    WHERE universe_id = p_universe_id AND user_id = p_user_id;

  FOR v_layer IN
    SELECT id, map_key, is_default
    FROM public.map_layers
    WHERE universe_id = p_universe_id AND user_id = p_user_id
    ORDER BY is_default DESC, sort_order, id
  LOOP
    IF v_layer.is_default AND EXISTS (
      SELECT 1 FROM public.map_layers
      WHERE universe_id = p_universe_id AND user_id = v_owner_id
        AND map_key = v_layer.map_key AND is_default = TRUE
    ) THEN
      UPDATE public.map_layers
      SET is_default = FALSE,
          name = COALESCE(NULLIF(trim(name), ''), v_layer.map_key),
          updated_at = NOW()
      WHERE id = v_layer.id;
    END IF;
    -- Les marqueurs suivent cette couche grâce à la FK composée ON UPDATE CASCADE.
    UPDATE public.map_layers SET user_id = v_owner_id, updated_at = NOW() WHERE id = v_layer.id;
  END LOOP;

  DELETE FROM public.tags WHERE universe_id = p_universe_id AND user_id = p_user_id;
  DELETE FROM public.doc_tags WHERE universe_id = p_universe_id AND user_id = p_user_id;
  DELETE FROM public.universe_members
  WHERE universe_id = p_universe_id AND user_id = p_user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.remove_universe_member(UUID, UUID) TO authenticated;

COMMIT;
