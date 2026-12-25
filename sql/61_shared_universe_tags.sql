-- CAMPLY — Tags partagés par univers
-- BEGIN sql/61_shared_universe_tags.sql
--
-- Les anciens tags de personnages deviennent des tags manuels partagés.
-- Les tags de documents restent dans leur domaine et deviennent eux aussi
-- partagés par tous les membres de l'univers.
-- Les tags automatiques de personnage sont créés au prochain INSERT/UPDATE
-- du personnage; aucune fiche n'est rétroactivement synchronisée ici.

BEGIN;

-- Retire d'abord les anciennes clés contenant user_id, afin que la
-- consolidation puisse fusionner deux anciennes associations identiques.
ALTER TABLE public.character_tags DROP CONSTRAINT IF EXISTS character_tags_pkey;
ALTER TABLE public.document_tags DROP CONSTRAINT IF EXISTS document_tags_pkey;
ALTER TABLE public.tags DROP CONSTRAINT IF EXISTS tags_user_id_name_key;
ALTER TABLE public.tags DROP CONSTRAINT IF EXISTS tags_universe_user_name_key;

-- Les anciens tags de type de personnage peuvent être français ou anglais.
-- Les deux langues pointent désormais vers une même valeur stable.
UPDATE public.tags
SET name = CASE lower(btrim(name))
  WHEN 'pj' THEN 'pc'
  WHEN 'pc' THEN 'pc'
  WHEN 'pnj' THEN 'npc'
  WHEN 'npc' THEN 'npc'
  ELSE name
END
WHERE lower(btrim(name)) IN ('pj', 'pc', 'pnj', 'npc');

-- Canonise les anciennes définitions de tags de personnage par univers et
-- nom, sans dépendre de tables temporaires dans l'éditeur SQL.
UPDATE public.character_tags ct
SET tag_id = canonical.id
FROM public.tags old
CROSS JOIN LATERAL (
  SELECT t.id
  FROM public.tags t
  WHERE t.universe_id = old.universe_id
    AND lower(btrim(t.name)) = lower(btrim(old.name))
  ORDER BY t.created_at NULLS FIRST, t.id
  LIMIT 1
) canonical
WHERE ct.tag_id = old.id
  AND ct.tag_id <> canonical.id;

DELETE FROM public.character_tags a
USING public.character_tags b
WHERE a.ctid < b.ctid
  AND a.universe_id = b.universe_id
  AND a.character_id = b.character_id
  AND a.tag_id = b.tag_id;

DELETE FROM public.tags t
WHERE t.id <> (
  SELECT canonical.id
  FROM public.tags canonical
  WHERE canonical.universe_id = t.universe_id
    AND lower(btrim(canonical.name)) = lower(btrim(t.name))
  ORDER BY canonical.created_at NULLS FIRST, canonical.id
  LIMIT 1
);

-- Même consolidation pour les tags de documents.
UPDATE public.document_tags dt
SET tag_id = canonical.id
FROM public.doc_tags old
CROSS JOIN LATERAL (
  SELECT t.id
  FROM public.doc_tags t
  WHERE t.universe_id = old.universe_id
    AND lower(btrim(t.name)) = lower(btrim(old.name))
  ORDER BY t.created_at NULLS FIRST, t.id
  LIMIT 1
) canonical
WHERE dt.tag_id = old.id
  AND dt.tag_id <> canonical.id;

DELETE FROM public.document_tags a
USING public.document_tags b
WHERE a.ctid < b.ctid
  AND a.universe_id = b.universe_id
  AND a.document_id = b.document_id
  AND a.tag_id = b.tag_id;

DELETE FROM public.doc_tags t
WHERE t.id <> (
  SELECT canonical.id
  FROM public.doc_tags canonical
  WHERE canonical.universe_id = t.universe_id
    AND lower(btrim(canonical.name)) = lower(btrim(t.name))
  ORDER BY canonical.created_at NULLS FIRST, canonical.id
  LIMIT 1
);

-- Les user_id historiques restent nullable pour compatibilité avec les
-- fonctions de transfert/départ existantes, mais ne portent plus de sens.
ALTER TABLE public.tags ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE public.doc_tags ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE public.character_tags ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE public.document_tags ALTER COLUMN user_id DROP NOT NULL;

UPDATE public.tags SET user_id = NULL;
UPDATE public.doc_tags SET user_id = NULL;
UPDATE public.character_tags SET user_id = NULL;
UPDATE public.document_tags SET user_id = NULL;

ALTER TABLE public.tags
  ADD COLUMN IF NOT EXISTS normalized_name TEXT
    GENERATED ALWAYS AS (lower(btrim(name))) STORED;
