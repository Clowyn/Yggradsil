-- ==============================================================================
-- Migration: 13_character_profile_isolation_rls.sql
-- Description: Enforces strict per-account isolation on characters and all
--              character-scoped child tables (character_stats, character_skills,
--              character_spells, inventory_items, xp_ledger, map_tokens), tightens
--              map_state, campaigns, campaign_members, and profiles policies,
--              and removes legacy inline-profiles policies to prevent 42P17.
-- Safe & Idempotent: Yes (DROP POLICY IF EXISTS, CREATE POLICY)
-- ==============================================================================

-- 1. CHARACTERS: Players only see & mutate their own characters; GMs/Admins see all
ALTER TABLE IF EXISTS public.characters ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "View characters" ON public.characters;
DROP POLICY IF EXISTS "Players view own characters" ON public.characters;
DROP POLICY IF EXISTS "Insert characters" ON public.characters;
DROP POLICY IF EXISTS "Players insert own characters" ON public.characters;
DROP POLICY IF EXISTS "GMs can insert characters for members" ON public.characters;
DROP POLICY IF EXISTS "Update characters" ON public.characters;
DROP POLICY IF EXISTS "Players edit own characters" ON public.characters;
DROP POLICY IF EXISTS "Delete characters" ON public.characters;
DROP POLICY IF EXISTS "Insert own characters or GM" ON public.characters;
DROP POLICY IF EXISTS "Update own characters or GM" ON public.characters;
DROP POLICY IF EXISTS "Delete own characters or GM" ON public.characters;

CREATE POLICY "Players view own characters" ON public.characters
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND (
      profile_id = auth.uid()
      OR public.is_gm()
      OR public.is_admin()
    )
  );

CREATE POLICY "Insert own characters or GM" ON public.characters
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL AND (
      profile_id = auth.uid()
      OR public.is_gm()
      OR public.is_admin()
    )
  );

CREATE POLICY "Update own characters or GM" ON public.characters
  FOR UPDATE USING (
    auth.uid() IS NOT NULL AND (
      profile_id = auth.uid()
      OR public.is_gm()
      OR public.is_admin()
    )
  )
  WITH CHECK (
    auth.uid() IS NOT NULL AND (
      profile_id = auth.uid()
      OR public.is_gm()
      OR public.is_admin()
    )
  );

CREATE POLICY "Delete own characters or GM" ON public.characters
  FOR DELETE USING (
    auth.uid() IS NOT NULL AND (
      profile_id = auth.uid()
      OR public.is_gm()
      OR public.is_admin()
    )
  );

-- 2. CHARACTER STATS
ALTER TABLE IF EXISTS public.character_stats ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Players view stats" ON public.character_stats;
DROP POLICY IF EXISTS "View character stats" ON public.character_stats;
DROP POLICY IF EXISTS "Players view own stats" ON public.character_stats;
DROP POLICY IF EXISTS "Insert character stats" ON public.character_stats;
DROP POLICY IF EXISTS "Update character stats" ON public.character_stats;
DROP POLICY IF EXISTS "Delete character stats" ON public.character_stats;
DROP POLICY IF EXISTS "Manage stats" ON public.character_stats;
DROP POLICY IF EXISTS "Players insert own stats" ON public.character_stats;
DROP POLICY IF EXISTS "Players update own stats" ON public.character_stats;
DROP POLICY IF EXISTS "Players delete own stats" ON public.character_stats;
DROP POLICY IF EXISTS "GMs can insert stats for characters" ON public.character_stats;

CREATE POLICY "Players view own stats" ON public.character_stats
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.characters c
        WHERE c.id = character_stats.character_id AND c.profile_id = auth.uid()
      )
    )
  );

CREATE POLICY "Players insert own stats" ON public.character_stats
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.characters c
        WHERE c.id = character_stats.character_id AND c.profile_id = auth.uid()
      )
    )
  );

CREATE POLICY "Players update own stats" ON public.character_stats
  FOR UPDATE USING (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.characters c
        WHERE c.id = character_stats.character_id AND c.profile_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.characters c
        WHERE c.id = character_stats.character_id AND c.profile_id = auth.uid()
      )
    )
  );

CREATE POLICY "Players delete own stats" ON public.character_stats
  FOR DELETE USING (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.characters c
        WHERE c.id = character_stats.character_id AND c.profile_id = auth.uid()
      )
    )
  );

-- 3. CHARACTER SKILLS
ALTER TABLE IF EXISTS public.character_skills ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "View character skills" ON public.character_skills;
DROP POLICY IF EXISTS "Players view own skills" ON public.character_skills;
DROP POLICY IF EXISTS "Players insert own skills" ON public.character_skills;
DROP POLICY IF EXISTS "Players update own skills" ON public.character_skills;
DROP POLICY IF EXISTS "Players delete own skills" ON public.character_skills;

