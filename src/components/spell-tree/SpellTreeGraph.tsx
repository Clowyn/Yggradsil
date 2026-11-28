import { useState, useMemo, useCallback } from 'react';
import {
  ReactFlow,
  Controls,
  MiniMap,
  Background,
  ReactFlowProvider,
  useReactFlow,
  type Node,
  type Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, Users, BookOpen, Filter, AlertTriangle } from 'lucide-react';
import { useCampaign } from '../../contexts/CampaignContext';
import { useSpellTree, BRANCH_COLORS } from '../../hooks/useSpellTree';
import { SpellNode } from './SpellNode';
import { SpellEdge } from './SpellEdge';
import { useAuth } from '../../contexts/AuthContext';
import { type SpellNode as SpellNodeType } from '../../lib/types';

const nodeTypes = { spellNode: SpellNode };
const edgeTypes = { spellEdge: SpellEdge };
const getMiniMapNodeColor = (node: Node): string => {
  return (node.data?.nodeColor as string) || '#3b82f6';
};

function SpellTreeFlow() {
  const { activeCharacterId, characters, setActiveCharacterId } = useCampaign();
  const { user, isGM, locale } = useAuth();

  const selectableCharacters = useMemo(
    () =>
      isGM
        ? characters
        : characters.filter((c) => Boolean(user?.id) && c.profile_id === user?.id),
    [characters, isGM, user?.id]
  );
  const selectedCharacterValue = selectableCharacters.some((c) => c.id === activeCharacterId)
    ? (activeCharacterId ?? '')
    : (selectableCharacters[0]?.id ?? '');

  const {
    nodes,
    edges,
    visibleSpells,
    onNodeClick,
    xp,
    unlockedCount,
    totalSpells,
    isMock,
    character,
  } = useSpellTree(activeCharacterId);

  const { setCenter, getZoom } = useReactFlow();
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [activeBranchFilter, setActiveBranchFilter] = useState<string | null>(null);
  const [isFilterMinimized, setIsFilterMinimized] = useState(false);

  const spellById = useMemo(() => new Map(visibleSpells.map(s => [s.id, s])), [visibleSpells]);
  const spellByKey = useMemo(() => new Map(visibleSpells.map(s => [s.spell_key, s])), [visibleSpells]);
  const childrenMap = useMemo(() => {
    const map = new Map<string, SpellNodeType[]>();
    visibleSpells.forEach(s => {
      if (s.prerequisites) {
        s.prerequisites.forEach(pKey => {
          const list = map.get(pKey);
          if (list) list.push(s);
          else map.set(pKey, [s]);
        });
      }
    });
    return map;
  }, [visibleSpells]);

  // Ancestors & descendants calculation for selection path focus (O(V+E) indexed graph walk)
  const getActivePathIds = useCallback((selectedId: string): Set<string> => {
    const activeIds = new Set<string>();
    activeIds.add(selectedId);

    const selectedSpell = spellById.get(selectedId);
    if (!selectedSpell) return activeIds;

    // Recursively add ancestors
    const addAncestors = (spellKey: string) => {
      const spell = spellByKey.get(spellKey);
      if (!spell || activeIds.has(spell.id)) return;
      activeIds.add(spell.id);
      if (spell.prerequisites) {
        spell.prerequisites.forEach(preKey => addAncestors(preKey));
      }
    };

    if (selectedSpell.prerequisites) {
      selectedSpell.prerequisites.forEach(preKey => addAncestors(preKey));
    }

    // Recursively add descendants using childrenMap
    const addDescendants = (spellKey: string) => {
      const children = childrenMap.get(spellKey);
      if (!children) return;
      children.forEach(child => {
        if (!activeIds.has(child.id)) {
          activeIds.add(child.id);
          addDescendants(child.spell_key);
        }
      });
    };

    addDescendants(selectedSpell.spell_key);

    return activeIds;
  }, [spellById, spellByKey, childrenMap]);

  const activePathIds = useMemo(() => {
    if (!selectedNodeId) return null;
    return getActivePathIds(selectedNodeId);
  }, [selectedNodeId, getActivePathIds]);

  // Adjust nodes opacity based on selected path and school filter (pure compositor opacity without GPU filter passes)
  const processedNodes = useMemo<Node[]>(() => {
    const filterLower = activeBranchFilter?.toLowerCase();

    return nodes.map(node => {
      let opacity = node.data?.isDimmed ? 0.35 : 1.0;

      if (activePathIds) {
        if (activePathIds.has(node.id)) {
          opacity = node.data?.isDimmed ? 0.35 : 1.0;
        } else {
          opacity = 0.15;
        }
      }

      if (filterLower) {
        const spell = node.data?.spell as SpellNodeType | undefined;
        if (spell && spell.branch && spell.branch.toLowerCase() !== filterLower) {
          opacity = 0.15;
        }
      }

      if (opacity === 1.0 && !node.style?.opacity) {
        return node;
      }

      const isDimmedByFilterOrPath = Boolean(node.data?.isDimmed || opacity < 0.5);

      return {
        ...node,
        data:
          isDimmedByFilterOrPath !== Boolean(node.data?.isDimmed) || node.data?.styleOpacity !== opacity
            ? { ...node.data, isDimmed: isDimmedByFilterOrPath, styleOpacity: opacity }
            : node.data,
        style: {
          ...node.style,
          opacity,
          pointerEvents: isDimmedByFilterOrPath ? 'none' : undefined,
        },
      };
    });
  }, [nodes, activePathIds, activeBranchFilter]);

  // Adjust edges opacity based on selected path and branch filter with O(1) Map lookups
  const processedEdges = useMemo<Edge[]>(() => {
    const nodeMap = new Map(nodes.map(n => [n.id, n]));
    const filterLower = activeBranchFilter?.toLowerCase();

    return edges.map(edge => {
      let opacity = 1.0;
      
      const sourceNode = nodeMap.get(edge.source);
      const targetNode = nodeMap.get(edge.target);
      const isSourceDimmed = Boolean(sourceNode?.data?.isDimmed);
      const isTargetDimmed = Boolean(targetNode?.data?.isDimmed);
      const isDimmed = isSourceDimmed || isTargetDimmed;

      if (isDimmed) {
        opacity = 0.15;
      }

      if (activePathIds) {
        if (activePathIds.has(edge.source) && activePathIds.has(edge.target)) {
          opacity = isDimmed ? 0.15 : 1.0;
        } else {
          opacity = 0.15;
        }
      }

      if (filterLower) {
        const sourceSpell = sourceNode?.data?.spell as SpellNodeType | undefined;
        const targetSpell = targetNode?.data?.spell as SpellNodeType | undefined;

        const sourceMatches = sourceSpell?.branch && sourceSpell.branch.toLowerCase() === filterLower;
        const targetMatches = targetSpell?.branch && targetSpell.branch.toLowerCase() === filterLower;

        if (!sourceMatches || !targetMatches) {
          opacity = 0.15;
        }
      }

      const isDimmedEdge = isDimmed || opacity < 0.5;

      return {
        ...edge,
        data: {
          ...edge.data,
          isDimmed: isDimmedEdge,
        },
        style: {
          ...edge.style,
          opacity,
          transition: 'opacity 0.25s ease',
        },
      };
    });
  }, [edges, nodes, activePathIds, activeBranchFilter]);

  const handleNodeClick = useCallback(
    (event: React.MouseEvent, node: Node) => {
      const styleOpacity = typeof node.style?.opacity === 'number' ? node.style.opacity : 1;
      if (node.data?.isDimmed || styleOpacity < 0.5) return; // Prevent clicks on dimmed nodes
      onNodeClick(event, node);
      setSelectedNodeId(node.id);

      // Center the viewport on selected node
      const zoom = getZoom();
      setCenter(node.position.x + 55, node.position.y + 55, {
        zoom: Math.max(zoom, 1.2),
        duration: 800,
      });
    },
    [onNodeClick, setCenter, getZoom]
  );

  const handlePaneClick = useCallback(() => {
    setSelectedNodeId(null);
  }, []);

  const uniqueBranches = useMemo(() => {
    const branches = new Set<string>();
    visibleSpells.forEach(s => {
      if (s.branch) branches.add(s.branch);
    });
    return Array.from(branches);
  }, [visibleSpells]);

  return (
    <div className="relative w-full h-full bg-abyss rounded-2xl overflow-hidden border border-amber-900/35 shadow-2xl">
      {/* Fallback offline indicator */}
      <AnimatePresence>
        {isMock && (
          <motion.div
            initial={{ opacity: 0, y: -50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -50 }}
            className="absolute top-2 left-1/2 -translate-x-1/2 z-50 bg-amber-500/10 border border-amber-500/30 text-amber-400 px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 shadow-2xl backdrop-blur-md"
          >
            <AlertTriangle size={14} />
            <span>
              {locale === 'tr'
                ? '[Çevrimdışı Demo Modu — Veritabanı Kullanılamıyor]'
                : '[Offline Demo Mode — Database Unavailable]'}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Unified Spell Grimoire HUD Bar */}
      <motion.div
        className="absolute top-4 left-4 right-4 z-10 flex flex-col md:flex-row md:items-center justify-between gap-3 pointer-events-none"
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
      >
        {/* Left: Title block */}
        <div className="arcane-glass px-4 py-2.5 border border-amber-900/35 flex items-center gap-3 pointer-events-auto bg-[#0e1017]/90 backdrop-blur-md self-start shadow-xl rounded-2xl">
          <div className="p-1.5 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-900/40">
            <BookOpen className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-cinzel font-bold text-amber-100 tracking-wide flex items-center gap-2">
              <span>{locale === 'tr' ? 'BÜYÜ KİTABI' : 'SPELL GRIMOIRE'}</span>
              <span className="text-[10px] font-cinzel px-2 py-0.5 rounded-full bg-amber-950/40 text-amber-300 border border-amber-900/40">
                ARCANA
              </span>
            </h2>
            <p className="text-[10px] text-amber-200/60 font-cinzel tracking-wider uppercase">
              {locale === 'tr' ? 'Kadim Büyüler ve Dallar' : 'Ancient Magic & Rune Branches'}
            </p>
          </div>
        </div>

        {/* Right: XP Display & Progress Panel */}
        <div className="arcane-glass px-4 py-2.5 border border-amber-900/35 min-w-[220px] pointer-events-auto bg-[#0e1017]/90 backdrop-blur-md self-end md:self-auto shadow-xl rounded-2xl">
          {(isGM || selectableCharacters.length > 1) && selectableCharacters.length > 0 ? (
            <div className="flex items-center gap-2 mb-1.5 bg-black/40 rounded-xl px-2.5 py-1 border border-amber-900/30">
              <Users size={12} className="text-amber-400 shrink-0" />
              <div className="flex flex-col flex-1 min-w-0">
                <select
                  data-testid="spell-tree-character-selector"
                  value={selectedCharacterValue}
                  onChange={(e) => setActiveCharacterId(e.target.value)}
                  className="bg-transparent text-[11px] text-amber-200 font-cinzel font-bold outline-none cursor-pointer w-full truncate border-none p-0"
                >
                  {selectableCharacters.map((char) => (
                    <option key={char.id} value={char.id} className="bg-[#0e1017] text-amber-100">
                      {char.name} (#{char.id.slice(0, 4)} · {char.subclass?.name_tr || char.subclass?.name_en || char.subclass?.key || 'Temel'})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : character ? (
            <div className="flex items-center gap-1.5 mb-1 text-[11px] font-cinzel text-amber-200 font-bold">
              <Users size={12} className="text-amber-400" />
              <span>{character.name}</span>
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1 text-[10px] font-cinzel text-amber-200/70 uppercase">
              <Sparkles className="w-3 h-3 text-amber-400" />
              <span>{locale === 'tr' ? 'Kullanılabilir XP' : 'Available XP'}</span>
            </div>
            <div className="text-sm font-bold font-cinzel text-amber-300">
              {xp.toLocaleString()} XP
            </div>
          </div>

          <div className="flex items-center justify-between text-[10px] font-cinzel text-amber-200/60 mt-1">
            <span>
              {locale === 'tr'
                ? `${unlockedCount} / ${totalSpells} büyü açıldı`
                : `${unlockedCount} / ${totalSpells} unlocked`}
            </span>
            <span className="text-emerald-400 font-semibold">
              {totalSpells > 0 ? Math.round((unlockedCount / totalSpells) * 100) : 0}%
            </span>
          </div>

          <div className="mt-1 w-full h-1.5 rounded-full bg-black/60 overflow-hidden border border-amber-950/40">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-amber-600 via-amber-500 to-amber-300 shadow-[0_0_6px_#f59e0b]"
              initial={{ width: 0 }}
              animate={{ width: `${totalSpells > 0 ? (unlockedCount / totalSpells) * 100 : 0}%` }}
              transition={{ duration: 0.8, ease: 'easeOut' }}
            />
          </div>
        </div>
      </motion.div>

      {/* Branch filters overlay */}
      <motion.div
        layout
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          layout: { duration: 0.3, type: "spring", stiffness: 200, damping: 25 },
          opacity: { duration: 0.2 }
        }}
        className={`absolute bottom-4 left-4 z-10 rounded-xl border backdrop-blur-xl shadow-2xl transition-colors duration-300 ${
          isFilterMinimized
            ? "p-2 bg-gradient-to-br from-white/10 via-white/[0.03] to-transparent border-gold/30 cursor-pointer hover:border-gold/60"
            : "p-3 bg-gradient-to-br from-white/12 via-white/[0.04] to-transparent border-white/10 w-[250px] sm:w-[290px] max-w-[calc(100vw-88px)] shadow-[inset_0_1px_1px_rgba(255,255,255,0.15)]"
        }`}
        onClick={() => {
          if (isFilterMinimized) setIsFilterMinimized(false);
        }}
      >
        {isFilterMinimized ? (
          /* COLLAPSED PILL STATE */
          <div className="flex items-center justify-center gap-1.5 relative group">
            <div className="relative">
              <Filter 
                size={14} 
                className={`transition-colors duration-300 ${
                  activeBranchFilter ? "text-gold animate-pulse" : "text-gray-400"
                }`} 
              />
              {activeBranchFilter && (
                <span 
                  className="absolute -top-1 -right-1 w-2 h-2 rounded-full border border-black" 
                  style={{ backgroundColor: BRANCH_COLORS[activeBranchFilter] || "#3b82f6" }}
                />
              )}
            </div>
            <span className="text-[10px] font-cinzel font-bold text-gold uppercase tracking-wider select-none">
              {activeBranchFilter ? activeBranchFilter : (locale === 'tr' ? 'Süzgeç' : 'Filters')}
            </span>
            
            {/* Tooltip on Hover */}
            <div className="absolute left-full ml-2 px-2 py-1 bg-void/95 border border-gold/20 text-gold text-[9px] font-cinzel rounded opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap shadow-xl">
              {locale === 'tr' ? 'Süzgeçleri Aç' : 'Expand Filters'}
            </div>
          </div>
        ) : (
          /* EXPANDED PANEL STATE */
          <div className="flex flex-col gap-2">
            {/* Header with toggle */}
            <div className="flex items-center justify-between w-full pb-1.5 border-b border-white/5">
              <div className="text-[10px] text-gold font-cinzel font-semibold uppercase tracking-widest flex items-center gap-1">
                <Filter size={10} className="text-gold" />
                <span>{locale === 'tr' ? 'Dala Göre Süz' : 'Filter by Branch'}</span>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation(); // Avoid triggering parent expand onClick
                  setIsFilterMinimized(true);
                }}
                className="text-gray-500 hover:text-gold hover:bg-white/5 p-0.5 rounded transition-all cursor-pointer"
                title={locale === 'tr' ? 'Paneli Küçült' : 'Minimize Panel'}
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
                </svg>
              </button>
            </div>

            {/* Button Grid */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {/* 'All' Button */}
              <button
                onClick={() => setActiveBranchFilter(null)}
                className={`px-2.5 py-1 rounded text-[10px] font-cinzel font-bold uppercase transition-all duration-200 border cursor-pointer ${
                  activeBranchFilter === null
                    ? 'bg-gold/15 text-gold border-gold/40 shadow-[0_0_8px_rgba(255,215,0,0.2)]'
                    : 'bg-black/30 text-gray-400 border-white/5 hover:bg-white/5 hover:text-gray-200'
                }`}
              >
                {locale === 'tr' ? 'Tümü' : 'All'}
              </button>

              {/* Dynamic Branch Buttons */}
              {uniqueBranches.map(branch => {
                const color = BRANCH_COLORS[branch] || '#3b82f6';
                const isActive = activeBranchFilter === branch;
                return (
                  <button
                    key={branch}
                    onClick={() => setActiveBranchFilter(branch)}
                    className="px-2.5 py-1 rounded text-[10px] font-cinzel font-bold uppercase transition-all duration-300 border flex items-center gap-1 cursor-pointer"
                    style={{
                      backgroundColor: isActive ? `${color}18` : 'rgba(0,0,0,0.3)',
                      color: isActive ? '#ffffff' : '#9ca3af',
                      borderColor: isActive ? `${color}80` : 'rgba(255,255,255,0.05)',
                      boxShadow: isActive ? `0 0 10px -1px ${color}50` : 'none',
                    }}
                  >
                    {isActive && (
                      <span 
                        className="w-1.5 h-1.5 rounded-full animate-pulse" 
                        style={{ backgroundColor: color }}
                      />
                    )}
                    <span style={{ color: isActive ? color : undefined }}>
                      {branch}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </motion.div>


      {/* React Flow Component */}
      <ReactFlow
        nodes={processedNodes}
        edges={processedEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={handleNodeClick}
        onPaneClick={handlePaneClick}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        onlyRenderVisibleElements={true}
        fitView
        fitViewOptions={{ padding: 0.3 }}
        minZoom={0.2}
        maxZoom={2}
        proOptions={{ hideAttribution: true }}
        className="bg-abyss"
      >
        <Background color="#160826" gap={40} size={1} />
        <Controls showInteractive={false} className="!bottom-4 !right-4" />
        <MiniMap
          nodeColor={getMiniMapNodeColor}
          maskColor="rgba(10, 10, 15, 0.85)"
          className="!bottom-[80px] !right-4 hidden sm:block"
        />
      </ReactFlow>
    </div>
  );
}

export function SpellTreeGraph() {
  return (
    <ReactFlowProvider>
      <SpellTreeFlow />
    </ReactFlowProvider>
  );
}