ALTER TABLE public.doc_tags
  ADD COLUMN IF NOT EXISTS normalized_name TEXT
    GENERATED ALWAYS AS (lower(btrim(name))) STORED;

ALTER TABLE public.tags DROP CONSTRAINT IF EXISTS tags_user_id_name_key;
ALTER TABLE public.tags DROP CONSTRAINT IF EXISTS tags_universe_user_name_key;
ALTER TABLE public.doc_tags DROP CONSTRAINT IF EXISTS doc_tags_user_id_name_key;
ALTER TABLE public.doc_tags DROP CONSTRAINT IF EXISTS doc_tags_universe_user_name_key;
ALTER TABLE public.tags DROP CONSTRAINT IF EXISTS tags_universe_name_key;
ALTER TABLE public.doc_tags DROP CONSTRAINT IF EXISTS doc_tags_universe_name_key;
DROP INDEX IF EXISTS public.tags_universe_name_key;
DROP INDEX IF EXISTS public.doc_tags_universe_name_key;

CREATE UNIQUE INDEX IF NOT EXISTS tags_universe_normalized_name_uidx
  ON public.tags(universe_id, normalized_name);
CREATE UNIQUE INDEX IF NOT EXISTS doc_tags_universe_normalized_name_uidx
  ON public.doc_tags(universe_id, normalized_name);

-- Les relations de tags manuels deviennent communes à l'univers. La colonne
-- source distingue les tags automatiques des associations manuelles.
ALTER TABLE public.character_tags
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE public.character_tags
  DROP CONSTRAINT IF EXISTS character_tags_source_check;
ALTER TABLE public.character_tags
  ADD CONSTRAINT character_tags_source_check CHECK (source IN ('manual', 'auto'));

ALTER TABLE public.character_tags
  ADD CONSTRAINT character_tags_pkey
  PRIMARY KEY (universe_id, character_id, tag_id, source);

ALTER TABLE public.document_tags
  ADD CONSTRAINT document_tags_pkey PRIMARY KEY (universe_id, document_id, tag_id);

DROP INDEX IF EXISTS public.tags_user_id_idx;
DROP INDEX IF EXISTS public.tags_universe_user_idx;
DROP INDEX IF EXISTS public.doc_tags_universe_user_idx;
DROP INDEX IF EXISTS public.character_tags_universe_user_idx;
DROP INDEX IF EXISTS public.document_tags_universe_user_idx;

CREATE INDEX IF NOT EXISTS tags_universe_name_idx ON public.tags(universe_id, normalized_name);
CREATE INDEX IF NOT EXISTS doc_tags_universe_name_idx ON public.doc_tags(universe_id, normalized_name);
CREATE INDEX IF NOT EXISTS character_tags_character_idx ON public.character_tags(character_id);
CREATE INDEX IF NOT EXISTS character_tags_tag_idx ON public.character_tags(tag_id);
CREATE INDEX IF NOT EXISTS document_tags_document_idx ON public.document_tags(document_id);

-- Les membres lisent les définitions de tags de l'univers. Seuls le
-- propriétaire de l'univers et les MJ peuvent créer des tags manuels.
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tags_select_own" ON public.tags;
DROP POLICY IF EXISTS "tags_insert_own" ON public.tags;
DROP POLICY IF EXISTS "tags_update_own" ON public.tags;
DROP POLICY IF EXISTS "tags_delete_own" ON public.tags;
DROP POLICY IF EXISTS "tags_select_universe_members" ON public.tags;
DROP POLICY IF EXISTS "tags_insert_gm" ON public.tags;

CREATE POLICY "tags_select_universe_members" ON public.tags
  FOR SELECT TO authenticated
  USING (public.is_universe_member(universe_id));
CREATE POLICY "tags_insert_gm" ON public.tags
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id IS NULL
    AND public.has_universe_role(universe_id, ARRAY['owner', 'gm'])
  );

ALTER TABLE public.doc_tags ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own doc tags" ON public.doc_tags;
DROP POLICY IF EXISTS "doc_tags_select_universe_members" ON public.doc_tags;
DROP POLICY IF EXISTS "doc_tags_insert_gm" ON public.doc_tags;
CREATE POLICY "doc_tags_select_universe_members" ON public.doc_tags
  FOR SELECT TO authenticated
  USING (public.is_universe_member(universe_id));
CREATE POLICY "doc_tags_insert_gm" ON public.doc_tags
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id IS NULL
    AND public.has_universe_role(universe_id, ARRAY['owner', 'gm'])
  );

