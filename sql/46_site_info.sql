-- ══════════════════════════════════════════════════════════════
-- Camply — Page d'information (modale « À propos »)
-- À coller dans : Supabase Dashboard > SQL Editor > New query
--
-- Ajoute une table public.site_info contenant les sections fixes de
-- la modale d'information ouverte depuis l'écran de choix d'univers
-- (cf. siteinfo.js) : « Pourquoi Camply ? », « Tarifs » et
-- « Comment ça marche ». Le contenu est rédigé en markdown depuis le
-- panneau d'administration, en français avec version anglaise
-- optionnelle (repli sur le français côté client, comme les news).
--
-- site_info n'a aucune policy RLS : elle n'est lisible/modifiable que
-- via les fonctions SECURITY DEFINER ci-dessous, jamais directement
-- par les clients (même pattern que news, cf. 45_whatsnew.sql).
-- ══════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. Table des sections ────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.site_info (
  slug                 TEXT PRIMARY KEY,
  title                TEXT NOT NULL,
  content_markdown     TEXT NOT NULL DEFAULT '',
  title_en             TEXT,
  content_markdown_en  TEXT,
  sort_order           INT NOT NULL DEFAULT 0,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by           UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

ALTER TABLE public.site_info ENABLE ROW LEVEL SECURITY;

-- Sections fixes : créées une fois, jamais ajoutées/supprimées depuis
-- le client (seul le contenu est éditable via admin_update_site_info).
INSERT INTO public.site_info (slug, title, title_en, content_markdown, content_markdown_en, sort_order) VALUES
  ('why',     'Pourquoi Camply ?',   'Why Camply?',    '*(Contenu à rédiger depuis le panneau d''administration.)*', NULL, 1),
  ('pricing', 'Tarifs',              'Pricing',        '*(Contenu à rédiger depuis le panneau d''administration.)*', NULL, 2),
  ('how',     'Comment ça marche',   'How it works',   $fr$Camply Portal s'organise autour d'**univers** : chaque univers est un monde de jeu autonome, avec ses personnages, ses chroniques, ses documents et ses cartes. Vous pouvez créer le vôtre en tant que MJ, ou rejoindre celui d'un autre.

## 1. Se connecter
La connexion se fait via **Discord**, en un clic — pas de mot de passe à retenir. Après votre première connexion via Discord, vous pouvez également vous connecter par mail avec l'adresse liée à votre compte Discord.

## 2. Créer ou rejoindre un univers
- **MJ** : créez un univers, donnez-lui un nom, une description et une image de bandeau. Vous en êtes le **propriétaire** ;
- **Joueur** : ouvrez le **lien d'invitation** partagé par votre MJ, consultez l'aperçu de l'univers, puis rejoignez-le.

Le lien d'invitation se génère depuis la configuration de l'univers et reste valable 7 jours.

## 3. Les rôles
- **Propriétaire** — contrôle total sur l'univers ;
- **MJ** — peut éditer le contenu partagé de la table ;
- **Joueur** — gère ses propres personnages et notes.

## 4. Remplir son univers
Quatre types de contenu, chacun dans son onglet :
- **Personnages** — fiches avec illustration et, en option, un système de statistiques personnalisé ;
- **Chroniques** — le journal de vos aventures, session après session, en Markdown ;
- **Documents** — notes, règles maison, lore… partageables en Markdown ;
- **Cartes** — plans du monde avec marqueurs colorés et légendes.

Chaque élément est **public 🔗** ou **privé 🔒** : le contenu public devient visible par les membres de votre campagne.

## 5. Les campagnes
Une **campagne** regroupe les membres d'un univers qui voient le contenu public les uns des autres. Le propriétaire peut créer plusieurs campagnes pour cloisonner différentes tables ; tant qu'aucune campagne n'existe, tous les membres partagent leur contenu public.

## Bon à savoir
- **Sur smartphone** : Camply s'installe comme une appli (PWA) ;
- **Contenu non lu** : des indicateurs signalent les nouveautés depuis votre dernière visite ;
- **Export** : exportez les données que vous voyez (archive complète ou Markdown) ;
- **Mise en veille** : un univers inactif est mis en pause automatiquement, puis réactivé dès que vous y revenez.

## 6. Assistant IA
Les **propriétaires** et **MJ** peuvent ouvrir **Assistant MJ** dans la navigation. Choisissez **Tout l'univers** ou une campagne pour définir le contexte, puis posez votre question. L'assistant recherche les extraits utiles dans les personnages, chroniques, documents, marqueurs et zones de carte du périmètre choisi. Quand des sources sont trouvées, elles apparaissent sous la réponse.

L'assistant peut répondre à des questions sur l'univers, en résumer des éléments ou proposer des pistes de scénario. Il reste en **lecture seule** et ne modifie aucun contenu. Le bouton **Copier le Markdown** copie la réponse dans son format d'origine pour la coller dans un document. **Nouvelle conversation** efface l'échange en cours.

Le service doit être configuré par l'administration. Les extraits retenus et les messages récents nécessaires à la réponse sont transmis à **Mistral**.$fr$, $en$Camply Portal is organized around **universes**: each universe is a self-contained game world, with its own characters, chronicles, documents, and maps. You can create your own as a Game Master (GM), or join someone else's.

## 1. Log in
Sign in with **Discord** in one click, with no password to remember. After your first Discord login, you can also sign in by email using the address linked to your Discord account.

## 2. Create or join a universe
- **GM**: create a universe with a name, description, and banner image. You are its **owner**;
- **Player**: open the **invitation link** from your GM, review the universe preview, and join.

Invitation links are generated from the universe settings and remain valid for 7 days.

## 3. Roles
- **Owner** — full control over the universe;
- **GM** — can edit shared campaign content;
- **Player** — manages their own characters and notes.

## 4. Fill your universe
Four content types, each in its own tab:
- **Characters** — sheets with illustrations and, optionally, a custom stat system;
- **Chronicles** — an adventure journal, session by session, in Markdown;
- **Documents** — notes, house rules, and lore, shareable in Markdown;
- **Maps** — world maps with colored markers and legends.

Each item is **public 🔗** or **private 🔒**. Public content is visible to members of your campaign.

## 5. Campaigns
A **campaign** groups universe members who can see one another's public content. The owner can create multiple campaigns for separate tables; until a campaign is created, all members share their public content.

## Good to know
- **On smartphones**: Camply installs as an app (PWA);
- **Unread content**: indicators show what's new since your last visit;
- **Export**: export the data you can see as a full archive or Markdown;
- **Sleep**: an inactive universe is automatically paused and reactivated when you return.

## 6. AI assistant
**Universe owners** and **GMs** can open **GM Assistant** from the navigation. Choose **Entire universe** or a campaign to set the context, then ask a question. The assistant searches relevant excerpts from characters, chronicles, documents, map markers, and map areas in that scope. When sources are found, they appear below the answer.

The assistant can answer questions about the universe, summarize its content, or suggest scenario ideas. It is **read-only** and does not change campaign data. **Copy Markdown** copies the answer in its original format so you can paste it into a document. **New conversation** clears the current exchange.

An administrator must configure the service. The selected excerpts and recent messages needed to answer are sent to **Mistral**.$en$, 3)
ON CONFLICT (slug) DO NOTHING;


-- ── 2. Lecture utilisateur ───────────────────────────────────────

CREATE OR REPLACE FUNCTION public.get_site_info()
RETURNS TABLE(slug TEXT, title TEXT, content_markdown TEXT, title_en TEXT, content_markdown_en TEXT, sort_order INT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.slug, s.title, s.content_markdown, s.title_en, s.content_markdown_en, s.sort_order
  FROM public.site_info s
  ORDER BY s.sort_order ASC;
$$;

GRANT EXECUTE ON FUNCTION public.get_site_info() TO authenticated;


-- ── 3. Édition admin ─────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.admin_update_site_info(
  p_slug                TEXT,
  p_title               TEXT,
  p_content_markdown    TEXT,
  p_title_en            TEXT,
  p_content_markdown_en TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Accès réservé aux administrateurs';
  END IF;

  UPDATE public.site_info
  SET title = p_title,
      content_markdown = p_content_markdown,
      title_en = NULLIF(p_title_en, ''),
      content_markdown_en = NULLIF(p_content_markdown_en, ''),
      updated_at = NOW(),
      updated_by = auth.uid()
  WHERE slug = p_slug;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_site_info(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

COMMIT;
