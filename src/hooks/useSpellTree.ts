import { useState, useEffect, useCallback, useMemo } from 'react';
import { type Node, type Edge, Position } from '@xyflow/react';
import { supabase } from '../lib/supabase';
import type { SpellTree, SpellNode, CharacterSpell } from '../lib/types';
import { CLASS_CATEGORIES, SUBCLASSES } from '../lib/constants';
import { arcaneToast } from '../lib/toast';

export const BRANCH_COLORS: Record<string, string> = {
  Offense: '#ef4444',
  Defense: '#3b82f6',
  Utility: '#10b981',
  Ultimate: '#eab308',
  Base: '#8b5cf6',
};

const TREE_SPACING = 2500;
const SUBCLASS_Y = 250;

export const MOCK_SPELLS: SpellNode[] = [
  {
    id: 'mock-blood-bolt',
    spell_tree_id: 'mock-blood-mage-tree',
    spell_key: 'blood_bolt',
    name_tr: 'Kan Cıvatası',
    name_en: 'Blood Bolt',
    description_tr: 'Hedefe kan enerjisinden bir cıvata fırlatır.',
    description_en: 'Fires a bolt of blood energy at the target.',
    branch: 'Offense',
    min_level: 1,
    xp_cost: 100,
    tier: 1,
    prerequisites: [],
    position: { x: 0, y: 150 },
    effects: { damage: '1d10', damage_type: 'necrotic' },
    icon: '💉'
  },
  {
    id: 'mock-vampiric-touch',
    spell_tree_id: 'mock-blood-mage-tree',
    spell_key: 'vampiric_touch',
    name_tr: 'Vampir Dokunuşu',
    name_en: 'Vampiric Touch',
    description_tr: 'Hedefin yaşam enerjisini çeker ve seni iyileştirir.',
    description_en: 'Drains the life force of the target to heal you.',
    branch: 'Defense',
    min_level: 5,
    xp_cost: 200,
    tier: 2,
    prerequisites: ['blood_bolt'],
    position: { x: 0, y: 300 },
    effects: { damage: '3d6', healing: 'half' },
    icon: '🧛'
  },
  {
    id: 'mock-entangle',
    spell_tree_id: 'mock-druid-tree',
    spell_key: 'entangle',
    name_tr: 'Sarmaşık',
    name_en: 'Entangle',
    description_tr: 'Sarmaşıklar yaratarak düşmanları sabitler.',
    description_en: 'Grasping weeds and vines entangle foes.',
    branch: 'Defense',
    min_level: 1,
    xp_cost: 100,
    tier: 1,
    prerequisites: [],
    position: { x: 0, y: 150 },
    effects: { area: '20-foot square', condition: 'restrained' },
    icon: '🌿'
  },
  {
    id: 'mock-thorn-whip',
    spell_tree_id: 'mock-druid-tree',
    spell_key: 'thorn_whip',
    name_tr: 'Dikenli Kırbaç',
    name_en: 'Thorn Whip',
    description_tr: 'Dikenli bir kırbaç yaratarak hedefe vurur ve yakınlaştırır.',
    description_en: 'Create a long, vine-like whip covered in thorns to strike and pull targets closer.',
    branch: 'Offense',
    min_level: 5,
    xp_cost: 200,
    tier: 2,
    prerequisites: ['entangle'],
    position: { x: 0, y: 300 },
    effects: { damage: '2d6', pull: '10 feet' },
    icon: '🌵'
  }
];

const MOCK_SPELL_TREES: SpellTree[] = [
  {
    id: 'mock-psychomage-tree',
    name_tr: 'Psikomag Ağacı',
    name_en: 'Psychomage Tree',
    description_tr: 'Zihinsel ve psişik güçler.',
    description_en: 'Mental and psionic powers.',
    assignments: [
      {
        id: 'mock-assign-psychomage',
        spell_tree_id: 'mock-psychomage-tree',
        class_key: 'mage',
        subclass_key: 'psychomage',
        min_level: 1
      }
    ]
  },
  {
    id: 'mock-blood-mage-tree',
    name_tr: 'Kan Büyücüsü Ağacı',
    name_en: 'Blood Mage Tree',
    description_tr: 'Kan büyücüsü güçleri.',
    description_en: 'Blood mage powers.',
    assignments: [
      {
        id: 'mock-assign-blood-mage',
        spell_tree_id: 'mock-blood-mage-tree',
        class_key: 'mage',
        subclass_key: 'blood_mage',
        min_level: 1
      }
    ]
  },
  {
    id: 'mock-druid-tree',
    name_tr: 'Druid Ağacı',
    name_en: 'Druid Tree',
    description_tr: 'Doğa ve element güçleri.',
    description_en: 'Nature and elemental powers.',
    assignments: [
      {
        id: 'mock-assign-druid',
        spell_tree_id: 'mock-druid-tree',
        class_key: 'mage',
        subclass_key: 'druid',
        min_level: 1
      }
    ]
  }
];

