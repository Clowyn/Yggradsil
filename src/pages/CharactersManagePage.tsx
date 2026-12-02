import { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Users,
  UserPlus,
  RefreshCw,
  Search,
  Trash2,
  Edit3,
  Check,
  X,
  Shield,
  Sparkles,
  Crown,
  Flame,
  Calendar,
  AlertTriangle,
  Loader2,
  CheckSquare,
  Square,
  ExternalLink,
  Compass,
  SlidersHorizontal,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useCampaign } from '../contexts/CampaignContext';
import type { Character } from '../lib/types';
import { arcaneToast } from '../lib/toast';
import { playSound } from '../lib/audio';

type ManagedCharacter = Character & {
  campaign?: { id: string; name: string } | null;
};

type ScopeTab = 'mine' | 'all';
type SortOption = 'newest' | 'name' | 'level_desc' | 'xp_desc';

const CASCADE_CHILD_TABLES = [
  'character_stats',
  'character_skills',
  'character_spells',
  'inventory_items',
  'map_tokens',
  'xp_ledger',
] as const;

function getCharacterInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function CharactersManagePage() {
  const { user, profile, isGM, locale } = useAuth();
  const {
    campaign,
    activeCharacterId,
    setActiveCharacterId,
    refreshCharacters,
    removeCharactersLocally,
    updateCharacterLocally,
  } = useCampaign();
  const navigate = useNavigate();
  const isTr = locale === 'tr';
  const userId = user?.id ?? null;

  const [managedCharacters, setManagedCharacters] = useState<ManagedCharacter[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [scope, setScope] = useState<ScopeTab>('mine');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [isSavingRename, setIsSavingRename] = useState(false);

  const [pendingDeleteChars, setPendingDeleteChars] = useState<ManagedCharacter[]>([]);
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchRoster = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!userId) {
        setManagedCharacters([]);
        setLoading(false);
        return;
      }

      if (opts?.silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setFetchError(null);

      try {
        let query = supabase
          .from('characters')
          .select(
            `
            *,
            race:race_definitions(id, name, key),
            subclass:subclass_definitions(id, name_en, name_tr, key),
            profile:profiles(id, username, role, avatar_url),
            campaign:campaigns(id, name)
          `
          )
          .order('created_at', { ascending: false });

        // Strict per-account isolation for non-GM players
        if (!isGM) {
          query = query.eq('profile_id', userId);
        }

        const { data, error } = await query;
        if (error) throw error;

        const rows = (data as unknown as ManagedCharacter[]) || [];
        const safeRows = isGM ? rows : rows.filter((c) => c.profile_id === userId);
        setManagedCharacters(safeRows);
      } catch (err: unknown) {
        console.error('Error loading managed characters:', err);
        setFetchError(
          err instanceof Error
            ? err.message
            : isTr
              ? 'Karakterler yüklenirken bir hata oluştu.'
              : 'Failed to load characters.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [userId, isGM, isTr]
  );

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      if (!userId) {
        if (!cancelled) {
          setManagedCharacters([]);
          setLoading(false);
        }
        return;
      }

      try {
        let query = supabase
          .from('characters')
          .select(
            `
            *,
            race:race_definitions(id, name, key),
            subclass:subclass_definitions(id, name_en, name_tr, key),
            profile:profiles(id, username, role, avatar_url),
            campaign:campaigns(id, name)
          `
          )
          .order('created_at', { ascending: false });

        if (!isGM) {
          query = query.eq('profile_id', userId);
        }

        const { data, error } = await query;
        if (cancelled) return;
        if (error) throw error;

        const rows = (data as unknown as ManagedCharacter[]) || [];
        const safeRows = isGM ? rows : rows.filter((c) => c.profile_id === userId);
        setManagedCharacters(safeRows);
        setFetchError(null);
      } catch (err: unknown) {
        if (cancelled) return;
        console.error('Error loading managed characters:', err);
        setFetchError(
          err instanceof Error
            ? err.message
            : isTr
              ? 'Karakterler yüklenirken bir hata oluştu.'
              : 'Failed to load characters.'
        );
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [userId, isGM, isTr]);

  const myCharacters = useMemo(
    () => (userId ? managedCharacters.filter((c) => c.profile_id === userId) : []),
    [managedCharacters, userId]
  );

  const effectiveScope: ScopeTab = isGM ? scope : 'mine';

  const scopedCharacters = useMemo(
    () => (effectiveScope === 'mine' ? myCharacters : managedCharacters),
    [effectiveScope, myCharacters, managedCharacters]
  );

  const filteredCharacters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? scopedCharacters.filter((c) => {
          const haystacks = [
            c.name,
            c.race?.name,
            c.subclass?.name_tr,
            c.subclass?.name_en,
            c.profile?.username,
            c.campaign?.name,
          ];
          return haystacks.some((val) => val && val.toLowerCase().includes(q));
        })
      : [...scopedCharacters];

    list.sort((a, b) => {
      switch (sortBy) {
        case 'name':
          return a.name.localeCompare(b.name, isTr ? 'tr' : 'en');
        case 'level_desc':
          if (b.level !== a.level) return b.level - a.level;
          return (b.xp_total ?? 0) - (a.xp_total ?? 0);
        case 'xp_desc':
          if ((b.xp_total ?? 0) !== (a.xp_total ?? 0)) return (b.xp_total ?? 0) - (a.xp_total ?? 0);
          return b.level - a.level;
        case 'newest':
        default: {
          const aTime = a.created_at ? new Date(a.created_at).getTime() : 0;
          const bTime = b.created_at ? new Date(b.created_at).getTime() : 0;
          return bTime - aTime;
        }
      }
    });

    return list;
  }, [scopedCharacters, searchQuery, sortBy, isTr]);

  const activeCharacter = useMemo(
    () => managedCharacters.find((c) => c.id === activeCharacterId) ?? null,
    [managedCharacters, activeCharacterId]
  );

  const allFilteredSelected =
    filteredCharacters.length > 0 && filteredCharacters.every((c) => selectedIds.has(c.id));

  const nonActiveFilteredCount = useMemo(
    () => filteredCharacters.filter((c) => c.id !== activeCharacterId).length,
    [filteredCharacters, activeCharacterId]
  );

  const handleScopeChange = (nextScope: ScopeTab) => {
    playSound('paper_flip');
    setScope(nextScope);
    setSelectedIds(new Set());
    setEditingId(null);
  };

  const handleToggleSelect = (charId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(charId)) {
        next.delete(charId);
      } else {
        next.add(charId);
      }
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    playSound('lock_click');
    if (allFilteredSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const c of filteredCharacters) {
          next.delete(c.id);
        }
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const c of filteredCharacters) {
          next.add(c.id);
        }
        return next;
      });
    }
  };

  const handleSelectNonActive = () => {
    playSound('lock_click');
    const next = new Set<string>();
    for (const c of filteredCharacters) {
      if (c.id !== activeCharacterId) {
        next.add(c.id);
      }
    }
    setSelectedIds(next);
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
  };

  const handleRefresh = async () => {
    playSound('paper_flip');
    await Promise.all([fetchRoster({ silent: true }), refreshCharacters()]);
  };

  const canActivateCharacter = (char: ManagedCharacter): boolean => {
    if (!campaign?.id || !char.campaign_id) return true;
    return char.campaign_id === campaign.id;
  };

  const handleActivate = (char: ManagedCharacter) => {
    if (!canActivateCharacter(char)) return;
    playSound('lock_click');
    setActiveCharacterId(char.id);
    arcaneToast.success(
      isTr
        ? `${char.name} aktif kahraman olarak seçildi.`
        : `${char.name} is now your active hero.`
    );
  };

  const handleOpenSheet = (char: ManagedCharacter) => {
    playSound('lock_click');
    if (canActivateCharacter(char)) {
      setActiveCharacterId(char.id);
    }
    navigate('/character');
  };

  const startRename = (char: ManagedCharacter) => {
    setEditingId(char.id);
    setEditingName(char.name);
  };

  const cancelRename = () => {
    setEditingId(null);
    setEditingName('');
  };

  const saveRename = async (char: ManagedCharacter) => {
    const trimmed = editingName.trim();
    if (!trimmed) {
      arcaneToast.warning(isTr ? 'Karakter adı boş olamaz.' : 'Character name cannot be empty.');
      return;
    }
    if (trimmed === char.name) {
      cancelRename();
      return;
    }

    setIsSavingRename(true);
    try {
      const nowIso = new Date().toISOString();
      let updateQuery = supabase
        .from('characters')
        .update({ name: trimmed, updated_at: nowIso })
        .eq('id', char.id);

      if (!isGM && userId) {
        updateQuery = updateQuery.eq('profile_id', userId);
      }

      const { error: updateErr } = await updateQuery;
      if (updateErr) throw updateErr;

      // Best-effort sync of map token label
      try {
        await supabase
          .from('map_tokens')
          .update({ label: trimmed, updated_at: nowIso })
          .eq('character_id', char.id);
      } catch {
        // Ignore if token doesn't exist or map_tokens is unavailable
      }

      setManagedCharacters((prev) =>
        prev.map((c) => (c.id === char.id ? { ...c, name: trimmed, updated_at: nowIso } : c))
      );
      updateCharacterLocally(char.id, { name: trimmed, updated_at: nowIso });
      setEditingId(null);
      setEditingName('');

      playSound('lock_click');
      arcaneToast.success(
        isTr
          ? `Karakter adı "${trimmed}" olarak güncellendi.`
          : `Character renamed to "${trimmed}".`
      );
    } catch (err: unknown) {
      console.error('Error renaming character:', err);
      arcaneToast.error(
        isTr ? 'Karakter adı güncellenemedi.' : 'Failed to rename character.'
      );
    } finally {
      setIsSavingRename(false);
    }
  };

  const requestDeleteSingle = (char: ManagedCharacter) => {
    playSound('paper_flip');
    setPendingDeleteChars([char]);
  };

  const requestDeleteBulk = () => {
    const targets = scopedCharacters.filter((c) => selectedIds.has(c.id));
    if (targets.length === 0) return;
    playSound('paper_flip');
    setPendingDeleteChars(targets);
  };

  const confirmDelete = async () => {
    if (pendingDeleteChars.length === 0) return;
    const ids = pendingDeleteChars.map((c) => c.id);
    setIsDeleting(true);

    try {
      const runDelete = async () => {
        let delQuery = supabase.from('characters').delete().in('id', ids);
        if (!isGM && userId) {
          delQuery = delQuery.eq('profile_id', userId);
        }
        return delQuery;
      };

      let { error: delError } = await runDelete();

      // Fallback if remote schema is missing an ON DELETE CASCADE constraint (Postgres FK 23503)
      if (delError && delError.code === '23503') {
        await Promise.allSettled(
          CASCADE_CHILD_TABLES.map((table) =>
            supabase.from(table).delete().in('character_id', ids)
          )
        );
        const retryRes = await runDelete();
        delError = retryRes.error;
      }

      if (delError) throw delError;

      const idSet = new Set(ids);
      setManagedCharacters((prev) => prev.filter((c) => !idSet.has(c.id)));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of ids) next.delete(id);
        return next;
      });

      removeCharactersLocally(ids);
      setPendingDeleteChars([]);
      playSound('lock_click');

      if (ids.length === 1) {
        const deletedName = pendingDeleteChars[0]?.name ?? '';
        arcaneToast.success(
          isTr
            ? `"${deletedName}" kalıcı olarak silindi.`
            : `"${deletedName}" was permanently deleted.`
        );
      } else {
        arcaneToast.success(
          isTr
            ? `${ids.length} karakter kalıcı olarak silindi.`
            : `${ids.length} characters were permanently deleted.`
        );
      }
    } catch (err: unknown) {
      console.error('Error deleting characters:', err);
      arcaneToast.error(
        isTr
          ? 'Karakter(ler) silinirken bir hata oluştu.'
          : 'Failed to delete character(s).'
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const pendingIncludesForeign = useMemo(
    () => Boolean(isGM && userId && pendingDeleteChars.some((c) => c.profile_id !== userId)),
    [isGM, userId, pendingDeleteChars]
  );

  const formatCreatedDate = (iso?: string) => {
    if (!iso) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleDateString(isTr ? 'tr-TR' : 'en-US', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  };

  return (
    <div className="p-3 sm:p-6 w-full max-w-[1680px] mx-auto space-y-5 sm:space-y-6 pb-28 font-inter">
      {/* ─── Header Banner ───────────────────────────────────────────── */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="double-bezel relative overflow-hidden"
      >
        <div className="double-bezel-core p-4 sm:p-6 lg:p-7 relative overflow-hidden">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 relative z-10">
            <div className="space-y-2 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="wax-seal-badge">
                  <Users size={12} className="text-amber-400" />
                  {isTr ? 'KAHRAMAN ARŞİVİ' : 'HERO ROSTER VAULT'}
                </span>
                {isGM && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-cinzel font-bold uppercase tracking-wider bg-rose-950/50 border border-rose-700/40 text-rose-200">
                    <Crown size={11} className="text-rose-400" />
                    {isTr ? 'GM YETKİSİ' : 'GM CLEARANCE'}
                  </span>
                )}
              </div>

              <h1 className="text-xl sm:text-3xl font-cinzel font-extrabold text-gold-gradient tracking-wide">
                {isTr ? 'KARAKTER YÖNETİMİ' : 'CHARACTER MANAGEMENT'}
              </h1>

              <p className="text-xs sm:text-sm text-stone-300/90 leading-relaxed">
                {isGM
                  ? isTr
                    ? 'Hesabınızda biriken karakter profillerini tek tıkla ayıklayın, aktif kahramanınızı değiştirin veya sefer genelindeki profilleri yönetin.'
                    : 'Clean up accumulated profiles on your account, switch your active hero, or oversee characters across your campaign.'
                  : isTr
                    ? 'Oluşturduğunuz tüm kahramanları buradan görüntüleyin, aktif karakterinizi seçin, adlarını düzenleyin veya kullanmadıklarınızı silin.'
                    : 'View all heroes you have created, switch your active character, rename them, or remove unused profiles.'}
              </p>

              {/* Quick Summary Pills */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-black/50 border border-amber-900/35 text-xs font-cinzel text-amber-200">
                  <Users size={13} className="text-amber-400" />
                  <span>
                    {isTr
                      ? `${scopedCharacters.length} Karakter`
                      : `${scopedCharacters.length} ${scopedCharacters.length === 1 ? 'Hero' : 'Heroes'}`}
                  </span>
                </span>

                {activeCharacter && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs font-cinzel text-amber-200">
                    <Shield size={13} className="text-amber-400" />
                    <span className="text-amber-200/75">{isTr ? 'Aktif:' : 'Active:'}</span>
                    <span className="font-bold text-amber-300">{activeCharacter.name}</span>
                    <span className="text-emerald-400 font-semibold">Lv.{activeCharacter.level}</span>
                  </span>
                )}
              </div>
            </div>

            {/* Header Actions */}
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleRefresh}
                disabled={refreshing || loading}
                className="px-3.5 py-2.5 rounded-xl bg-black/50 hover:bg-amber-500/10 border border-amber-900/40 text-amber-200 text-xs font-cinzel font-bold tracking-wider flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={14} className={refreshing ? 'animate-spin text-amber-400' : 'text-amber-400'} />
                <span>{isTr ? 'YENİLE' : 'REFRESH'}</span>
              </button>

              <Link
                to="/character?tab=create"
                data-testid="characters-create-btn"
                onClick={() => playSound('lock_click')}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-600/30 to-amber-500/20 hover:from-amber-600/45 hover:to-amber-500/35 border border-amber-500/50 text-amber-100 text-xs font-cinzel font-bold tracking-wider flex items-center gap-2 transition-all shadow-[0_0_16px_rgba(245,158,11,0.18)]"
              >
                <UserPlus size={15} className="text-amber-300" />
                <span>{isTr ? 'YENİ KARAKTER' : 'NEW HERO'}</span>
              </Link>
            </div>
          </div>
        </div>
      </motion.div>

      {/* ─── GM Scope Switcher (GM / Admin only) ─────────────────────── */}
      {isGM && (
        <div
          data-testid="characters-scope-tabs"
          className="flex flex-wrap items-center justify-between gap-3 arcane-glass p-2 sm:p-2.5 rounded-2xl border border-amber-900/35"
        >
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="scope-tab-mine"
              onClick={() => handleScopeChange('mine')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-cinzel font-bold tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
                effectiveScope === 'mine'
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-500/45 shadow-[0_0_12px_rgba(245,158,11,0.2)]'
                  : 'text-stone-400 hover:text-amber-200 hover:bg-white/5 border border-transparent'
              }`}
            >
              <Shield size={15} className={effectiveScope === 'mine' ? 'text-amber-400' : 'text-stone-500'} />
              <span>{isTr ? 'Benim Karakterlerim' : 'My Characters'}</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] bg-black/50 border border-amber-900/40 text-amber-300">
                {myCharacters.length}
              </span>
            </button>

            <button
              type="button"
              data-testid="scope-tab-all"
              onClick={() => handleScopeChange('all')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-cinzel font-bold tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
                effectiveScope === 'all'
                  ? 'bg-rose-500/20 text-rose-200 border border-rose-500/45 shadow-[0_0_12px_rgba(244,63,94,0.18)]'
                  : 'text-stone-400 hover:text-amber-200 hover:bg-white/5 border border-transparent'
              }`}
            >
              <Crown size={15} className={effectiveScope === 'all' ? 'text-rose-400' : 'text-stone-500'} />
              <span>{isTr ? 'Tüm Sefer Karakterleri' : 'All Campaign Characters'}</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] bg-black/50 border border-rose-900/40 text-rose-300">
                {managedCharacters.length}
              </span>
            </button>
          </div>

          <p className="text-[11px] text-stone-400 px-2 hidden xl:block">
            {effectiveScope === 'mine'
              ? isTr
                ? `Yalnızca @${profile?.username ?? 'GM'} hesabının oluşturduğu karakterler listeleniyor.`
                : `Showing only characters owned by @${profile?.username ?? 'GM'}.`
              : isTr
                ? 'Tüm oyuncuların ve GM hesabının karakterleri listeleniyor — silerken sahip etiketini kontrol edin.'
                : 'Showing characters across all players — check the owner badge before deleting.'}
          </p>
        </div>
      )}

      {/* ─── Filter, Sort & Selection Toolbar ────────────────────────── */}
      <div className="arcane-glass p-3.5 sm:p-4 rounded-2xl border border-amber-900/30 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
          {/* Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-amber-400/70 pointer-events-none" />
            <input
              type="text"
              data-testid="characters-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isTr
                  ? 'İsim, ırk, sınıf veya oyuncu ara...'
                  : 'Search by name, race, subclass, or owner...'
              }
              className="w-full pl-10 pr-9 py-2 rounded-xl bg-black/55 border border-amber-900/35 focus:border-amber-500/60 focus:outline-none text-xs sm:text-sm text-amber-100 placeholder:text-stone-500 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={isTr ? 'Aramayı temizle' : 'Clear search'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-amber-200 cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Sort Select */}
          <div className="flex items-center gap-2 bg-black/55 border border-amber-900/35 rounded-xl px-3 py-2">
            <SlidersHorizontal size={14} className="text-amber-400/80 shrink-0" />
            <select
              data-testid="characters-sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label={isTr ? 'Sıralama' : 'Sort characters'}
              className="bg-transparent text-xs sm:text-sm text-amber-100 font-cinzel focus:outline-none cursor-pointer"
            >
              <option value="newest" className="bg-[#0e1017] text-amber-100">
                {isTr ? 'En Yeni' : 'Newest First'}
              </option>
              <option value="name" className="bg-[#0e1017] text-amber-100">
                {isTr ? 'İsim (A → Z)' : 'Name (A → Z)'}
              </option>
              <option value="level_desc" className="bg-[#0e1017] text-amber-100">
                {isTr ? 'Seviye (Yüksek → Düşük)' : 'Level (High → Low)'}
              </option>
              <option value="xp_desc" className="bg-[#0e1017] text-amber-100">
                {isTr ? 'XP (Yüksek → Düşük)' : 'XP (High → Low)'}
              </option>
            </select>
          </div>
        </div>

        {/* Multi-Select Helper Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="characters-select-all-btn"
            onClick={handleToggleSelectAll}
            disabled={filteredCharacters.length === 0}
            className="px-3 py-2 rounded-xl bg-black/50 hover:bg-amber-500/10 border border-amber-900/40 text-amber-200 text-xs font-cinzel font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {allFilteredSelected ? (
              <CheckSquare size={14} className="text-amber-400" />
            ) : (
              <Square size={14} className="text-stone-400" />
            )}
            <span>
              {allFilteredSelected
                ? isTr
                  ? 'Seçimi Kaldır'
                  : 'Deselect All'
                : isTr
                  ? 'Tümünü Seç'
                  : 'Select All'}
            </span>
          </button>

          <button
            type="button"
            data-testid="characters-select-non-active-btn"
            onClick={handleSelectNonActive}
            disabled={nonActiveFilteredCount === 0}
            className="px-3 py-2 rounded-xl bg-rose-950/30 hover:bg-rose-900/40 border border-rose-800/45 text-rose-200 text-xs font-cinzel font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Sparkles size={14} className="text-rose-400" />
            <span>
              {isTr
                ? `Aktif Hariç Seç (${nonActiveFilteredCount})`
                : `Select Non-Active (${nonActiveFilteredCount})`}
            </span>
          </button>
        </div>
      </div>

      {/* ─── Sticky / Prominent Bulk Action Bar ──────────────────────── */}
      <AnimatePresence>
        {selectedIds.size > 0 && (
          <motion.div
            data-testid="characters-bulk-bar"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="sticky top-2 z-30 flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[#180c10]/95 backdrop-blur-xl border border-rose-500/45 shadow-[0_8px_30px_rgba(225,29,72,0.2)]"
          >
            <div className="flex items-center gap-2.5 text-xs sm:text-sm font-cinzel text-rose-100">
              <span className="w-7 h-7 rounded-lg bg-rose-500/20 border border-rose-500/40 flex items-center justify-center font-bold text-rose-300">
                {selectedIds.size}
              </span>
              <span className="font-bold">
                {isTr
                  ? `${selectedIds.size} karakter toplu işlem için seçildi`
                  : `${selectedIds.size} ${selectedIds.size === 1 ? 'character' : 'characters'} selected`}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClearSelection}
                className="px-3 py-2 rounded-xl bg-black/50 hover:bg-white/10 border border-stone-700/60 text-stone-300 text-xs font-cinzel font-bold transition-colors cursor-pointer"
              >
                {isTr ? 'Seçimi Temizle' : 'Clear'}
              </button>

              <button
                type="button"
                data-testid="characters-bulk-delete-btn"
                onClick={requestDeleteBulk}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-cinzel font-bold flex items-center gap-1.5 shadow-lg shadow-rose-950/60 transition-all cursor-pointer"
              >
                <Trash2 size={14} />
                <span>
                  {isTr
                    ? `Seçilenleri Sil (${selectedIds.size})`
                    : `Delete Selected (${selectedIds.size})`}
                </span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── Error Banner ────────────────────────────────────────────── */}
      {fetchError && (
        <div className="p-4 rounded-2xl bg-rose-950/40 border border-rose-700/50 text-rose-200 text-xs sm:text-sm flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="text-rose-400 shrink-0" />
            <span>{fetchError}</span>
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            className="px-3 py-1.5 rounded-lg bg-rose-900/50 hover:bg-rose-800/60 text-rose-100 text-xs font-cinzel font-bold cursor-pointer"
          >
            {isTr ? 'Tekrar Dene' : 'Retry'}
          </button>
        </div>
      )}

      {/* ─── Character Roster Grid / Loading / Empty States ──────────── */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="arcane-glass rounded-2xl border border-amber-900/25 p-5 space-y-4 animate-pulse"
            >
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-amber-950/50" />
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-1/2 rounded bg-amber-950/50" />
                  <div className="h-3 w-1/3 rounded bg-stone-800/60" />
                </div>
              </div>
              <div className="h-12 rounded-xl bg-black/40" />
              <div className="flex gap-2">
                <div className="h-8 flex-1 rounded-xl bg-stone-800/50" />
                <div className="h-8 flex-1 rounded-xl bg-stone-800/50" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredCharacters.length === 0 ? (
        <div className="arcane-glass rounded-2xl border border-amber-900/30 p-8 sm:p-12 text-center space-y-4">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <Compass size={30} />
          </div>

          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="text-base sm:text-lg font-cinzel font-bold text-amber-100">
              {searchQuery.trim()
                ? isTr
                  ? 'Aramanızla Eşleşen Karakter Bulunamadı'
                  : 'No Characters Match Your Filter'
                : effectiveScope === 'mine'
                  ? isTr
                    ? 'Henüz Oluşturduğunuz Bir Karakter Yok'
                    : 'No Characters Created Yet'
                  : isTr
                    ? 'Seferde Kayıtlı Karakter Bulunmuyor'
                    : 'No Campaign Characters Found'}
            </h2>
            <p className="text-xs sm:text-sm text-stone-400">
              {searchQuery.trim()
                ? isTr
                  ? 'Farklı bir arama terimi deneyin veya filtreyi temizleyin.'
                  : 'Try another search term or clear your active filter.'
                : isTr
                  ? 'Yeni bir kahraman yaratarak serüvene başlayabilirsiniz.'
                  : 'Forge a new adventurer to begin your journey in the realm.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            {searchQuery.trim() ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="px-4 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-xs font-cinzel font-bold cursor-pointer"
              >
                {isTr ? 'Filtreyi Temizle' : 'Clear Filter'}
              </button>
            ) : (
              <>
                <Link
                  to="/character?tab=create"
                  className="px-4 py-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/45 text-amber-100 text-xs font-cinzel font-bold inline-flex items-center gap-2 transition-all"
                >
                  <UserPlus size={14} className="text-amber-300" />
                  <span>{isTr ? 'İlk Karakterini Oluştur' : 'Create Your First Hero'}</span>
                </Link>
                {isGM && effectiveScope === 'mine' && managedCharacters.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleScopeChange('all')}
                    className="px-4 py-2.5 rounded-xl bg-black/50 hover:bg-white/5 border border-amber-900/40 text-stone-300 text-xs font-cinzel font-bold cursor-pointer"
                  >
                    {isTr
                      ? `Tüm Sefer Karakterlerini Gör (${managedCharacters.length})`
                      : `View All Campaign Characters (${managedCharacters.length})`}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredCharacters.map((char) => {
            const isActive = char.id === activeCharacterId;
            const isSelected = selectedIds.has(char.id);
            const isOwn = Boolean(userId && char.profile_id === userId);
            const isEditing = editingId === char.id;
            const activatable = canActivateCharacter(char);
            const subclassLabel = char.subclass
              ? isTr
                ? char.subclass.name_tr || char.subclass.name_en
                : char.subclass.name_en || char.subclass.name_tr
              : isTr
                ? 'Sınıfsız'
                : 'Unclassed';
            const createdLabel = formatCreatedDate(char.created_at);
            const showCampaignBadge = Boolean(
              char.campaign?.name &&
                (effectiveScope === 'all' || (campaign?.id && char.campaign_id !== campaign.id))
            );

            return (
              <motion.div
                key={char.id}
                layout
                data-testid={`character-card-${char.id}`}
                className={`arcane-glass rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 border transition-all duration-200 ${
                  isSelected
                    ? 'border-rose-500/65 ring-1 ring-rose-500/35 bg-rose-950/15'
                    : isActive
                      ? 'border-amber-500/60 shadow-[0_0_24px_rgba(245,158,11,0.14)]'
                      : 'border-amber-900/30 hover:border-amber-700/50'
                }`}
              >
                {/* Top Section: Checkbox, Avatar, Name & Badges */}
                <div className="space-y-3">
                  <div className="flex items-start gap-3">
                    {/* Selection Checkbox */}
                    <label className="mt-1 inline-flex items-center cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        data-testid={`character-select-${char.id}`}
                        checked={isSelected}
                        onChange={() => handleToggleSelect(char.id)}
                        aria-label={
                          isTr ? `${char.name} karakterini seç` : `Select ${char.name}`
                        }
                        className="w-4 h-4 rounded accent-rose-500 cursor-pointer"
                      />
                    </label>

                    {/* Avatar */}
                    <div
                      className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 overflow-hidden border font-cinzel font-extrabold text-sm ${
                        isActive
                          ? 'bg-gradient-to-br from-amber-500/25 to-amber-900/40 border-amber-400/60 text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.25)]'
                          : 'bg-[#121520] border-amber-900/40 text-amber-300/90'
                      }`}
                    >
                      {char.avatar_url ? (
                        <img
                          src={char.avatar_url}
                          alt={char.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span>{getCharacterInitials(char.name)}</span>
                      )}
                    </div>

                    {/* Name / Inline Edit & Level */}
                    <div className="flex-1 min-w-0">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            data-testid={`character-rename-input-${char.id}`}
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                void saveRename(char);
                              } else if (e.key === 'Escape') {
                                cancelRename();
                              }
                            }}
                            autoFocus
                            maxLength={60}
                            disabled={isSavingRename}
                            className="w-full min-w-0 px-2.5 py-1 rounded-lg bg-black/70 border border-amber-500/60 text-sm font-cinzel font-bold text-amber-100 focus:outline-none"
                          />
                          <button
                            type="button"
                            data-testid={`character-rename-save-${char.id}`}
                            onClick={() => void saveRename(char)}
                            disabled={isSavingRename}
                            title={isTr ? 'Kaydet' : 'Save'}
                            className="p-1.5 rounded-lg bg-emerald-600/80 hover:bg-emerald-500 text-white cursor-pointer disabled:opacity-50"
                          >
                            {isSavingRename ? (
                              <Loader2 size={14} className="animate-spin" />
                            ) : (
                              <Check size={14} />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={cancelRename}
                            disabled={isSavingRename}
                            title={isTr ? 'İptal' : 'Cancel'}
                            className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer disabled:opacity-50"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base font-cinzel font-extrabold text-amber-100 truncate">
                            {char.name}
                          </h3>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-cinzel font-bold bg-amber-950/60 border border-amber-700/45 text-amber-300 shrink-0">
                            Lv.{char.level}
                          </span>
                          {isActive && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-cinzel font-bold bg-emerald-950/60 border border-emerald-500/45 text-emerald-300 shrink-0">
                              {isTr ? 'AKTİF' : 'ACTIVE'}
                            </span>
                          )}
                        </div>
                      )}

                      <p className="text-xs text-stone-300/90 mt-1 truncate">
                        <span>{char.race?.name || (isTr ? 'Bilinmeyen Irk' : 'Unknown Race')}</span>
                        <span className="mx-1.5 text-amber-800">•</span>
                        <span className="text-amber-300/90">{subclassLabel}</span>
                      </p>
                    </div>
                  </div>

                  {/* Metadata & Ownership Badges */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-black/45 border border-amber-900/30 text-stone-300">
                      <Flame size={11} className="text-amber-400" />
                      <span>{(char.xp_total ?? 0).toLocaleString()} XP</span>
                      {(char.xp_available ?? 0) > 0 && (
                        <span className="text-emerald-400 font-semibold">
                          (+{(char.xp_available ?? 0).toLocaleString()})
                        </span>
                      )}
                    </span>

                    {createdLabel && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-black/45 border border-stone-800/80 text-stone-400">
                        <Calendar size={11} className="text-stone-500" />
                        <span>{createdLabel}</span>
                      </span>
                    )}

                    {isGM && (effectiveScope === 'all' || !isOwn) && (
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border font-medium ${
                          isOwn
                            ? 'bg-amber-950/40 border-amber-700/40 text-amber-200'
                            : 'bg-indigo-950/45 border-indigo-600/40 text-indigo-200'
                        }`}
                      >
                        <span>@{char.profile?.username || 'unknown'}</span>
                        {isOwn && (
                          <span className="text-[10px] text-amber-400 font-bold">
                            ({isTr ? 'Sen' : 'You'})
                          </span>
                        )}
                      </span>
                    )}

                    {showCampaignBadge && char.campaign?.name && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-sky-950/40 border border-sky-700/35 text-sky-200">
                        <span>{char.campaign.name}</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-amber-900/25">
                  <button
                    type="button"
                    data-testid={`character-activate-${char.id}`}
                    onClick={() => handleActivate(char)}
                    disabled={isActive || !activatable}
                    title={
                      !activatable
                        ? isTr
                          ? 'Bu karakter farklı bir sefere ait.'
                          : 'This character belongs to another campaign.'
                        : isActive
                          ? isTr
                            ? 'Zaten aktif kahraman.'
                            : 'Already active hero.'
                          : isTr
                            ? 'Aktif kahraman yap'
                            : 'Set as active hero'
                    }
                    className={`flex-1 min-w-[100px] px-3 py-2 rounded-xl text-xs font-cinzel font-bold flex items-center justify-center gap-1.5 transition-all ${
                      isActive
                        ? 'bg-emerald-950/35 border border-emerald-700/40 text-emerald-300/80 cursor-default'
                        : !activatable
                          ? 'bg-black/30 border border-stone-800 text-stone-500 cursor-not-allowed'
                          : 'bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/45 text-amber-200 cursor-pointer'
                    }`}
                  >
                    <Shield size={13} />
                    <span>
                      {isActive
                        ? isTr
                          ? 'Aktif'
                          : 'Active'
                        : isTr
                          ? 'Aktif Yap'
                          : 'Set Active'}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid={`character-open-${char.id}`}
                    onClick={() => handleOpenSheet(char)}
                    disabled={!activatable}
                    className="px-3 py-2 rounded-xl bg-black/50 hover:bg-white/10 border border-amber-900/35 text-stone-200 text-xs font-cinzel font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <ExternalLink size={13} className="text-amber-400" />
                    <span>{isTr ? 'Föy' : 'Sheet'}</span>
                  </button>

                  <button
                    type="button"
                    data-testid={`character-rename-${char.id}`}
                    onClick={() => startRename(char)}
                    title={isTr ? 'Adını Değiştir' : 'Rename'}
                    aria-label={isTr ? `${char.name} adını değiştir` : `Rename ${char.name}`}
                    className="p-2 rounded-xl bg-black/50 hover:bg-amber-500/15 border border-amber-900/35 text-amber-300 transition-colors cursor-pointer"
                  >
                    <Edit3 size={14} />
                  </button>

                  <button
                    type="button"
                    data-testid={`character-delete-${char.id}`}
                    onClick={() => requestDeleteSingle(char)}
                    title={isTr ? 'Karakteri Sil' : 'Delete Character'}
                    aria-label={isTr ? `${char.name} karakterini sil` : `Delete ${char.name}`}
                    className="p-2 rounded-xl bg-rose-950/35 hover:bg-rose-600/80 border border-rose-800/45 text-rose-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* ─── Dark-Fantasy Delete Confirmation Modal ──────────────────── */}
      <AnimatePresence>
        {pendingDeleteChars.length > 0 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
            onClick={() => {
              if (!isDeleting) setPendingDeleteChars([]);
            }}
          >
            <motion.div
              data-testid="confirm-delete-modal"
              initial={{ opacity: 0, scale: 0.94, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl bg-[#0e1017] border border-rose-700/50 shadow-[0_24px_64px_rgba(0,0,0,0.85)] p-5 sm:p-6 space-y-5"
            >
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-rose-950/80 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
                  <AlertTriangle size={22} />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base sm:text-lg font-cinzel font-extrabold text-amber-100">
                    {pendingDeleteChars.length === 1
                      ? isTr
                        ? 'Karakteri Kalıcı Olarak Sil'
                        : 'Permanently Delete Character'
                      : isTr
                        ? `${pendingDeleteChars.length} Karakteri Kalıcı Olarak Sil`
                        : `Permanently Delete ${pendingDeleteChars.length} Characters`}
                  </h3>
                  <p className="text-xs text-stone-400">
                    {isTr
                      ? 'Bu işlem geri alınamaz. Seçili karakterlerin statları, yetenekleri, büyüleri, envanter eşyaları ve harita piyonları kalıcı olarak silinecektir.'
                      : 'This action cannot be undone. Associated stats, skills, spells, inventory items, and map tokens will be permanently removed.'}
                  </p>
                </div>
              </div>

              {/* Names Preview List */}
              <div className="rounded-xl bg-black/55 border border-rose-900/40 p-3 space-y-1.5 max-h-44 overflow-y-auto">
                {pendingDeleteChars.slice(0, 6).map((c) => {
                  const isOtherOwner = Boolean(isGM && userId && c.profile_id !== userId);
                  return (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-2 text-xs text-stone-200"
                    >
                      <span className="font-cinzel font-bold text-rose-200 truncate">
                        • {c.name}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] text-stone-400">Lv.{c.level}</span>
                        {isOtherOwner && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-950/60 border border-indigo-600/40 text-[10px] text-indigo-200">
                            @{c.profile?.username || 'player'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
                {pendingDeleteChars.length > 6 && (
                  <p className="text-[11px] text-stone-400 pt-1">
                    {isTr
                      ? `+${pendingDeleteChars.length - 6} karakter daha...`
                      : `+${pendingDeleteChars.length - 6} more characters...`}
                  </p>
                )}
              </div>

              {/* Extra Safeguard Warning if GM selected other players' characters */}
              {pendingIncludesForeign && (
                <div className="rounded-xl bg-amber-950/45 border border-amber-500/45 p-3 text-xs text-amber-200 flex items-start gap-2">
                  <AlertTriangle size={15} className="text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    {isTr
                      ? 'Dikkat: Seçiminizde başka oyunculara ait karakterler bulunuyor.'
                      : 'Warning: Your selection includes characters owned by other players.'}
                  </span>
                </div>
              )}

              {/* Modal Buttons */}
              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingDeleteChars([])}
                  disabled={isDeleting}
                  className="px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700/60 text-stone-300 text-xs font-cinzel font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isTr ? 'İptal' : 'Cancel'}
                </button>

                <button
                  type="button"
                  data-testid="confirm-delete-characters-btn"
                  onClick={() => void confirmDelete()}
                  disabled={isDeleting}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-cinzel font-bold flex items-center gap-2 shadow-lg shadow-rose-950/60 transition-all cursor-pointer disabled:opacity-50"
                >
                  {isDeleting ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>{isTr ? 'Siliniyor...' : 'Deleting...'}</span>
                    </>
                  ) : (
                    <>
                      <Trash2 size={14} />
                      <span>
                        {isTr ? 'Kalıcı Olarak Sil' : 'Permanently Delete'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
