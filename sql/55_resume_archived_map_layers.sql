-- ══════════════════════════════════════════════════════════════
-- CAMPLY — Compatibilité des archives d'univers avec les couches
-- À exécuter après sql/54_map_layers_per_campaign.sql
--
-- Les univers mis en pause avant l'ajout des colonnes de couche et du
-- lien map_markers.map_layer_id conservent une ancienne structure JSON.
-- La restauration générique remplit alors les nouvelles colonnes avec
-- NULL au lieu d'appliquer leurs valeurs par défaut.
-- Cette migration complète les archives existantes sans les restaurer.
-- ══════════════════════════════════════════════════════════════

BEGIN;

DO $$
DECLARE
  v_archive       RECORD;
  v_payload       JSONB;
  v_layers        JSONB;
  v_markers       JSONB;
  v_normalized    JSONB;
  v_layer         JSONB;
  v_marker        JSONB;
  v_layer_id      UUID;
  v_map_key       TEXT;
BEGIN
  FOR v_archive IN
    SELECT universe_id, payload
    FROM public.universe_archives
    WHERE payload ? 'map_layers' OR payload ? 'map_markers'
  LOOP
    v_payload := v_archive.payload;
    v_layers := COALESCE(v_payload -> 'map_layers', '[]'::jsonb);

    -- Les anciennes couches étaient l'unique couche de leur propriétaire
    -- pour la carte : elles deviennent donc la couche par défaut.
    IF jsonb_typeof(v_layers) = 'array' THEN
      SELECT COALESCE(
        jsonb_agg(
          layer_data || jsonb_build_object(
            'universe_id', COALESCE(NULLIF(layer_data ->> 'universe_id', '')::UUID, v_archive.universe_id),
            'map_key', COALESCE(NULLIF(layer_data ->> 'map_key', ''), 'default'),
            'name', CASE
              WHEN COALESCE((layer_data ->> 'is_default')::BOOLEAN, TRUE)
                THEN COALESCE(layer_data ->> 'name', '')
              ELSE COALESCE(
                NULLIF(BTRIM(layer_data ->> 'name'), ''),
                LEFT(COALESCE(layer_data ->> 'map_key', 'default'), 80)
              )
            END,
            'is_default', COALESCE((layer_data ->> 'is_default')::BOOLEAN, TRUE),
            'sort_order', COALESCE((layer_data ->> 'sort_order')::INTEGER, 0)
          ) ORDER BY ordinal
        ),
        '[]'::jsonb
      ) INTO v_layers
      FROM jsonb_array_elements(v_layers) WITH ORDINALITY AS archived_layer(layer_data, ordinal);
    ELSE
      v_layers := '[]'::jsonb;
    END IF;

    v_markers := COALESCE(v_payload -> 'map_markers', '[]'::jsonb);
    IF jsonb_typeof(v_markers) = 'array' THEN
      v_normalized := '[]'::jsonb;

      FOR v_marker IN
        SELECT marker_data
        FROM jsonb_array_elements(v_markers) AS archived_marker(marker_data)
      LOOP
        v_map_key := COALESCE(NULLIF(v_marker ->> 'map_key', ''), 'default');
        v_layer_id := NULL;

        -- Conserve le lien déjà archivé s'il pointe vers une couche de
        -- cette même archive.
        IF NULLIF(v_marker ->> 'map_layer_id', '') IS NOT NULL THEN
          SELECT (layer_data ->> 'id')::UUID INTO v_layer_id
          FROM jsonb_array_elements(v_layers) AS archived_layer(layer_data)
          WHERE layer_data ->> 'id' = v_marker ->> 'map_layer_id'
          LIMIT 1;
        END IF;

        -- Les anciens marqueurs n'ont pas map_layer_id : on retrouve leur
        -- couche par propriétaire et carte.
        IF v_layer_id IS NULL THEN
          SELECT (layer_data ->> 'id')::UUID INTO v_layer_id
          FROM jsonb_array_elements(v_layers) AS archived_layer(layer_data)
          WHERE layer_data ->> 'user_id' = v_marker ->> 'user_id'
            AND layer_data ->> 'universe_id' = COALESCE(v_marker ->> 'universe_id', v_archive.universe_id::TEXT)
            AND COALESCE(NULLIF(layer_data ->> 'map_key', ''), 'default') = v_map_key
          ORDER BY COALESCE((layer_data ->> 'is_default')::BOOLEAN, TRUE) DESC,
                   COALESCE((layer_data ->> 'sort_order')::INTEGER, 0),
                   layer_data ->> 'id'
          LIMIT 1;
        END IF;

        -- Certains marqueurs privés historiques n'avaient pas encore de
        -- ligne map_layers. On leur crée une couche par défaut dans l'archive.
        IF v_layer_id IS NULL THEN
          v_layer_id := gen_random_uuid();
          v_layer := jsonb_build_object(
            'id', v_layer_id,
            'universe_id', COALESCE(NULLIF(v_marker ->> 'universe_id', '')::UUID, v_archive.universe_id),
            'user_id', v_marker -> 'user_id',
            'map_key', v_map_key,
            'name', '',
            'is_default', TRUE,
            'sort_order', 0,
            'is_public', FALSE,
            'created_at', COALESCE(v_marker -> 'created_at', to_jsonb(NOW())),
            'updated_at', COALESCE(v_marker -> 'updated_at', to_jsonb(NOW()))
          );
          v_layers := v_layers || jsonb_build_array(v_layer);
        END IF;

        v_marker := v_marker || jsonb_build_object(
          'universe_id', COALESCE(NULLIF(v_marker ->> 'universe_id', '')::UUID, v_archive.universe_id),
          'map_key', v_map_key,
          'map_layer_id', v_layer_id
        );
        v_normalized := v_normalized || jsonb_build_array(v_marker);
      END LOOP;

      v_markers := v_normalized;
    ELSE
      v_markers := '[]'::jsonb;
    END IF;

    v_payload := jsonb_set(v_payload, '{map_layers}', v_layers, TRUE);
    IF v_payload ? 'map_markers' THEN
      v_payload := jsonb_set(v_payload, '{map_markers}', v_markers, TRUE);
    END IF;

    UPDATE public.universe_archives
    SET payload = v_payload
    WHERE universe_id = v_archive.universe_id;
  END LOOP;
END;
$$;

COMMIT;
