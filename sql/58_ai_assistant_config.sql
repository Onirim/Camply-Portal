-- Camply — paramètres d'API du chatbot conversationnel d'un univers.
-- Les URL et le modèle ne sont pas secrets. Les clés des MJ ne sont pas
-- stockées dans la base de données.

BEGIN;

ALTER TABLE public.universes
  ADD COLUMN IF NOT EXISTS ai_api_base_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS ai_model TEXT NOT NULL DEFAULT '';

COMMIT;