CREATE POLICY "Players view own skills" ON public.character_skills
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.characters c
        WHERE c.id = character_skills.character_id AND c.profile_id = auth.uid()
      )
    )
  );

CREATE POLICY "Players insert own skills" ON public.character_skills
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.characters c
        WHERE c.id = character_skills.character_id AND c.profile_id = auth.uid()
      )
    )
  );

CREATE POLICY "Players update own skills" ON public.character_skills
  FOR UPDATE USING (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.characters c
        WHERE c.id = character_skills.character_id AND c.profile_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.characters c
        WHERE c.id = character_skills.character_id AND c.profile_id = auth.uid()
      )
    )
  );

CREATE POLICY "Players delete own skills" ON public.character_skills
  FOR DELETE USING (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.characters c
        WHERE c.id = character_skills.character_id AND c.profile_id = auth.uid()
      )
    )
  );

-- 4. CHARACTER SPELLS
ALTER TABLE IF EXISTS public.character_spells ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "View character spells" ON public.character_spells;
DROP POLICY IF EXISTS "Insert character spells" ON public.character_spells;
DROP POLICY IF EXISTS "Update character spells" ON public.character_spells;
DROP POLICY IF EXISTS "Delete character spells" ON public.character_spells;
DROP POLICY IF EXISTS "Users view own character spells, GMs view all" ON public.character_spells;
DROP POLICY IF EXISTS "Users unlock character spells, GMs unlock all" ON public.character_spells;
DROP POLICY IF EXISTS "Users delete character spells, GMs delete all" ON public.character_spells;
DROP POLICY IF EXISTS "Players view own spells" ON public.character_spells;
DROP POLICY IF EXISTS "Players insert own spells" ON public.character_spells;
DROP POLICY IF EXISTS "Players update own spells" ON public.character_spells;
DROP POLICY IF EXISTS "Players delete own spells" ON public.character_spells;

CREATE POLICY "Players view own spells" ON public.character_spells
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.characters c
        WHERE c.id = character_spells.character_id AND c.profile_id = auth.uid()
      )
    )
  );

CREATE POLICY "Players insert own spells" ON public.character_spells
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.characters c
        WHERE c.id = character_spells.character_id AND c.profile_id = auth.uid()
      )
    )
  );

CREATE POLICY "Players update own spells" ON public.character_spells
  FOR UPDATE USING (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.characters c
        WHERE c.id = character_spells.character_id AND c.profile_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.characters c
        WHERE c.id = character_spells.character_id AND c.profile_id = auth.uid()
      )
    )
  );

CREATE POLICY "Players delete own spells" ON public.character_spells
  FOR DELETE USING (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.characters c
        WHERE c.id = character_spells.character_id AND c.profile_id = auth.uid()
      )
    )
  );

-- 5. INVENTORY ITEMS
ALTER TABLE IF EXISTS public.inventory_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Players view inventory" ON public.inventory_items;
DROP POLICY IF EXISTS "View inventory items" ON public.inventory_items;
DROP POLICY IF EXISTS "Players view own inventory" ON public.inventory_items;
DROP POLICY IF EXISTS "Insert inventory items" ON public.inventory_items;
DROP POLICY IF EXISTS "Update inventory items" ON public.inventory_items;
DROP POLICY IF EXISTS "Delete inventory items" ON public.inventory_items;
DROP POLICY IF EXISTS "Manage inventory" ON public.inventory_items;
DROP POLICY IF EXISTS "Players insert own inventory" ON public.inventory_items;
DROP POLICY IF EXISTS "Players update own inventory" ON public.inventory_items;
DROP POLICY IF EXISTS "Players delete own inventory" ON public.inventory_items;

CREATE POLICY "Players view own inventory" ON public.inventory_items
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.characters c
        WHERE c.id = inventory_items.character_id AND c.profile_id = auth.uid()
      )
    )
  );

CREATE POLICY "Players insert own inventory" ON public.inventory_items
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.characters c
        WHERE c.id = inventory_items.character_id AND c.profile_id = auth.uid()
      )
    )
  );

CREATE POLICY "Players update own inventory" ON public.inventory_items
  FOR UPDATE USING (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.characters c
        WHERE c.id = inventory_items.character_id AND c.profile_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.characters c
        WHERE c.id = inventory_items.character_id AND c.profile_id = auth.uid()
      )
    )
  );

CREATE POLICY "Players delete own inventory" ON public.inventory_items
  FOR DELETE USING (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.characters c
        WHERE c.id = inventory_items.character_id AND c.profile_id = auth.uid()
      )
    )
  );

-- 6. XP LEDGER
ALTER TABLE IF EXISTS public.xp_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users view campaign xp ledger" ON public.xp_ledger;
DROP POLICY IF EXISTS "Users view own xp ledger" ON public.xp_ledger;