interface SpellTreeCharacter {
  id: string;
  name: string;
  level: number;
  xp_available: number;
  subclass?: {
    key?: string;
    name_tr?: string;
    name_en?: string;
    category?: { key?: string; name_tr?: string; name_en?: string };
  } | null;
  race?: { key?: string; name?: string } | null;
}

const MOCK_CHARACTER: SpellTreeCharacter = {
  id: 'mock-character-id',
  name: 'Arcane Apprentice',
  level: 5,
  xp_available: 1000,
  subclass: {
    key: 'psychomage',
    name_tr: 'Psikomag',
    name_en: 'Psychomage',
    category: {
      key: 'mage',
      name_tr: 'Büyücü',
      name_en: 'Mage'
    }
  },
  race: {
    key: 'brain_eater',
    name: 'Brain Eater'
  }
};

function calculateSpellCoordinates(
  spells: SpellNode[]
): Record<string, { x: number; y: number }> {
  const positions: Record<string, { x: number; y: number }> = {};
  const spellMap = new Map<string, SpellNode>();
  spells.forEach((s) => spellMap.set(s.spell_key, s));

  // Determine unique primary branches deterministically
  const allBranches = Array.from(
    new Set(spells.map((s) => s.branch).filter(Boolean) as string[])
  );
  const primaryBranches = allBranches
    .filter((b) => !['Cross-Branch', 'Cross-branch', 'Grand Ultimate'].includes(b))
    .sort();

  const k = primaryBranches.length;
  const colMap: Record<string, number> = {};
  primaryBranches.forEach((b, idx) => {
    colMap[b] = idx - (k - 1) / 2;
  });

  const getCol = (branch: string | undefined): number => {
    if (!branch || ['Cross-Branch', 'Cross-branch', 'Grand Ultimate'].includes(branch)) {
      return 0;
    }
    const parts = branch.split(',').map((x) => x.trim());
    let sum = 0;
    let count = 0;
    parts.forEach((p) => {
      if (p in colMap) {
        sum += colMap[p];
        count++;
      }
    });
    return count > 0 ? sum / count : 0;
  };

  // Compute intra-tier topological depth with cycle detection
  const depthMap: Record<string, number> = {};
  const visiting = new Set<string>();

  const getDepth = (spellKey: string): number => {
    if (spellKey in depthMap) return depthMap[spellKey];
    if (visiting.has(spellKey)) return 0;
    visiting.add(spellKey);

    const s = spellMap.get(spellKey);
    if (!s) {
      visiting.delete(spellKey);
      return 0;
    }
    if (!s.prerequisites || s.prerequisites.length === 0) {
      visiting.delete(spellKey);
      depthMap[spellKey] = 0;
      return 0;
    }
    let maxD = 0;
    s.prerequisites.forEach((pKey) => {
      const parent = spellMap.get(pKey);
      if (parent && parent.tier === s.tier) {
        maxD = Math.max(maxD, getDepth(pKey) + 1);
      }
    });
    visiting.delete(spellKey);
    depthMap[spellKey] = maxD;
    return maxD;
  };

  // Dynamic Layout Spacing Constants
  const ROW_HEIGHT = 180;
  const TIER_GAP = 220;
  const Y_OFFSET = 120;

  // Group spells by tier and calculate max depths for each tier
  const maxDepthByTier: Record<number, number> = {};
  const tiersSet = new Set<number>();
  spells.forEach((s) => {
    const tier = s.tier;
    tiersSet.add(tier);
    const d = getDepth(s.spell_key);
    maxDepthByTier[tier] = Math.max(maxDepthByTier[tier] || 0, d);
  });

  // Sort the unique tiers ascending
  const uniqueTiers = Array.from(tiersSet).sort((a, b) => a - b);

  // Compute starting Y position for each tier dynamically
  const tierStartY: Record<number, number> = {};
  let currentY = Y_OFFSET;
  
  uniqueTiers.forEach((tier) => {
    tierStartY[tier] = currentY;
    const maxDepth = maxDepthByTier[tier] || 0;
    currentY += (maxDepth * ROW_HEIGHT) + TIER_GAP;
  });

  // Group spells by their calculated Y coordinate
  const levelsMap: Record<number, SpellNode[]> = {};
  spells.forEach((s) => {
    const d = getDepth(s.spell_key);
    const y = tierStartY[s.tier] + d * ROW_HEIGHT;

    if (!levelsMap[y]) {
      levelsMap[y] = [];
    }
    levelsMap[y].push(s);
  });

  // Position spells on each Y level horizontally, sorted by column
  Object.entries(levelsMap).forEach(([yStr, levelSpells]) => {
    const y = parseFloat(yStr);
    const M = levelSpells.length;

    const sortKeyMap = new Map<string, number>();
    levelSpells.forEach((s) => {
      let key = getCol(s.branch);
      if (s.prerequisites && s.prerequisites.length > 0) {
        let sum = 0;
        let count = 0;
        s.prerequisites.forEach((pKey) => {
          const parent = spellMap.get(pKey);
          if (parent) {
            sum += getCol(parent.branch);
            count++;
          }
        });
        if (count > 0) key = sum / count;
      }
      sortKeyMap.set(s.spell_key, key);
    });

    const sortedSpells = [...levelSpells].sort((a, b) => {
      const colA = getCol(a.branch);
      const colB = getCol(b.branch);
      if (colA !== colB) return colA - colB;

      const skA = sortKeyMap.get(a.spell_key) ?? 0;
      const skB = sortKeyMap.get(b.spell_key) ?? 0;
      if (skA !== skB) return skA - skB;

      return a.spell_key.localeCompare(b.spell_key);
    });

    // Space out nodes horizontally centering at 0
    // Use 150px gap between nodes. If there are many nodes, cap horizontal width to 900px
    const X_GAP = Math.max(135, Math.min(180, 1400 / Math.max(M - 1, 1)));
    sortedSpells.forEach((s, idx) => {
      const x = M > 1 ? (idx - (M - 1) / 2) * X_GAP : 0;
      positions[s.spell_key] = { x, y };
    });
  });

  return positions;
}

