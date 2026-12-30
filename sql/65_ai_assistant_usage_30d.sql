-- Camply — KPI « requêtes assistant IA sur 30 jours » du panneau admin.
-- À coller dans : Supabase Dashboard > SQL Editor > New query
-- Nécessite sql/64_ai_assistant_usage.sql déjà appliqué.
--
-- Remplace admin_get_ai_assistant_usage() pour ajouter le champ
-- requests_30d : nombre de requêtes journalisées dans
-- public.ai_assistant_usage sur les 30 derniers jours, affiché
-- comme KPI dans le panneau d'administration (onglet Assistant IA
-- pour le détail top 5).

BEGIN;

CREATE OR REPLACE FUNCTION public.admin_get_ai_assistant_usage(p_limit INT DEFAULT 5)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total        BIGINT;
  v_requests_30d BIGINT;
  v_top          JSONB;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès réservé aux administrateurs';
  END IF;

  SELECT count(*),
         count(*) FILTER (WHERE created_at >= now() - interval '30 days')
    INTO v_total, v_requests_30d
  FROM public.ai_assistant_usage;

  SELECT COALESCE(
           jsonb_agg(row_to_json(t) ORDER BY requests DESC, last_used_at DESC),
           '[]'::jsonb
         )
    INTO v_top
  FROM (
    SELECT u.user_id,
           p.username,
           au.email::text   AS email,
           count(*)         AS requests,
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
    'requests_30d',   v_requests_30d,
    'top_users',      v_top
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_ai_assistant_usage(INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_ai_assistant_usage(INT) TO authenticated;

COMMIT;

-- END sql/65_ai_assistant_usage_30d.sql
