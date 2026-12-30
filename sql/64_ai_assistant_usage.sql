-- Camply — suivi de l'utilisation de l'assistant IA (statistiques admin).
-- À coller dans : Supabase Dashboard > SQL Editor > New query
-- Nécessite sql/59_mistral_ai_admin_config.sql (can_use_ai_assistant)
-- et sql/30_admin_panel.sql (is_admin) déjà appliqués.
--
-- Chaque requête proxyée vers Mistral est journalisée dans
-- public.ai_assistant_usage par l'Edge Function camply-assistant-proxy,
-- qui appelle record_ai_assistant_usage() avec le JWT de l'utilisateur
-- (auth.uid() renseigne donc l'auteur de la requête).
--
-- La table n'a aucune policy RLS et aucun grant direct : elle n'est
-- accessible que via les fonctions SECURITY DEFINER ci-dessous.
-- Le panneau d'administration lit le top des utilisateurs via
-- admin_get_ai_assistant_usage().

BEGIN;

-- ── 1. Table de journalisation ──────────────────────────────────

CREATE TABLE IF NOT EXISTS public.ai_assistant_usage (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  universe_id UUID NOT NULL REFERENCES public.universes(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ai_assistant_usage_user_idx
  ON public.ai_assistant_usage (user_id, created_at DESC);

ALTER TABLE public.ai_assistant_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ai_assistant_usage FROM PUBLIC, anon, authenticated;


-- ── 2. Écriture d'une ligne de journal ──────────────────────────
-- Appelée par l'Edge Function avec le JWT de l'appelant : seuls les
-- propriétaires et MJ de l'univers peuvent journaliser, et la ligne
-- est attribuée à auth.uid().

CREATE OR REPLACE FUNCTION public.record_ai_assistant_usage(p_universe_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.can_use_ai_assistant(p_universe_id) THEN
    RAISE EXCEPTION 'Accès réservé aux MJ et propriétaires de cet univers';
  END IF;

  INSERT INTO public.ai_assistant_usage (user_id, universe_id)
  VALUES (auth.uid(), p_universe_id);
END;
$$;

REVOKE ALL ON FUNCTION public.record_ai_assistant_usage(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_ai_assistant_usage(UUID) TO authenticated;


-- ── 3. Statistique admin : top des utilisateurs ─────────────────
-- Renvoie le nombre total de requêtes et le top p_limit (5 par défaut)
-- des utilisateurs par nombre de requêtes, avec leur dernière
-- utilisation.

CREATE OR REPLACE FUNCTION public.admin_get_ai_assistant_usage(p_limit INT DEFAULT 5)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total BIGINT;
  v_top   JSONB;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès réservé aux administrateurs';
  END IF;

  SELECT count(*) INTO v_total FROM public.ai_assistant_usage;

  SELECT COALESCE(
           jsonb_agg(row_to_json(t) ORDER BY requests DESC, last_used_at DESC),
           '[]'::jsonb
         )
    INTO v_top
  FROM (
    SELECT u.user_id,
           p.username,
           au.email::text AS email,
           count(*)       AS requests,
           max(u.created_at) AS last_used_at
    FROM public.ai_assistant_usage u
    LEFT JOIN public.profiles p ON p.id = u.user_id
    LEFT JOIN auth.users au ON au.id = u.user_id
    GROUP BY u.user_id, p.username, au.email
    ORDER BY count(*) DESC, max(u.created_at) DESC
    LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 5), 50))
  ) t;

  RETURN jsonb_build_object(
    'total_requests', v_total,
    'top_users', v_top
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_ai_assistant_usage(INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_ai_assistant_usage(INT) TO authenticated;

COMMIT;

-- END sql/64_ai_assistant_usage.sql