// Module-level coordinates cache by tree
const treeCoordinatesCache = new Map<string, Record<string, { x: number; y: number }>>();

function getOrCalculateSpellCoordinates(treeId: string, spellsInTree: SpellNode[]): Record<string, { x: number; y: number }> {
  const cacheKey = `${treeId}_${spellsInTree.length}`;
  let cached = treeCoordinatesCache.get(cacheKey);
  if (!cached) {
    cached = calculateSpellCoordinates(spellsInTree);
    treeCoordinatesCache.set(cacheKey, cached);
  }
  return cached;
}

// In-memory cache for spell tree definitions and tree-scoped spells
export const spellTreeCache = new Map<string, SpellNode[]>();
let cachedSpellTrees: SpellTree[] | null = null;
let fetchTreesPromise: Promise<SpellTree[]> | null = null;
const pendingTreeFetches = new Map<string, Promise<SpellNode[]>>();

export async function fetchSpellTrees(): Promise<SpellTree[]> {
  if (cachedSpellTrees) {
    return cachedSpellTrees;
  }
  if (!fetchTreesPromise) {
    fetchTreesPromise = (async () => {
      const { data, error } = await supabase
        .from('spell_trees')
        .select('*, assignments:spell_tree_assignments(*)');

      if (error) throw error;
      cachedSpellTrees = data || [];
      return cachedSpellTrees;
    })().finally(() => {
      fetchTreesPromise = null;
    });
  }
  return fetchTreesPromise;
}