ALTER TABLE public.character_tags ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "character_tags_select" ON public.character_tags;
DROP POLICY IF EXISTS "character_tags_insert" ON public.character_tags;
DROP POLICY IF EXISTS "character_tags_delete" ON public.character_tags;
DROP POLICY IF EXISTS "character_tags_manage_own" ON public.character_tags;
DROP POLICY IF EXISTS "Users manage their own followed tags" ON public.character_tags;
DROP POLICY IF EXISTS "character_tags_select_visible" ON public.character_tags;
DROP POLICY IF EXISTS "character_tags_manage_manual_gm" ON public.character_tags;

CREATE POLICY "character_tags_select_visible" ON public.character_tags
  FOR SELECT TO authenticated
  USING (
    public.is_universe_member(universe_id)
    AND EXISTS (
      SELECT 1 FROM public.characters c
      WHERE c.id = character_tags.character_id
        AND c.universe_id = character_tags.universe_id
    )
  );
CREATE POLICY "character_tags_manage_manual_gm" ON public.character_tags
  FOR ALL TO authenticated
  USING (
    source = 'manual'
    AND public.has_universe_role(universe_id, ARRAY['owner', 'gm'])
    AND EXISTS (
      SELECT 1 FROM public.characters c
      WHERE c.id = character_tags.character_id
        AND c.universe_id = character_tags.universe_id
    )
  )
  WITH CHECK (
    source = 'manual'
    AND user_id IS NULL
    AND public.has_universe_role(universe_id, ARRAY['owner', 'gm'])
    AND EXISTS (
      SELECT 1 FROM public.characters c
      WHERE c.id = character_tags.character_id
        AND c.universe_id = character_tags.universe_id
    )
    AND EXISTS (
      SELECT 1 FROM public.tags t
      WHERE t.id = character_tags.tag_id
        AND t.universe_id = character_tags.universe_id
    )
  );

ALTER TABLE public.document_tags ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own document tags" ON public.document_tags;
DROP POLICY IF EXISTS "Users manage own followed doc tags" ON public.document_tags;
DROP POLICY IF EXISTS "document_tags_manage_own" ON public.document_tags;
DROP POLICY IF EXISTS "document_tags_select_visible" ON public.document_tags;
DROP POLICY IF EXISTS "document_tags_manage_gm" ON public.document_tags;

CREATE POLICY "document_tags_select_visible" ON public.document_tags
  FOR SELECT TO authenticated
  USING (
    public.is_universe_member(universe_id)
    AND EXISTS (
      SELECT 1 FROM public.documents d
      WHERE d.id = document_tags.document_id
        AND d.universe_id = document_tags.universe_id
    )
  );
CREATE POLICY "document_tags_manage_gm" ON public.document_tags
  FOR ALL TO authenticated
  USING (
    public.has_universe_role(universe_id, ARRAY['owner', 'gm'])
    AND EXISTS (
      SELECT 1 FROM public.documents d
      WHERE d.id = document_tags.document_id
        AND d.universe_id = document_tags.universe_id
    )
  )
  WITH CHECK (
    user_id IS NULL
    AND public.has_universe_role(universe_id, ARRAY['owner', 'gm'])
    AND EXISTS (
      SELECT 1 FROM public.documents d
      WHERE d.id = document_tags.document_id
        AND d.universe_id = document_tags.universe_id
    )
    AND EXISTS (
      SELECT 1 FROM public.doc_tags t
      WHERE t.id = document_tags.tag_id
        AND t.universe_id = document_tags.universe_id
    )
  );

-- Synchronise les trois valeurs automatiques à chaque sauvegarde réelle de
-- la fiche. Le déclencheur ne fait aucune migration rétroactive.
CREATE OR REPLACE FUNCTION public.sync_character_auto_tags()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old_auto_ids UUID[] := ARRAY[]::UUID[];
  v_tag_id UUID;
  v_tag_name TEXT;
  v_race TEXT;
  v_class TEXT;
