-- Camply — effort de raisonnement (reasoning_effort) réglable depuis l'administration.
-- À coller dans : Supabase Dashboard > SQL Editor > New query
-- Nécessite sql/60_ai_system_prompt_admin.sql déjà appliqué.
--
-- Les modèles Mistral 5 (mistral-5-flash, mistral-5-nano) refusent tout paramètre
-- temperature différent de 1.0 : l'API renvoie une erreur 400 et c'est reasoning_effort
-- qui contrôle le raisonnement. L'Edge Function omet donc temperature pour ces modèles
-- et transmet reasoning_effort lorsqu'il est renseigné ('' = valeur par défaut serveur).
-- Ce réglage est sans effet sur les autres modèles.

BEGIN;

ALTER TABLE public.ai_service_config
  ADD COLUMN IF NOT EXISTS reasoning_effort TEXT NOT NULL DEFAULT '';

ALTER TABLE public.ai_service_config
  DROP CONSTRAINT IF EXISTS ai_service_config_reasoning_effort_check;

ALTER TABLE public.ai_service_config
  ADD CONSTRAINT ai_service_config_reasoning_effort_check
  CHECK (reasoning_effort IN ('', 'low', 'high', 'max'));

CREATE OR REPLACE FUNCTION public.admin_get_mistral_ai_config()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_model TEXT;
  v_configured BOOLEAN;
  v_updated_at TIMESTAMPTZ;
  v_system_prompt TEXT;
  v_reasoning_effort TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès réservé aux administrateurs';
  END IF;

  SELECT c.model, c.api_key_secret_id IS NOT NULL, c.updated_at, c.system_prompt, c.reasoning_effort
    INTO v_model, v_configured, v_updated_at, v_system_prompt, v_reasoning_effort
  FROM public.ai_service_config c
  WHERE c.id = 1;

  RETURN jsonb_build_object(
    'provider', 'mistral',
    'model', COALESCE(v_model, 'mistral-small-latest'),
    'configured', COALESCE(v_configured, FALSE),
    'system_prompt', COALESCE(v_system_prompt, ''),
    'reasoning_effort', COALESCE(v_reasoning_effort, ''),
    'updated_at', v_updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_mistral_ai_config() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_mistral_ai_config() TO authenticated;

-- La signature gagne un paramètre : l'ancienne version 3 arguments est supprimée.
DROP FUNCTION IF EXISTS public.admin_save_mistral_ai_config(TEXT, TEXT, BOOLEAN);

-- Un champ API vide conserve la clé existante; p_clear_api_key la supprime.
CREATE OR REPLACE FUNCTION public.admin_save_mistral_ai_config(
  p_model TEXT,
  p_api_key TEXT DEFAULT NULL,
  p_clear_api_key BOOLEAN DEFAULT FALSE,
  p_reasoning_effort TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old_secret_id UUID;
  v_new_secret_id UUID;
  v_key TEXT := NULLIF(BTRIM(p_api_key), '');
  v_effort TEXT := BTRIM(LOWER(COALESCE(p_reasoning_effort, '')));
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès réservé aux administrateurs';
  END IF;
  IF p_model IS NULL OR BTRIM(p_model) = '' OR LENGTH(BTRIM(p_model)) > 120 THEN
    RAISE EXCEPTION 'Identifiant de modèle Mistral invalide';
  END IF;
  IF v_key IS NOT NULL AND LENGTH(v_key) > 1024 THEN
    RAISE EXCEPTION 'Clé API invalide';
  END IF;
  IF v_effort NOT IN ('', 'low', 'high', 'max') THEN
    RAISE EXCEPTION 'Effort de raisonnement invalide (valeurs : low, high, max)';
  END IF;

  SELECT c.api_key_secret_id INTO v_old_secret_id
  FROM public.ai_service_config c WHERE c.id = 1;

  IF p_clear_api_key THEN
    IF v_old_secret_id IS NOT NULL THEN
      DELETE FROM vault.secrets WHERE id = v_old_secret_id;
    END IF;
    v_new_secret_id := NULL;
  ELSIF v_key IS NOT NULL THEN
    v_new_secret_id := vault.create_secret(v_key);
    IF v_old_secret_id IS NOT NULL THEN
      DELETE FROM vault.secrets WHERE id = v_old_secret_id;
    END IF;
  ELSE
    v_new_secret_id := v_old_secret_id;
  END IF;

  INSERT INTO public.ai_service_config (id, provider, model, api_key_secret_id, reasoning_effort, updated_at, updated_by)
  VALUES (1, 'mistral', BTRIM(p_model), v_new_secret_id, v_effort, NOW(), auth.uid())
  ON CONFLICT (id) DO UPDATE SET
    provider = 'mistral',
    model = EXCLUDED.model,
    api_key_secret_id = EXCLUDED.api_key_secret_id,
    reasoning_effort = EXCLUDED.reasoning_effort,
    updated_at = NOW(),
    updated_by = auth.uid();

  RETURN public.admin_get_mistral_ai_config();
END;
$$;

REVOKE ALL ON FUNCTION public.admin_save_mistral_ai_config(TEXT, TEXT, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_mistral_ai_config(TEXT, TEXT, BOOLEAN, TEXT) TO authenticated;

-- L'Edge Function est le seul client autorisé à récupérer la clé déchiffrée.
CREATE OR REPLACE FUNCTION public.get_mistral_ai_runtime_config()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_model TEXT;
  v_secret_id UUID;
  v_api_key TEXT;
  v_system_prompt TEXT;
  v_reasoning_effort TEXT;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Accès réservé au service IA';
  END IF;

  SELECT c.model, c.api_key_secret_id, c.system_prompt, c.reasoning_effort
    INTO v_model, v_secret_id, v_system_prompt, v_reasoning_effort
  FROM public.ai_service_config c
  WHERE c.id = 1;

  IF v_secret_id IS NOT NULL THEN
    SELECT d.decrypted_secret INTO v_api_key
    FROM vault.decrypted_secrets d
    WHERE d.id = v_secret_id;
  END IF;

  RETURN jsonb_build_object(
    'configured', v_api_key IS NOT NULL AND v_api_key <> '',
    'model', COALESCE(v_model, 'mistral-small-latest'),
    'api_key', v_api_key,
    'system_prompt', COALESCE(v_system_prompt, ''),
    'reasoning_effort', COALESCE(v_reasoning_effort, '')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_mistral_ai_runtime_config() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_mistral_ai_runtime_config() TO service_role;

COMMIT;

-- END sql/66_ai_reasoning_effort.sql