CREATE POLICY "Users view own xp ledger" ON public.xp_ledger
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.characters c
        WHERE c.id = xp_ledger.character_id AND c.profile_id = auth.uid()
      )
    )
  );

-- 7. MAP TOKENS
ALTER TABLE IF EXISTS public.map_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users view tokens" ON public.map_tokens;
DROP POLICY IF EXISTS "View map tokens" ON public.map_tokens;
DROP POLICY IF EXISTS "Players view own tokens" ON public.map_tokens;
DROP POLICY IF EXISTS "Insert map tokens" ON public.map_tokens;
DROP POLICY IF EXISTS "Update map tokens" ON public.map_tokens;
DROP POLICY IF EXISTS "Delete map tokens" ON public.map_tokens;
DROP POLICY IF EXISTS "Manage tokens" ON public.map_tokens;
DROP POLICY IF EXISTS "Players insert own tokens" ON public.map_tokens;
DROP POLICY IF EXISTS "Players update own tokens" ON public.map_tokens;
DROP POLICY IF EXISTS "Players delete own tokens" ON public.map_tokens;
DROP POLICY IF EXISTS "GMs can insert tokens for characters" ON public.map_tokens;

CREATE POLICY "Players view own tokens" ON public.map_tokens
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR (
        character_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.characters c
          WHERE c.id = map_tokens.character_id AND c.profile_id = auth.uid()
        )
      )
    )
  );

CREATE POLICY "Players insert own tokens" ON public.map_tokens
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR (
        character_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.characters c
          WHERE c.id = map_tokens.character_id AND c.profile_id = auth.uid()
        )
      )
    )
  );

CREATE POLICY "Players update own tokens" ON public.map_tokens
  FOR UPDATE USING (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR (
        character_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.characters c
          WHERE c.id = map_tokens.character_id AND c.profile_id = auth.uid()
        )
      )
    )
  )
  WITH CHECK (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR (
        character_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.characters c
          WHERE c.id = map_tokens.character_id AND c.profile_id = auth.uid()
        )
      )
    )
  );

CREATE POLICY "Players delete own tokens" ON public.map_tokens
  FOR DELETE USING (
    auth.uid() IS NOT NULL AND (
      public.is_gm()
      OR public.is_admin()
      OR (
        character_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.characters c
          WHERE c.id = map_tokens.character_id AND c.profile_id = auth.uid()
        )
      )
    )
  );

-- 8. MAP STATE
ALTER TABLE IF EXISTS public.map_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Insert map state" ON public.map_state;
DROP POLICY IF EXISTS "Update map state" ON public.map_state;
DROP POLICY IF EXISTS "Users view map state" ON public.map_state;
DROP POLICY IF EXISTS "View map state" ON public.map_state;
DROP POLICY IF EXISTS "Authenticated users view map state" ON public.map_state;

CREATE POLICY "Authenticated users view map state" ON public.map_state
  FOR SELECT USING (auth.uid() IS NOT NULL);

-- 9. PRIVILEGE ESCALATION & ANTI-RECURSION CLEANUP
-- 9.1 campaign_members: drop legacy unrestricted insert policy (keep "Join campaign members")
DROP POLICY IF EXISTS "Users can join campaigns" ON public.campaign_members;

-- 9.2 campaigns: prevent non-GM players from creating campaigns (which would trigger is_gm()=true)
DROP POLICY IF EXISTS "Create campaigns" ON public.campaigns;
DROP POLICY IF EXISTS "GMs can create campaigns" ON public.campaigns;
CREATE POLICY "GMs can create campaigns" ON public.campaigns
  FOR INSERT WITH CHECK (
    (public.is_gm() OR public.is_admin()) AND auth.uid() = gm_id
  );

DROP POLICY IF EXISTS "View campaigns" ON public.campaigns;
CREATE POLICY "View campaigns" ON public.campaigns
  FOR SELECT USING (auth.uid() IS NOT NULL);

-- 9.3 profiles: restrict SELECT to authenticated users and enforce role='player' on self-insert
DROP POLICY IF EXISTS "Public profiles are viewable" ON public.profiles;
CREATE POLICY "Public profiles are viewable" ON public.profiles
  FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
CREATE POLICY "Users can insert their own profile" ON public.profiles
  FOR INSERT WITH CHECK (
    auth.uid() = id AND (role = 'player' OR public.is_admin())
  );

-- 9.4 spell_trees, spell_tree_assignments, spells: remove legacy inline-profiles Admin policies
DROP POLICY IF EXISTS "Admins manage spell trees" ON public.spell_trees;
DROP POLICY IF EXISTS "Admins manage spell tree assignments" ON public.spell_tree_assignments;
DROP POLICY IF EXISTS "Admins manage spells" ON public.spells;