BEGIN
  SELECT COALESCE(array_agg(ct.tag_id), ARRAY[]::UUID[])
    INTO v_old_auto_ids
  FROM public.character_tags ct
  WHERE ct.character_id = NEW.id
    AND ct.source = 'auto';

  DELETE FROM public.character_tags ct
  WHERE ct.character_id = NEW.id
    AND ct.source = 'auto';

  v_tag_name := CASE
    WHEN NEW.data->>'character_type' = 'npc' THEN 'npc'
    ELSE 'pc'
  END;

  INSERT INTO public.tags AS existing (user_id, universe_id, name, color)
  VALUES (NULL, NEW.universe_id, v_tag_name, '#9b7de8')
  ON CONFLICT (universe_id, normalized_name)
  DO UPDATE SET name = existing.name
  RETURNING id INTO v_tag_id;

  INSERT INTO public.character_tags (user_id, universe_id, character_id, tag_id, source)
  VALUES (NULL, NEW.universe_id, NEW.id, v_tag_id, 'auto')
  ON CONFLICT (universe_id, character_id, tag_id, source) DO NOTHING;

  v_race := NULLIF(BTRIM(NEW.data->>'race'), '');
  IF v_race IS NOT NULL THEN
    INSERT INTO public.tags AS existing (user_id, universe_id, name, color)
    VALUES (NULL, NEW.universe_id, v_race, '#5cbf7a')
    ON CONFLICT (universe_id, normalized_name)
    DO UPDATE SET name = existing.name
    RETURNING id INTO v_tag_id;
    INSERT INTO public.character_tags (user_id, universe_id, character_id, tag_id, source)
    VALUES (NULL, NEW.universe_id, NEW.id, v_tag_id, 'auto')
    ON CONFLICT (universe_id, character_id, tag_id, source) DO NOTHING;
  END IF;

  v_class := NULLIF(BTRIM(NEW.data->>'class'), '');
  IF v_class IS NOT NULL THEN
    INSERT INTO public.tags AS existing (user_id, universe_id, name, color)
    VALUES (NULL, NEW.universe_id, v_class, '#e07a3a')
    ON CONFLICT (universe_id, normalized_name)
    DO UPDATE SET name = existing.name
    RETURNING id INTO v_tag_id;
    INSERT INTO public.character_tags (user_id, universe_id, character_id, tag_id, source)
    VALUES (NULL, NEW.universe_id, NEW.id, v_tag_id, 'auto')
    ON CONFLICT (universe_id, character_id, tag_id, source) DO NOTHING;
  END IF;

  DELETE FROM public.tags t
  WHERE t.id = ANY(v_old_auto_ids)
    AND NOT EXISTS (
      SELECT 1 FROM public.character_tags ct WHERE ct.tag_id = t.id
    );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_character_auto_tags ON public.characters;
CREATE TRIGGER sync_character_auto_tags
  AFTER INSERT OR UPDATE OF data, universe_id ON public.characters
  FOR EACH ROW EXECUTE FUNCTION public.sync_character_auto_tags();

REVOKE ALL ON FUNCTION public.sync_character_auto_tags() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cleanup_deleted_character_auto_tags()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auto_ids UUID[] := ARRAY[]::UUID[];
BEGIN
  SELECT COALESCE(array_agg(ct.tag_id), ARRAY[]::UUID[])
    INTO v_auto_ids
  FROM public.character_tags ct
  WHERE ct.character_id = OLD.id
    AND ct.source = 'auto';

  DELETE FROM public.character_tags ct
  WHERE ct.character_id = OLD.id
    AND ct.source = 'auto';

  DELETE FROM public.tags t
  WHERE t.id = ANY(v_auto_ids)
    AND NOT EXISTS (
      SELECT 1 FROM public.character_tags ct WHERE ct.tag_id = t.id
    );

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS cleanup_deleted_character_auto_tags ON public.characters;
CREATE TRIGGER cleanup_deleted_character_auto_tags
  BEFORE DELETE ON public.characters
  FOR EACH ROW EXECUTE FUNCTION public.cleanup_deleted_character_auto_tags();

REVOKE ALL ON FUNCTION public.cleanup_deleted_character_auto_tags() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cleanup_orphan_character_tag_definition()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.tags t
  WHERE t.id = OLD.tag_id
    AND NOT EXISTS (
      SELECT 1 FROM public.character_tags ct WHERE ct.tag_id = OLD.tag_id
    );
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS cleanup_orphan_character_tag_definition ON public.character_tags;
CREATE TRIGGER cleanup_orphan_character_tag_definition
  AFTER DELETE ON public.character_tags
  FOR EACH ROW EXECUTE FUNCTION public.cleanup_orphan_character_tag_definition();
REVOKE ALL ON FUNCTION public.cleanup_orphan_character_tag_definition() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cleanup_orphan_document_tag_definition()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.doc_tags t
  WHERE t.id = OLD.tag_id
    AND NOT EXISTS (
      SELECT 1 FROM public.document_tags dt WHERE dt.tag_id = OLD.tag_id
    );
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS cleanup_orphan_document_tag_definition ON public.document_tags;
CREATE TRIGGER cleanup_orphan_document_tag_definition
  AFTER DELETE ON public.document_tags
  FOR EACH ROW EXECUTE FUNCTION public.cleanup_orphan_document_tag_definition();
REVOKE ALL ON FUNCTION public.cleanup_orphan_document_tag_definition() FROM PUBLIC, anon, authenticated;

COMMIT;

-- END sql/61_shared_universe_tags.sql