export async function fetchSpellsForTree(treeId: string): Promise<SpellNode[]> {
  const cached = spellTreeCache.get(treeId);
  if (cached) {
    return cached;
  }
  const pending = pendingTreeFetches.get(treeId);
  if (pending) {
    return pending;
  }

  const fetchPromise = (async () => {
    const { data, error } = await supabase
      .from('spells')
      .select('*')
      .eq('spell_tree_id', treeId);

    if (error) throw error;
    const loadedSpells = (data as SpellNode[]) || [];
    spellTreeCache.set(treeId, loadedSpells);
    return loadedSpells;
  })().finally(() => {
    pendingTreeFetches.delete(treeId);
  });

  pendingTreeFetches.set(treeId, fetchPromise);
  return fetchPromise;
}

export async function fetchSpellsForTrees(treeIds: string[]): Promise<SpellNode[]> {
  if (treeIds.length === 0) return [];
  const results: SpellNode[] = [];
  const treeSpellsArray = await Promise.all(treeIds.map(id => fetchSpellsForTree(id)));
  for (const treeSpells of treeSpellsArray) {
    results.push(...treeSpells);
  }
  return results;
}

export async function fetchStaticSpellData(targetTreeId?: string): Promise<{ trees: SpellTree[]; spells: SpellNode[] }> {
  const trees = await fetchSpellTrees();
  if (targetTreeId) {
    const spells = await fetchSpellsForTree(targetTreeId);
    return { trees, spells };
  }
  const allCached = Array.from(spellTreeCache.values()).flat();
  return { trees, spells: allCached };
}

export function getMatchingTreeIds(
  character: SpellTreeCharacter | null,
  trees: SpellTree[],
  isFallback = false
): string[] {
  if (!character) return [];
  if (isFallback) {
    return trees.map(t => t.id);
  }

  const classCategoryKey = character.subclass?.category?.key;
  const subclassKey = character.subclass?.key;
  const raceKey = character.race?.key;
  const charLevel = character.level ?? 1;

  let matched = trees.filter(tree => {
    if (!tree.assignments || tree.assignments.length === 0) return false;
    return tree.assignments.some(assign => {
      if (charLevel < (assign.min_level ?? 1)) return false;
      if (assign.class_key && classCategoryKey !== assign.class_key) return false;
      if (assign.race_key && raceKey !== assign.race_key) return false;
      if (assign.subclass_key) return assign.subclass_key === subclassKey;
      return Boolean(assign.class_key && assign.class_key === classCategoryKey);
    });
  });

  if (matched.length === 0 && subclassKey) {
    matched = trees.filter(tree => {
      if (!tree.assignments || tree.assignments.length === 0) return false;
      return tree.assignments.some(assign => assign.subclass_key === subclassKey);
    });
  }

  if (matched.length === 0 && classCategoryKey) {
    matched = trees.filter(tree => {
      if (!tree.assignments || tree.assignments.length === 0) return false;
      return tree.assignments.some(assign => assign.class_key === classCategoryKey);
    });
  }

  return matched.map(t => t.id);
}

