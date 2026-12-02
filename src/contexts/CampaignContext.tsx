import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef, type ReactNode } from 'react';
import type { Campaign, CampaignMember, Character } from '../lib/types';
import { useAuth } from './AuthContext';
import { supabase } from '../lib/supabase';

interface CampaignState {
  campaign: Campaign | null;
  members: CampaignMember[];
  characters: Character[];
  activeCharacterId: string | null;
  setActiveCharacterId: (id: string | null) => void;
  refreshCharacters: () => Promise<void>;
  removeCharactersLocally: (ids: string[]) => void;
  updateCharacterLocally: (id: string, patch: Partial<Character>) => void;
  loading: boolean;
  createCampaign: (name: string) => Promise<void>;
  joinCampaign: (campaignId: string) => Promise<void>;
}

const CampaignContext = createContext<CampaignState | null>(null);

export function useCampaign() {
  const ctx = useContext(CampaignContext);
  if (!ctx) throw new Error('useCampaign must be used within CampaignProvider');
  return ctx;
}

const LEGACY_ACTIVE_CHAR_KEY = 'dnd_active_character_id';

function getActiveCharStorageKey(userId: string): string {
  return `dnd_active_character_id_${userId}`;
}

function clearLegacyActiveCharKey(): void {
  try {
    localStorage.removeItem(LEGACY_ACTIVE_CHAR_KEY);
  } catch {
    // ignore
  }
}

function clearPerCharacterLocalStorage(charId: string): void {
  try {
    localStorage.removeItem(`dnd_vitals_${charId}`);
    localStorage.removeItem(`dnd_inventory_slots_${charId}`);
    localStorage.removeItem(`dnd_gold_${charId}`);
    localStorage.removeItem(`dnd_unlocked_skills_${charId}`);
  } catch {
    // ignore
  }
}

