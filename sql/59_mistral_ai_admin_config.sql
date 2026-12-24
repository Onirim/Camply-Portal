-- Camply — configuration globale du chatbot Mistral.
-- La clé est stockée chiffrée dans Supabase Vault; seuls les RPC admin
-- peuvent l'écrire et le rôle service_role peut la lire pour l'Edge Function.

BEGIN;

CREATE EXTENSION IF NOT EXISTS supabase_vault WITH SCHEMA vault;

CREATE TABLE IF NOT EXISTS public.ai_service_config (
  id                 SMALLINT PRIMARY KEY CHECK (id = 1),
  provider           TEXT NOT NULL DEFAULT 'mistral' CHECK (provider = 'mistral'),
  model              TEXT NOT NULL DEFAULT 'mistral-small-latest',
  api_key_secret_id  UUID,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by         UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

INSERT INTO public.ai_service_config (id, provider, model)
VALUES (1, 'mistral', 'mistral-small-latest')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.ai_service_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ai_service_config FROM PUBLIC, anon, authenticated;

-- L'appelant a au moins un univers où il est propriétaire ou MJ.
CREATE OR REPLACE FUNCTION public.can_use_ai_assistant(p_universe_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM public.universes u
      WHERE u.id = p_universe_id AND u.owner_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.universe_members um
      WHERE um.universe_id = p_universe_id
        AND um.user_id = auth.uid()
        AND um.role = 'gm'
    )
  );
$$;

REVOKE ALL ON FUNCTION public.can_use_ai_assistant(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_use_ai_assistant(UUID) TO authenticated;

-- L'état public de la configuration ne révèle jamais la clé ni son identifiant Vault.
CREATE OR REPLACE FUNCTION public.get_ai_assistant_status(p_universe_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_model TEXT;
  v_configured BOOLEAN;
BEGIN
  IF NOT public.can_use_ai_assistant(p_universe_id) THEN
    RAISE EXCEPTION 'Accès réservé aux MJ et propriétaires de cet univers';
  END IF;

  SELECT c.model, c.api_key_secret_id IS NOT NULL
    INTO v_model, v_configured
  FROM public.ai_service_config c
  WHERE c.id = 1;

  RETURN jsonb_build_object(
    'provider', 'mistral',
    'model', COALESCE(v_model, 'mistral-small-latest'),
    'configured', COALESCE(v_configured, FALSE)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_ai_assistant_status(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_ai_assistant_status(UUID) TO authenticated;

-- Lecture d'état réservée au panneau Camply admin.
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
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès réservé aux administrateurs';
  END IF;

  SELECT c.model, c.api_key_secret_id IS NOT NULL, c.updated_at
    INTO v_model, v_configured, v_updated_at
  FROM public.ai_service_config c
  WHERE c.id = 1;

  RETURN jsonb_build_object(
    'provider', 'mistral',
    'model', COALESCE(v_model, 'mistral-small-latest'),
    'configured', COALESCE(v_configured, FALSE),
    'updated_at', v_updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_mistral_ai_config() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_mistral_ai_config() TO authenticated;

-- Un champ API vide conserve la clé existante; p_clear_api_key la supprime.
CREATE OR REPLACE FUNCTION public.admin_save_mistral_ai_config(
  p_model TEXT,
  p_api_key TEXT DEFAULT NULL,
  p_clear_api_key BOOLEAN DEFAULT FALSE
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

  INSERT INTO public.ai_service_config (id, provider, model, api_key_secret_id, updated_at, updated_by)
  VALUES (1, 'mistral', BTRIM(p_model), v_new_secret_id, NOW(), auth.uid())
  ON CONFLICT (id) DO UPDATE SET
    provider = 'mistral',
    model = EXCLUDED.model,
    api_key_secret_id = EXCLUDED.api_key_secret_id,
    updated_at = NOW(),
    updated_by = auth.uid();

  RETURN public.admin_get_mistral_ai_config();
END;
$$;

REVOKE ALL ON FUNCTION public.admin_save_mistral_ai_config(TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_mistral_ai_config(TEXT, TEXT, BOOLEAN) TO authenticated;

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
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Accès réservé au service IA';
  END IF;

  SELECT c.model, c.api_key_secret_id INTO v_model, v_secret_id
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
    'api_key', v_api_key
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_mistral_ai_runtime_config() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_mistral_ai_runtime_config() TO service_role;

COMMIT;
