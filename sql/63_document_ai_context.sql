-- Camply — contrôle du référencement des documents par l'assistant IA.

BEGIN;

ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS ai_context_enabled BOOLEAN NOT NULL DEFAULT TRUE;

CREATE OR REPLACE FUNCTION public.guard_document_ai_context()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT public.has_universe_role(NEW.universe_id, ARRAY['owner', 'gm'], auth.uid()) THEN
      NEW.ai_context_enabled := TRUE;
    END IF;
    RETURN NEW;
  END IF;

  IF NOT public.has_universe_role(OLD.universe_id, ARRAY['owner', 'gm'], auth.uid()) THEN
    NEW.ai_context_enabled := OLD.ai_context_enabled;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_document_ai_context() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_document_ai_context ON public.documents;
CREATE TRIGGER guard_document_ai_context
  BEFORE INSERT OR UPDATE OF ai_context_enabled ON public.documents
  FOR EACH ROW EXECUTE FUNCTION public.guard_document_ai_context();

COMMIT;