export function CampaignProvider({ children }: { children: ReactNode }) {
  const { user, profile, isGM } = useAuth();
  const userId = user?.id ?? null;
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [members, setMembers] = useState<CampaignMember[]>([]);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [activeCharacterId, setActiveCharacterIdState] = useState<string | null>(null);
  const charactersRef = useRef<Character[]>([]);
  const activeCharacterIdRef = useRef<string | null>(null);

  useEffect(() => {
    charactersRef.current = characters;
  }, [characters]);

  useEffect(() => {
    activeCharacterIdRef.current = activeCharacterId;
  }, [activeCharacterId]);

  const setActiveCharacterId = useCallback(
    (id: string | null) => {
      setActiveCharacterIdState(id);
      try {
        clearLegacyActiveCharKey();
        if (userId) {
          const scopedKey = getActiveCharStorageKey(userId);
          if (id) {
            localStorage.setItem(scopedKey, id);
          } else {
            localStorage.removeItem(scopedKey);
          }
        }
      } catch {
        // ignore
      }
    },
    [userId]
  );

  const [loading, setLoading] = useState(() => Boolean(user && profile));

  // Track user ID across sessions so switching accounts or logging out resets character state cleanly
  const lastUserIdRef = useRef<string | null>(user && profile ? user.id : null);

  // Load campaign for user
  useEffect(() => {
    let isCancelled = false;

    if (!user || !profile) {
      if (lastUserIdRef.current !== null) {
        lastUserIdRef.current = null;
        clearLegacyActiveCharKey();
        setCampaign(null);
        setMembers([]);
        setCharacters([]);
        setActiveCharacterIdState(null);
        setLoading(false);
      }
      return;
    }

    const prevUserId = lastUserIdRef.current;
    lastUserIdRef.current = user.id;
    clearLegacyActiveCharKey();

    const fetchScopedCharacters = async (campaignId: string): Promise<Character[]> => {
      let query = supabase
        .from('characters')
        .select(`
          *,
          race:race_definitions(
            *,
            tier:race_tiers(*)
          ),
          subclass:subclass_definitions(
            *,
            category:class_categories(*)
          ),
          profile:profiles(*)
        `)
        .eq('campaign_id', campaignId);

      if (!isGM) {
        query = query.eq('profile_id', user.id);
      }

      const { data, error } = await query;
      if (error || !data) return [];
      const typed = data as unknown as Character[];
      return isGM ? typed : typed.filter((c) => c.profile_id === user.id);
    };

    const loadCampaignData = async () => {
      if (prevUserId && prevUserId !== user.id) {
        setCampaign(null);
        setMembers([]);
        setCharacters([]);
        setActiveCharacterIdState(null);
      }
      setLoading(true);
      try {
        // 1. Find campaign membership for user
        const { data: membershipData, error: memError } = await supabase
          .from('campaign_members')
          .select('campaign_id')
          .eq('profile_id', user.id);

        if (isCancelled) return;
        if (memError) throw memError;

        let activeCampaignId: string | null = null;

        if (membershipData && membershipData.length > 0) {
          activeCampaignId = membershipData[0].campaign_id;
        } else {
          // If no membership found:
          if (profile.role === 'gm' || profile.role === 'admin') {
            // Check if user owns any campaign
            const { data: gmCampaigns } = await supabase
              .from('campaigns')
              .select('id')
              .eq('gm_id', user.id)
              .limit(1);

            if (isCancelled) return;

            if (gmCampaigns && gmCampaigns.length > 0) {
              activeCampaignId = gmCampaigns[0].id;
              await supabase.from('campaign_members').upsert(
                {
                  campaign_id: activeCampaignId,
                  profile_id: user.id,
                  role: 'gm',
                },
                { onConflict: 'campaign_id,profile_id', ignoreDuplicates: true }
              );
            } else {
              // Check if any campaign exists in DB
              const { data: existingCamps } = await supabase
                .from('campaigns')
                .select('id')
                .limit(1);

              if (isCancelled) return;

              if (existingCamps && existingCamps.length > 0) {
                activeCampaignId = existingCamps[0].id;
                await supabase.from('campaign_members').upsert(
                  {
                    campaign_id: activeCampaignId,
                    profile_id: user.id,
                    role: 'gm',
                  },
                  { onConflict: 'campaign_id,profile_id', ignoreDuplicates: true }
                );
              } else {
                // Create a default story/campaign
                const { data: newCampaign, error: createError } = await supabase
                  .from('campaigns')
                  .insert({
                    name: 'Gölgeler Diyarı',
                    gm_id: user.id,
                    settings: { fog_radius: 80 },
                  })
                  .select()
                  .single();

                if (isCancelled) return;

                if (!createError && newCampaign) {
                  activeCampaignId = newCampaign.id;
                  await supabase.from('campaign_members').upsert(
                    {
                      campaign_id: activeCampaignId,
                      profile_id: user.id,
                      role: 'gm',
                    },
                    { onConflict: 'campaign_id,profile_id', ignoreDuplicates: true }
                  );
                }
              }
            }
          } else {
            // Player has no campaign membership.
            // Check if any campaign exists in the database
            const { data: allCampaigns } = await supabase
              .from('campaigns')
              .select('id')
              .limit(1);

            if (isCancelled) return;

            if (allCampaigns && allCampaigns.length > 0) {
              activeCampaignId = allCampaigns[0].id;
              await supabase.from('campaign_members').upsert(
                {
                  campaign_id: activeCampaignId,
                  profile_id: user.id,
                  role: 'player',
                },
                { onConflict: 'campaign_id,profile_id', ignoreDuplicates: true }
              );
            }
          }
        }

        if (isCancelled) return;

        if (activeCampaignId) {
          // Parallelize campaign details, members, and scoped characters queries
          const [campDetailsRes, membersRes, scopedChars] = await Promise.all([
            supabase
              .from('campaigns')
              .select('*')
              .eq('id', activeCampaignId)
              .maybeSingle(),
            supabase
              .from('campaign_members')
              .select('*, profile:profiles(*)')
              .eq('campaign_id', activeCampaignId),
            fetchScopedCharacters(activeCampaignId),
          ]);

          if (isCancelled) return;

          let campDetails = campDetailsRes.data;
          let membersData = membersRes.data || [];
          let charsData = scopedChars;

          if (!campDetails) {
            // If activeCampaignId didn't return a campaign, try fallback
            const { data: fallbackCamp } = await supabase
              .from('campaigns')
              .select('*')
              .limit(1)
              .maybeSingle();

            if (isCancelled) return;

            if (fallbackCamp) {
              campDetails = fallbackCamp;
              const fallbackCampaignId = String(fallbackCamp.id);
              activeCampaignId = fallbackCampaignId;
              const [fallbackMembers, fallbackChars] = await Promise.all([
                supabase
                  .from('campaign_members')
                  .select('*, profile:profiles(*)')
                  .eq('campaign_id', fallbackCampaignId),
                fetchScopedCharacters(fallbackCampaignId),
              ]);
              if (isCancelled) return;
              membersData = fallbackMembers.data || [];
              charsData = fallbackChars;
            }
          }

          setMembers(membersData);
          setCharacters(charsData);

          let savedId: string | null = null;
          try {
            savedId = localStorage.getItem(getActiveCharStorageKey(user.id));
          } catch {
            // ignore
          }

          const savedChar = savedId
            ? charsData.find((c) => c.id === savedId && (isGM || c.profile_id === user.id))
            : null;
          if (savedChar) {
            setActiveCharacterId(savedChar.id);
          } else {
            const userCharacter = charsData.find((c: Character) => c.profile_id === user.id);
            if (userCharacter) {
              setActiveCharacterId(userCharacter.id);
            } else if (isGM) {
              setActiveCharacterId(charsData[0]?.id || null);
            } else {
              setActiveCharacterId(null);
            }
          }

          if (campDetails) {
            setCampaign(campDetails);
          }
        } else {
          setCampaign(null);
          setMembers([]);
          setCharacters([]);
          setActiveCharacterId(null);
        }
      } catch (err) {
        console.error('Error loading campaign data:', err);
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    };

    loadCampaignData();

    return () => {
      isCancelled = true;
    };
  }, [user, profile, isGM, setActiveCharacterId]);

  useEffect(() => {
    if (!campaign?.id || !user?.id) return;

    let isCancelled = false;
    const channel = supabase
      .channel(`campaign-characters-context-${campaign.id}-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'characters',
          filter: isGM ? `campaign_id=eq.${campaign.id}` : `profile_id=eq.${user.id}`,
        },
        async () => {
          let query = supabase
            .from('characters')
            .select(`
              *,
              race:race_definitions(
                *,
                tier:race_tiers(*)
              ),
              subclass:subclass_definitions(
                *,
                category:class_categories(*)
              ),
              profile:profiles(*)
            `)
            .eq('campaign_id', campaign.id);

          if (!isGM) {
            query = query.eq('profile_id', user.id);
          }

          const { data: charData, error: charError } = await query;
          if (isCancelled) return;

          if (!charError && charData) {
            const typed = charData as unknown as Character[];
            const filteredChars = isGM ? typed : typed.filter((c) => c.profile_id === user.id);
            setCharacters(filteredChars);

            const currentStillValid = activeCharacterId
              ? filteredChars.some(
                  (c) => c.id === activeCharacterId && (isGM || c.profile_id === user.id)
                )
              : false;

            if (!currentStillValid) {
              const ownChar = filteredChars.find((c) => c.profile_id === user.id);
              const nextId = ownChar?.id || (isGM ? filteredChars[0]?.id || null : null);
              setActiveCharacterId(nextId);
            }
          }
        }
      )
      .subscribe();

    return () => {
      isCancelled = true;
      supabase.removeChannel(channel);
    };
  }, [campaign?.id, user?.id, isGM, activeCharacterId, setActiveCharacterId]);

  const createCampaign = useCallback(async (name: string) => {
    if (!user) return;
    setLoading(true);
    try {
      const { data: newCampaign, error: createError } = await supabase
        .from('campaigns')
        .insert({
          name,
          gm_id: user.id,
          settings: { fog_radius: 80 }
        })
        .select()
        .single();

      if (createError) throw createError;

      // Add GM to campaign_members
      await supabase.from('campaign_members').insert({
        campaign_id: newCampaign.id,
        profile_id: user.id,
        role: 'gm',
      });

      setCampaign(newCampaign);

      // Reload members
      const { data: memberDetails } = await supabase
        .from('campaign_members')
        .select('*, profile:profiles(*)')
        .eq('campaign_id', newCampaign.id);

      setMembers(memberDetails || []);
    } catch (err) {
      console.error('Failed to create campaign:', err);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [user]);

  const joinCampaign = useCallback(async (campaignId: string) => {
    if (!user) return;
    setLoading(true);
    try {
      const { error: joinError } = await supabase.from('campaign_members').insert({
        campaign_id: campaignId,
        profile_id: user.id,
        role: 'player',
      });

      if (joinError) throw joinError;

      const { data: campDetails } = await supabase
        .from('campaigns')
        .select('*')
        .eq('id', campaignId)
        .single();

      setCampaign(campDetails);

      const { data: memberDetails } = await supabase
        .from('campaign_members')
        .select('*, profile:profiles(*)')
        .eq('campaign_id', campaignId);

      setMembers(memberDetails || []);
    } catch (err) {
      console.error('Failed to join campaign:', err);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [user]);

  const campaignId = campaign?.id ?? null;

  const refreshCharacters = useCallback(async () => {
    if (!campaignId || !userId) return;

    let query = supabase
      .from('characters')
      .select(`
        *,
        race:race_definitions(
          *,
          tier:race_tiers(*)
        ),
        subclass:subclass_definitions(
          *,
          category:class_categories(*)
        ),
        profile:profiles(*)
      `)
      .eq('campaign_id', campaignId)
      .order('created_at', { ascending: true });

    if (!isGM) {
      query = query.eq('profile_id', userId);
    }

    const { data, error } = await query;
    if (error || !data) return;

    const typed = data as unknown as Character[];
    const filteredChars = isGM ? typed : typed.filter((c) => c.profile_id === userId);
    charactersRef.current = filteredChars;
    setCharacters(filteredChars);

    const currentId = activeCharacterIdRef.current;
    const currentStillValid = currentId
      ? filteredChars.some((c) => c.id === currentId && (isGM || c.profile_id === userId))
      : false;

    if (!currentStillValid) {
      const ownChar = filteredChars.find((c) => c.profile_id === userId);
      const nextId = ownChar?.id || (isGM ? filteredChars[0]?.id || null : null);
      setActiveCharacterId(nextId);
    }
  }, [campaignId, userId, isGM, setActiveCharacterId]);

  const removeCharactersLocally = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      for (const id of ids) {
        clearPerCharacterLocalStorage(id);
      }

      const remaining = charactersRef.current.filter((c) => !idSet.has(c.id));
      charactersRef.current = remaining;
      setCharacters(remaining);

      const currentId = activeCharacterIdRef.current;
      if (currentId && idSet.has(currentId)) {
        const ownChar = userId ? remaining.find((c) => c.profile_id === userId) : undefined;
        const nextId = ownChar?.id || (isGM ? remaining[0]?.id || null : null);
        setActiveCharacterId(nextId);
      }
    },
    [userId, isGM, setActiveCharacterId]
  );

  const updateCharacterLocally = useCallback((id: string, patch: Partial<Character>) => {
    setCharacters((prev) => {
      const next = prev.map((c) => (c.id === id ? { ...c, ...patch } : c));
      charactersRef.current = next;
      return next;
    });
  }, []);

  const value = useMemo<CampaignState>(() => ({
    campaign,
    members,
    characters,
    activeCharacterId,
    setActiveCharacterId,
    refreshCharacters,
    removeCharactersLocally,
    updateCharacterLocally,
    loading,
    createCampaign,
    joinCampaign,
  }), [
    campaign,
    members,
    characters,
    activeCharacterId,
    setActiveCharacterId,
    refreshCharacters,
    removeCharactersLocally,
    updateCharacterLocally,
    loading,
    createCampaign,
    joinCampaign,
  ]);

  return (
    <CampaignContext.Provider value={value}>
      {children}
    </CampaignContext.Provider>
  );
}