export function useSpellTree(characterId: string | null) {
  const [loading, setLoading] = useState(() => Boolean(characterId));
  const [error, setError] = useState<string | null>(null);
  const [isFallbackMode, setIsFallbackMode] = useState(() => !characterId);

  const [spellTrees, setSpellTrees] = useState<SpellTree[]>(() => cachedSpellTrees || MOCK_SPELL_TREES);
  const [spells, setSpells] = useState<SpellNode[]>(() => (!characterId ? MOCK_SPELLS : []));
  const [characterSpells, setCharacterSpells] = useState<CharacterSpell[]>([]);
  const [character, setCharacter] = useState<SpellTreeCharacter | null>(() => (!characterId ? MOCK_CHARACTER : null));

  // Fallback mock states (for interactivity in offline mode)
  const [mockUnlockedKeys, setMockUnlockedKeys] = useState<Set<string>>(new Set(['blood_bolt']));
  const [mockXp, setMockXp] = useState<number>(1000);

  // Bumped whenever learned spells change elsewhere (GM panel or realtime) to force a refetch
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!characterId) return;

    const bump = () => setReloadToken(t => t + 1);

    const handleSpellsUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ characterId?: string }>).detail;
      if (!detail?.characterId || detail.characterId === characterId) bump();
    };
    window.addEventListener('dnd:spells-updated', handleSpellsUpdated);

    const channel = supabase
      .channel(`spell-tree-character-spells-${characterId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'character_spells',
          filter: `character_id=eq.${characterId}`,
        },
        bump
      )
      .subscribe();

    return () => {
      window.removeEventListener('dnd:spells-updated', handleSpellsUpdated);
      supabase.removeChannel(channel);
    };
  }, [characterId]);

  useEffect(() => {
    let isCancelled = false;

    if (!characterId) {
      queueMicrotask(() => {
        if (isCancelled) return;
        setLoading(false);
        setError(null);
        setIsFallbackMode(true);
        setCharacterSpells([]);
        setCharacter(MOCK_CHARACTER);
        setSpells(MOCK_SPELLS);
        setSpellTrees(cachedSpellTrees || MOCK_SPELL_TREES);
      });
      return () => {
        isCancelled = true;
      };
    }

    const loadData = async () => {
      setLoading(true);
      setError(null);
      try {
        const [treesData, charRes, charSpellsRes] = await Promise.all([
          fetchSpellTrees(),
          supabase
            .from('characters')
            .select('*, subclass:subclass_definitions(*, category:class_categories(*)), race:race_definitions(*)')
            .eq('id', characterId)
            .single(),
          supabase
            .from('character_spells')
            .select('*, spell:spells(*)')
            .eq('character_id', characterId)
        ]);

        if (isCancelled) return;
        if (charRes.error) throw charRes.error;
        if (charSpellsRes.error) throw charSpellsRes.error;

        const charData = charRes.data as unknown as SpellTreeCharacter;
        const targetTreeIds = getMatchingTreeIds(charData, treesData);
        const scopedSpells = targetTreeIds.length > 0
          ? await fetchSpellsForTrees(targetTreeIds)
          : [];

        if (isCancelled) return;

        setCharacter(charData);
        setSpellTrees(treesData);
        setCharacterSpells(charSpellsRes.data || []);
        setSpells(scopedSpells);
        setIsFallbackMode(false);
      } catch (err: unknown) {
        if (isCancelled) return;
        const errMsg = err instanceof Error ? err.message : String(err);
        if (errMsg.includes('relation not found') || errMsg.includes('schema cache')) {
          console.warn('Database error (relation/schema cache), falling back to mock data:', err);
        } else {
          console.warn('Supabase fetch failed, falling back to mock data:', err);
        }
        setIsFallbackMode(true);
        setSpellTrees(MOCK_SPELL_TREES);
        setSpells(MOCK_SPELLS);
        setCharacter(MOCK_CHARACTER);
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    };

    loadData();

    return () => {
      isCancelled = true;
    };
  }, [characterId, reloadToken]);

  // Compute effective character and unlocked spells depending on mode
  const effectiveCharacter = useMemo(() => {
    if (!isFallbackMode) return character;
    return {
      ...MOCK_CHARACTER,
      xp_available: mockXp
    };
  }, [isFallbackMode, character, mockXp]);

  const effectiveCharacterSpells = useMemo(() => {
    if (!isFallbackMode) return characterSpells;
    return Array.from(mockUnlockedKeys).map(key => {
      const def = MOCK_SPELLS.find(s => s.spell_key === key);
      return {
        id: `char-spell-${key}`,
        character_id: characterId || 'mock-character-id',
        spell_id: def?.id || '',
        unlocked: true,
        spell: def
      } as CharacterSpell;
    });
  }, [isFallbackMode, characterSpells, mockUnlockedKeys, characterId]);

  // Extract unlocked spell keys for easy lookup
  const unlockedSpellKeys = useMemo(() => {
    const keys = new Set<string>();
    effectiveCharacterSpells.forEach(cs => {
      if (cs.unlocked) {
        if (cs.spell?.spell_key) {
          keys.add(cs.spell.spell_key);
        } else {
          const def = spells.find(d => d.id === cs.spell_id);
          if (def) keys.add(def.spell_key);
        }
      }
    });
    return keys;
  }, [effectiveCharacterSpells, spells]);

  // Filter spell trees based on character's details
  const visibleTrees = useMemo(() => {
    if (!effectiveCharacter) return [];
    const targetTreeIds = new Set(getMatchingTreeIds(effectiveCharacter, spellTrees, isFallbackMode));
    return spellTrees.filter(tree => targetTreeIds.has(tree.id));
  }, [spellTrees, effectiveCharacter, isFallbackMode]);

  // Filter out spells that are not linked to the visible spell trees
  const visibleSpells = useMemo(() => {
    const visibleTreeIds = new Set(visibleTrees.map(t => t.id));
    return spells.filter(spell => visibleTreeIds.has(spell.spell_tree_id));
  }, [spells, visibleTrees]);

  // Determine the status of a specific spell node
  const getSpellStatus = useCallback((spell: SpellNode) => {
    // Structural nodes (class/subclass) are always considered unlocked
    if (spell.id.startsWith('class-') || spell.id.startsWith('subclass-')) {
      return 'unlocked';
    }

    if (unlockedSpellKeys.has(spell.spell_key)) {
      return 'unlocked';
    }

    // Level prerequisite check
    const level = effectiveCharacter?.level ?? 1;
    const levelPrereq = (spell as SpellNode & { level_prerequisite?: number }).level_prerequisite ?? spell.min_level ?? 0;
    if (level < levelPrereq) {
      return 'locked';
    }

    // Prerequisites check
    if (spell.prerequisites && spell.prerequisites.length > 0) {
      const allPrereqsMet = spell.prerequisites.every(prereqKey => unlockedSpellKeys.has(prereqKey));
      if (!allPrereqsMet) {
        return 'locked';
      }
    }

    // XP check
    const xpAvailable = effectiveCharacter?.xp_available ?? 0;
    if (xpAvailable < spell.xp_cost) {
      return 'locked';
    }

    return 'unlockable';
  }, [unlockedSpellKeys, effectiveCharacter]);

  // Unlocking mechanism
  const unlockSpell = useCallback(async (spell: SpellNode) => {
    if (!effectiveCharacter) return;
    const status = getSpellStatus(spell);
    if (status !== 'unlockable') return;

    if (isFallbackMode) {
      setMockUnlockedKeys(prev => {
        const next = new Set(prev);
        next.add(spell.spell_key);
        return next;
      });
      setMockXp(prev => prev - spell.xp_cost);
    } else {
      try {
        const { error: rpcError } = await supabase.rpc('unlock_spell', {
          char_id: effectiveCharacter.id,
          spell_val_id: spell.id,
          xp_val_cost: spell.xp_cost
        });

        if (rpcError) throw rpcError;

        // Update local React state immediately to trigger re-renders
        const newXp = effectiveCharacter.xp_available - spell.xp_cost;
        setCharacter((prev) => prev ? { ...prev, xp_available: newXp } : null);
        setCharacterSpells(prev => [
          ...prev,
          {
            id: `char-spell-${spell.spell_key}`,
            character_id: effectiveCharacter.id,
            spell_id: spell.id,
            unlocked: true,
            spell: spell
          }
        ]);
      } catch (err) {
        console.error('Failed to unlock spell:', err);
        arcaneToast.error('Failed to unlock spell. Please try again.');
      }
    }
  }, [effectiveCharacter, getSpellStatus, isFallbackMode]);

  // Node click handler for React Flow integration
  const onNodeClick = useCallback((_event: React.MouseEvent, node: Node) => {
    const data = node.data as { spell?: SpellNode; isDimmed?: boolean } | undefined;
    if (data?.isDimmed) return; // Prevent interaction with dimmed trees
    if (data && data.spell) {
      unlockSpell(data.spell);
    }
  }, [unlockSpell]);

  // Generate nodes and edges for React Flow
  const nodes = useMemo<Node[]>(() => {
    if (!effectiveCharacter) return [];

    const classCategoryKey = effectiveCharacter.subclass?.category?.key;
    const subclassKey = effectiveCharacter.subclass?.key;

    const activeSubclasses = SUBCLASSES.filter(sub => {
      if (sub.category_key !== classCategoryKey) return false;
      if (subclassKey) return sub.key === subclassKey;
      return false;
    });

    const classNodes: Node[] = CLASS_CATEGORIES.filter(c => c.key === classCategoryKey).map((cls) => ({
      id: `class-${cls.key}`,
      type: 'spellNode',
      position: { x: 0, y: 0 },
      data: {
        spell: {
          id: `class-${cls.key}`,
          spell_key: `class_${cls.key}`,
          name_en: cls.name_en,
          name_tr: cls.name_tr,
          icon: '👑',
          branch: 'Base',
          tier: 0,
          min_level: 0,
          xp_cost: 0,
          description_en: 'Class Root',
          description_tr: 'Sınıf Kökü',
        },
        status: 'unlocked',
        nodeColor: '#ffd700',
        isDimmed: false,
        isActiveSubclassTree: true,
      },
      sourcePosition: Position.Bottom,
      targetPosition: Position.Top,
    }));

    const subclassNodes: Node[] = activeSubclasses.map((sub) => {
      const sibIdx = activeSubclasses.findIndex(s => s.key === sub.key);
      const subclassX = (sibIdx - (activeSubclasses.length - 1) / 2) * TREE_SPACING;
      const subclassY = SUBCLASS_Y;
      const isCharacterSubclass = sub.key === subclassKey;

      return {
        id: `subclass-${sub.key}`,
        type: 'spellNode',
        position: { x: subclassX, y: subclassY },
        data: {
          spell: {
            id: `subclass-${sub.key}`,
            spell_key: `subclass_${sub.key}`,
            name_en: sub.name_en,
            name_tr: sub.name_tr,
            icon: '⚔️',
            branch: 'Base',
            tier: 0,
            min_level: 0,
            xp_cost: 0,
            description_en: sub.ability_desc_en,
            description_tr: sub.ability_desc_tr,
          },
          status: 'unlocked',
          nodeColor: isCharacterSubclass ? '#ffd700' : '#c0c0c0',
          isDimmed: !isCharacterSubclass,
          isActiveSubclassTree: isCharacterSubclass,
        },
        sourcePosition: Position.Bottom,
        targetPosition: Position.Top,
      };
    });

    const spellNodes: Node[] = [];
    
    // Group visible spells by subclass tree
    const spellsByTree: Record<string, SpellNode[]> = {};
    visibleSpells.forEach(spell => {
      if (!spellsByTree[spell.spell_tree_id]) {
        spellsByTree[spell.spell_tree_id] = [];
      }
      spellsByTree[spell.spell_tree_id].push(spell);
    });
    
    const treeMap = new Map(visibleTrees.map(t => [t.id, t]));
    const subclassIndexMap = new Map(activeSubclasses.map((s, idx) => [s.key, idx]));

    // Calculate coordinates and build React Flow nodes with tree-level caching
    Object.entries(spellsByTree).forEach(([treeId, spellsInTree]) => {
      const relativePositions = getOrCalculateSpellCoordinates(treeId, spellsInTree);
      const tree = treeMap.get(treeId);

      let treeOffsetX = 0;
      let treeOffsetY = 0;
      let treeIsDimmed = false;
      let treeIsActiveSubclass = false;

      if (tree && tree.assignments) {
        const assign = tree.assignments.find(a => a.subclass_key === subclassKey) || 
                       tree.assignments.find(a => a.class_key === classCategoryKey) || 
                       tree.assignments[0];
        if (assign && assign.subclass_key) {
          const sibIdx = subclassIndexMap.get(assign.subclass_key) ?? -1;
          if (sibIdx !== -1) {
            treeOffsetX = (sibIdx - (activeSubclasses.length - 1) / 2) * TREE_SPACING;
            treeOffsetY = SUBCLASS_Y;
          }
          const isCharacterSubclass = assign.subclass_key === subclassKey;
          treeIsDimmed = !isCharacterSubclass;
          treeIsActiveSubclass = isCharacterSubclass;
        } else if (assign && assign.class_key) {
          treeOffsetY = SUBCLASS_Y;
          treeIsDimmed = false;
          treeIsActiveSubclass = true;
        }
      }
      
      spellsInTree.forEach(spell => {
        const status = getSpellStatus(spell);
        const nodeColor = BRANCH_COLORS[spell.branch || 'Base'] || '#3b82f6';
        const relPos = relativePositions[spell.spell_key] || { x: 0, y: 0 };
        
        spellNodes.push({
          id: spell.id,
          type: 'spellNode',
          position: { x: relPos.x + treeOffsetX, y: relPos.y + treeOffsetY },
          data: {
            spell,
            status,
            nodeColor,
            isDimmed: treeIsDimmed,
            isActiveSubclassTree: treeIsActiveSubclass,
          },
          sourcePosition: Position.Bottom,
          targetPosition: Position.Top,
        });
      });
    });

    return [...classNodes, ...subclassNodes, ...spellNodes];
  }, [visibleSpells, getSpellStatus, visibleTrees, effectiveCharacter]);

  const edges = useMemo<Edge[]>(() => {
    if (!effectiveCharacter) return [];
    
    const classCategoryKey = effectiveCharacter.subclass?.category?.key;
    const subclassKey = effectiveCharacter.subclass?.key;
    const activeSubclasses = SUBCLASSES.filter(sub => {
      if (sub.category_key !== classCategoryKey) return false;
      if (subclassKey) return sub.key === subclassKey;
      return false;
    });
    const visibleSpellMap = new Map(visibleSpells.map(s => [s.spell_key, s]));
    const treeMap = new Map(visibleTrees.map(t => [t.id, t]));

    const result: Edge[] = [];

    visibleSpells.forEach(spell => {
      if (spell.prerequisites && spell.prerequisites.length > 0) {
        spell.prerequisites.forEach(prereqKey => {
          const parentSpell = visibleSpellMap.get(prereqKey);
          if (!parentSpell) return;

          const parentStatus = getSpellStatus(parentSpell);
          const childStatus = getSpellStatus(spell);

          let edgeStatus: 'unlocked' | 'partial' | 'locked' = 'locked';
          if (parentStatus === 'unlocked' && childStatus === 'unlocked') {
            edgeStatus = 'unlocked';
          } else if (parentStatus === 'unlocked' && childStatus === 'unlockable') {
            edgeStatus = 'partial';
          }

          const nodeColor = BRANCH_COLORS[spell.branch || 'Base'] || '#3b82f6';

          result.push({
            id: `edge-${parentSpell.id}-${spell.id}`,
            source: parentSpell.id,
            target: spell.id,
            type: 'spellEdge',
            data: {
              status: edgeStatus,
              color: nodeColor,
            },
          });
        });
      }
    });

    const classSubclassEdges: Edge[] = activeSubclasses.map(sub => ({
      id: `edge-class-${sub.category_key}-subclass-${sub.key}`,
      source: `class-${sub.category_key}`,
      target: `subclass-${sub.key}`,
      type: 'spellEdge',
      data: { status: 'unlocked', color: '#ffd700' },
    }));

    const subclassSpellEdges: Edge[] = [];
    visibleSpells.forEach(spell => {
      if (!spell.prerequisites || spell.prerequisites.length === 0) {
        const tree = treeMap.get(spell.spell_tree_id);
        if (tree && tree.assignments) {
          const assign = tree.assignments.find(a => a.subclass_key === subclassKey) || tree.assignments.find(a => a.class_key === classCategoryKey) || tree.assignments[0];
          if (assign) {
            const sourceId = assign.subclass_key 
              ? `subclass-${assign.subclass_key}` 
              : `class-${assign.class_key}`;
            const isDimmed = assign.subclass_key ? assign.subclass_key !== subclassKey : false;
            
            subclassSpellEdges.push({
              id: `edge-${sourceId}-spell-${spell.id}`,
              source: sourceId,
              target: spell.id,
              type: 'spellEdge',
              data: { 
                status: getSpellStatus(spell) === 'unlocked' ? 'unlocked' : 'partial', 
                color: '#c0c0c0',
                isDimmed,
              },
            });
          }
        }
      }
    });

    return [...classSubclassEdges, ...subclassSpellEdges, ...result];
  }, [visibleSpells, visibleTrees, getSpellStatus, effectiveCharacter]);

  const isMock = !characterId || isFallbackMode;

  return {
    loading,
    error,
    nodes,
    edges,
    visibleSpells,
    onNodeClick,
    xp: effectiveCharacter?.xp_available ?? 0,
    unlockedCount: unlockedSpellKeys.size,
    totalSpells: visibleSpells.length,
    totalSkills: visibleSpells.length,
    isFallbackMode,
    isMock,
    character: effectiveCharacter,
    unlockSpell
  };
}
