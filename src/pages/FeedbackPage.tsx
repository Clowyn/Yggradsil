import { useState, useEffect, useMemo, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  Bug,
  Lightbulb,
  MessageSquare,
  MessageSquarePlus,
  Search,
  RefreshCw,
  Send,
  Trash2,
  Crown,
  Shield,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  MonitorSmartphone,
  MapPin,
  MessageCircleReply,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useCampaign } from '../contexts/CampaignContext';
import { subscribeToFeedbackUpdated } from '../lib/feedbackChannel';
import {
  deleteFeedbackReport,
  detectClientPlatform,
  fetchFeedbackReports,
  submitFeedbackReport,
  updateFeedbackReport,
} from '../lib/feedbackService';
import type {
  FeedbackCategory,
  FeedbackReport,
  FeedbackSeverity,
  FeedbackStatus,
} from '../lib/types';
import { arcaneToast } from '../lib/toast';
import { playSound } from '../lib/audio';

type ScopeTab = 'all' | 'mine';

const PAGE_CHOICES = [
  { path: '/', labelTr: 'Ana Ekran (Sefer Masası)', labelEn: 'Main Screen (War Table)' },
  { path: '/character', labelTr: 'Karakter Föyü', labelEn: 'Character Sheet' },
  { path: '/characters', labelTr: 'Karakter Yönetimi', labelEn: 'Character Roster' },
  { path: '/stat-tree', labelTr: 'Yggdrasil Ağacı', labelEn: 'Yggdrasil Tree' },
  { path: '/spells', labelTr: 'Büyü Kitabı', labelEn: 'Spell Grimoire' },
  { path: '/map', labelTr: 'Savaş Haritası', labelEn: 'Battle Map' },
  { path: '/inventory', labelTr: 'Maceracı Çantası', labelEn: 'Adventurer Pack' },
  { path: '/arena', labelTr: 'Savaş Arenası', labelEn: 'Combat Arena' },
  { path: '/feedback', labelTr: 'Geri Bildirim Sayfası', labelEn: 'Feedback Center' },
];

const SEVERITY_OPTIONS: Array<{
  key: FeedbackSeverity;
  labelTr: string;
  labelEn: string;
  badgeClass: string;
  activeClass: string;
}> = [
  {
    key: 'low',
    labelTr: 'Düşük',
    labelEn: 'Low',
    badgeClass: 'bg-emerald-950/60 border-emerald-700/40 text-emerald-300',
    activeClass: 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200',
  },
  {
    key: 'medium',
    labelTr: 'Orta',
    labelEn: 'Medium',
    badgeClass: 'bg-amber-950/60 border-amber-700/40 text-amber-300',
    activeClass: 'bg-amber-500/20 border-amber-500/50 text-amber-200',
  },
  {
    key: 'high',
    labelTr: 'Yüksek',
    labelEn: 'High',
    badgeClass: 'bg-orange-950/60 border-orange-700/40 text-orange-300',
    activeClass: 'bg-orange-500/20 border-orange-500/55 text-orange-200',
  },
  {
    key: 'critical',
    labelTr: 'Kritik',
    labelEn: 'Critical',
    badgeClass: 'bg-rose-950/70 border-rose-600/50 text-rose-200',
    activeClass: 'bg-rose-500/25 border-rose-500/60 text-rose-200',
  },
];

const STATUS_META: Record<
  FeedbackStatus,
  { labelTr: string; labelEn: string; badgeClass: string }
> = {
  open: {
    labelTr: 'Açık',
    labelEn: 'Open',
    badgeClass: 'bg-sky-950/60 border-sky-600/45 text-sky-200',
  },
  in_review: {
    labelTr: 'İnceleniyor',
    labelEn: 'In Review',
    badgeClass: 'bg-amber-950/60 border-amber-600/45 text-amber-200',
  },
  planned: {
    labelTr: 'Planlandı',
    labelEn: 'Planned',
    badgeClass: 'bg-purple-950/60 border-purple-600/45 text-purple-200',
  },
  resolved: {
    labelTr: 'Çözüldü',
    labelEn: 'Resolved',
    badgeClass: 'bg-emerald-950/60 border-emerald-600/45 text-emerald-200',
  },
  closed: {
    labelTr: 'Kapatıldı',
    labelEn: 'Closed',
    badgeClass: 'bg-stone-900/80 border-stone-700/60 text-stone-300',
  },
};

export function FeedbackPage() {
  const { user, profile, isGM, locale } = useAuth();
  const { campaign } = useCampaign();
  const isTr = locale === 'tr';
  const userId = user?.id ?? null;

  const [reports, setReports] = useState<FeedbackReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isLocalFallback, setIsLocalFallback] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Submission form state
  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [severity, setSeverity] = useState<FeedbackSeverity>('medium');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [pagePath, setPagePath] = useState('/');
  const [platformInfo] = useState(() => detectClientPlatform());
  const [submitting, setSubmitting] = useState(false);

  // Filters & triage state
  const [scope, setScope] = useState<ScopeTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | FeedbackCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | FeedbackStatus>('all');

  const [replyOpenId, setReplyOpenId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [savingReplyId, setSavingReplyId] = useState<string | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadReports = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!userId) {
        setReports([]);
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
        const res = await fetchFeedbackReports({ userId, isGM });
        setReports(res.reports);
        setIsLocalFallback(res.isLocalFallback);
      } catch (err: unknown) {
        console.error('Error fetching feedback reports:', err);
        setFetchError(
          err instanceof Error
            ? err.message
            : isTr
              ? 'Geri bildirimler yüklenemedi.'
              : 'Failed to load feedback reports.'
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
          setReports([]);
          setLoading(false);
        }
        return;
      }

      try {
        const res = await fetchFeedbackReports({ userId, isGM });
        if (cancelled) return;
        setReports(res.reports);
        setIsLocalFallback(res.isLocalFallback);
        setFetchError(null);
      } catch (err: unknown) {
        if (cancelled) return;
        console.error('Error fetching feedback reports:', err);
        setFetchError(
          err instanceof Error
            ? err.message
            : isTr
              ? 'Geri bildirimler yüklenemedi.'
              : 'Failed to load feedback reports.'
        );
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void run();

    const unsubscribe = subscribeToFeedbackUpdated(() => {
      void run();
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [userId, isGM, isTr]);

  const myReports = useMemo(
    () => (userId ? reports.filter((r) => r.profile_id === userId) : []),
    [reports, userId]
  );

  const effectiveScope: ScopeTab = isGM ? scope : 'mine';

  const scopedReports = useMemo(
    () => (effectiveScope === 'mine' ? myReports : reports),
    [effectiveScope, myReports, reports]
  );

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedReports.filter((r) => {
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;

      const fields = [r.title, r.description, r.page_path, r.platform, r.profile?.username, r.admin_response];
      return fields.some((val) => val && val.toLowerCase().includes(q));
    });
  }, [scopedReports, categoryFilter, statusFilter, searchQuery]);

  const stats = useMemo(() => {
    let open = 0;
    let inProgress = 0;
    let resolved = 0;
    for (const r of scopedReports) {
      if (r.status === 'open') open += 1;
      else if (r.status === 'in_review' || r.status === 'planned') inProgress += 1;
      else if (r.status === 'resolved' || r.status === 'closed') resolved += 1;
    }
    return { open, inProgress, resolved };
  }, [scopedReports]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;

    const cleanTitle = title.trim();
    const cleanDescription = description.trim();

    if (cleanTitle.length < 3) {
      arcaneToast.warning(
        isTr ? 'Başlık en az 3 karakter olmalıdır.' : 'Title must be at least 3 characters.'
      );
      return;
    }
    if (cleanDescription.length < 5) {
      arcaneToast.warning(
        isTr
          ? 'Açıklama en az 5 karakter olmalıdır.'
          : 'Description must be at least 5 characters.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const { report, isLocalFallback: localMode } = await submitFeedbackReport({
        userId,
        campaignId: campaign?.id ?? null,
        category,
        severity,
        title: cleanTitle,
        description: cleanDescription,
        pagePath,
        platform: platformInfo,
        authorProfile: profile
          ? {
              id: profile.id,
              username: profile.username,
              role: profile.role,
              avatar_url: profile.avatar_url,
            }
          : null,
      });

      setIsLocalFallback(localMode);
      setReports((prev) => (prev.some((r) => r.id === report.id) ? prev : [report, ...prev]));
      setTitle('');
      setDescription('');
      setSeverity('medium');
      playSound('lock_click');
      arcaneToast.success(
        isTr
          ? 'Geri bildiriminiz başarıyla kaydedildi!'
          : 'Your feedback report has been submitted!'
      );
    } catch (err) {
      console.error('Error submitting feedback:', err);
      arcaneToast.error(
        isTr ? 'Geri bildirim gönderilemedi.' : 'Failed to submit feedback.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (report: FeedbackReport, nextStatus: FeedbackStatus) => {
    if (!isGM || report.status === nextStatus) return;
    setUpdatingStatusId(report.id);
    try {
      const { report: updated } = await updateFeedbackReport(
        report.id,
        {
          status: nextStatus,
          resolved_by: nextStatus === 'resolved' || nextStatus === 'closed' ? userId : null,
        },
        { useLocalFallback: isLocalFallback }
      );
      setReports((prev) =>
        prev.map((r) =>
          r.id === report.id
            ? updated ?? { ...r, status: nextStatus, updated_at: new Date().toISOString() }
            : r
        )
      );
      playSound('lock_click');
      arcaneToast.success(
        isTr ? 'Bildirim durumu güncellendi.' : 'Report status updated.'
      );
    } catch (err) {
      console.error('Error updating feedback status:', err);
      arcaneToast.error(isTr ? 'Durum güncellenemedi.' : 'Failed to update status.');
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const openReplyBox = (report: FeedbackReport) => {
    if (replyOpenId === report.id) {
      setReplyOpenId(null);
      setReplyDraft('');
      return;
    }
    setReplyOpenId(report.id);
    setReplyDraft(report.admin_response ?? '');
  };

  const handleSaveReply = async (report: FeedbackReport) => {
    if (!isGM) return;
    const trimmed = replyDraft.trim();
    setSavingReplyId(report.id);
    try {
      const { report: updated } = await updateFeedbackReport(
        report.id,
        {
          admin_response: trimmed || null,
          resolved_by: userId,
        },
        { useLocalFallback: isLocalFallback }
      );
      setReports((prev) =>
        prev.map((r) =>
          r.id === report.id
            ? updated ?? { ...r, admin_response: trimmed || null, updated_at: new Date().toISOString() }
            : r
        )
      );
      setReplyOpenId(null);
      setReplyDraft('');
      playSound('lock_click');
      arcaneToast.success(isTr ? 'Yanıt kaydedildi.' : 'Response saved.');
    } catch (err) {
      console.error('Error saving reply:', err);
      arcaneToast.error(isTr ? 'Yanıt kaydedilemedi.' : 'Failed to save response.');
    } finally {
      setSavingReplyId(null);
    }
  };

  const handleDelete = async (report: FeedbackReport) => {
    if (!userId) return;
    setDeletingId(report.id);
    try {
      await deleteFeedbackReport(report.id, {
        userId,
        isGM,
        useLocalFallback: isLocalFallback,
      });
      setReports((prev) => prev.filter((r) => r.id !== report.id));
      setConfirmDeleteId(null);
      playSound('lock_click');
      arcaneToast.success(isTr ? 'Bildirim silindi.' : 'Report deleted.');
    } catch (err) {
      console.error('Error deleting feedback report:', err);
      arcaneToast.error(isTr ? 'Bildirim silinemedi.' : 'Failed to delete report.');
    } finally {
      setDeletingId(null);
    }
  };

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString(isTr ? 'tr-TR' : 'en-US', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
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
                  <MessageSquarePlus size={12} className="text-sky-400" />
                  {isTr ? 'OYUNCU GERİ BİLDİRİMİ' : 'PLAYER FEEDBACK DESK'}
                </span>
                {isGM && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-cinzel font-bold uppercase tracking-wider bg-rose-950/50 border border-rose-700/40 text-rose-200">
                    <Crown size={11} className="text-rose-400" />
                    {isTr ? 'GM İNCELEME MODU' : 'GM TRIAGE ACCESS'}
                  </span>
                )}
              </div>

              <h1 className="text-xl sm:text-3xl font-cinzel font-extrabold text-gold-gradient tracking-wide">
                {isTr ? 'GERİ BİLDİRİM & HATA MERKEZİ' : 'FEEDBACK & BUG CENTER'}
              </h1>

              <p className="text-xs sm:text-sm text-stone-300/90 leading-relaxed">
                {isGM
                  ? isTr
                    ? 'Oyuncuların bildirdiği hataları ve önerileri inceleyin, durumlarını güncelleyin ve yanıtlayın.'
                    : 'Review player bug reports and feature suggestions, update triage statuses, and respond.'
                  : isTr
                    ? 'Karşılaştığınız hataları veya oyuna dair önerilerinizi gönderin; bildirimlerinizin durumunu buradan takip edin.'
                    : 'Report bugs you encounter or share feature suggestions, and track their status here.'}
              </p>

              {/* Summary Status Pills */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-sky-950/50 border border-sky-700/40 text-xs font-cinzel text-sky-200">
                  <Clock size={13} className="text-sky-400" />
                  <span>
                    {stats.open} {isTr ? 'Açık' : 'Open'}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-950/50 border border-amber-700/40 text-xs font-cinzel text-amber-200">
                  <AlertTriangle size={13} className="text-amber-400" />
                  <span>
                    {stats.inProgress} {isTr ? 'İnceleniyor' : 'In Progress'}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-950/50 border border-emerald-700/40 text-xs font-cinzel text-emerald-200">
                  <CheckCircle2 size={13} className="text-emerald-400" />
                  <span>
                    {stats.resolved} {isTr ? 'Çözüldü' : 'Resolved'}
                  </span>
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadReports({ silent: true })}
                disabled={refreshing || loading}
                className="px-3.5 py-2.5 rounded-xl bg-black/50 hover:bg-amber-500/10 border border-amber-900/40 text-amber-200 text-xs font-cinzel font-bold tracking-wider flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  size={14}
                  className={refreshing ? 'animate-spin text-amber-400' : 'text-amber-400'}
                />
                <span>{isTr ? 'YENİLE' : 'REFRESH'}</span>
              </button>
            </div>
          </div>
        </div>
      </motion.div>

      {/* Local Storage Fallback Info */}
      {isLocalFallback && (
        <div className="p-3.5 rounded-2xl bg-amber-950/35 border border-amber-600/40 text-amber-200 text-xs flex items-start gap-2.5">
          <AlertTriangle size={16} className="text-amber-400 shrink-0 mt-0.5" />
          <span>
            {isTr
              ? 'Veritabanında feedback_reports tablosu henüz aktif olmadığı için bildirimler geçici olarak tarayıcı önbelleğinde saklanıyor. Kalıcı bulut senkronizasyonu için supabase/migrations/14_feedback_reports.sql migrasyonunu çalıştırın.'
              : 'feedback_reports table is not active in Supabase yet — reports are temporarily stored locally. Run supabase/migrations/14_feedback_reports.sql for cloud sync.'}
          </span>
        </div>
      )}

      {/* ─── Main 2-Column Layout ────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
        {/* Left: New Feedback Form */}
        <section className="lg:col-span-5 arcane-glass rounded-2xl border border-amber-900/35 p-4 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5 pb-3 border-b border-amber-900/25">
            <MessageSquarePlus size={18} className="text-sky-400" />
            <h2 className="text-sm sm:text-base font-cinzel font-bold text-amber-100 uppercase tracking-wider">
              {isTr ? 'Yeni Bildirim Oluştur' : 'Submit New Feedback'}
            </h2>
          </div>

          <form data-testid="feedback-form" onSubmit={handleSubmit} className="space-y-4">
            {/* Category */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-cinzel font-bold text-amber-200/80 uppercase tracking-wider">
                {isTr ? 'Kategori' : 'Category'}
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  data-testid="feedback-cat-bug"
                  onClick={() => setCategory('bug')}
                  className={`px-3 py-2 rounded-xl border text-xs font-cinzel font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    category === 'bug'
                      ? 'bg-rose-500/20 border-rose-500/55 text-rose-200 shadow-sm'
                      : 'bg-black/45 border-amber-900/30 text-stone-400 hover:text-stone-200'
                  }`}
                >
                  <Bug size={14} className={category === 'bug' ? 'text-rose-400' : ''} />
                  <span>{isTr ? 'Hata' : 'Bug'}</span>
                </button>

                <button
                  type="button"
                  data-testid="feedback-cat-suggestion"
                  onClick={() => setCategory('suggestion')}
                  className={`px-3 py-2 rounded-xl border text-xs font-cinzel font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    category === 'suggestion'
                      ? 'bg-amber-500/20 border-amber-500/55 text-amber-200 shadow-sm'
                      : 'bg-black/45 border-amber-900/30 text-stone-400 hover:text-stone-200'
                  }`}
                >
                  <Lightbulb size={14} className={category === 'suggestion' ? 'text-amber-400' : ''} />
                  <span>{isTr ? 'Öneri' : 'Suggestion'}</span>
                </button>

                <button
                  type="button"
                  data-testid="feedback-cat-general"
                  onClick={() => setCategory('general')}
                  className={`px-3 py-2 rounded-xl border text-xs font-cinzel font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    category === 'general'
                      ? 'bg-sky-500/20 border-sky-500/55 text-sky-200 shadow-sm'
                      : 'bg-black/45 border-amber-900/30 text-stone-400 hover:text-stone-200'
                  }`}
                >
                  <MessageSquare size={14} className={category === 'general' ? 'text-sky-400' : ''} />
                  <span>{isTr ? 'Genel' : 'General'}</span>
                </button>
              </div>
            </div>

            {/* Severity */}
            {category === 'bug' && (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-cinzel font-bold text-amber-200/80 uppercase tracking-wider">
                  {isTr ? 'Önem Derecesi' : 'Severity'}
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {SEVERITY_OPTIONS.map((sev) => (
                    <button
                      key={sev.key}
                      type="button"
                      data-testid={`feedback-sev-${sev.key}`}
                      onClick={() => setSeverity(sev.key)}
                      className={`px-2 py-1.5 rounded-lg border text-[11px] font-cinzel font-bold transition-all cursor-pointer ${
                        severity === sev.key
                          ? sev.activeClass
                          : 'bg-black/45 border-stone-800 text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      {isTr ? sev.labelTr : sev.labelEn}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Page Selector */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-cinzel font-bold text-amber-200/80 uppercase tracking-wider">
                {isTr ? 'İlgili Sayfa / Ekran' : 'Affected Page'}
              </label>
              <select
                value={pagePath}
                onChange={(e) => setPagePath(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/55 border border-amber-900/35 focus:border-amber-500/60 focus:outline-none text-xs sm:text-sm text-amber-100 cursor-pointer"
              >
                {PAGE_CHOICES.map((choice) => (
                  <option key={choice.path} value={choice.path} className="bg-[#0e1017] text-amber-100">
                    {isTr ? choice.labelTr : choice.labelEn} ({choice.path})
                  </option>
                ))}
              </select>
            </div>

            {/* Title */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-cinzel font-bold text-amber-200/80 uppercase tracking-wider">
                {isTr ? 'Başlık' : 'Title'}
              </label>
              <input
                type="text"
                data-testid="feedback-title-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={160}
                required
                placeholder={
                  category === 'bug'
                    ? isTr
                      ? 'Örn: Savaş haritasında piyon sürüklenmiyor'
                      : 'e.g. Battle map token cannot be dragged'
                    : isTr
                      ? 'Örn: Envantere eşya arama filtresi eklensin'
                      : 'e.g. Add search filter to Adventurer Pack'
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/55 border border-amber-900/35 focus:border-amber-500/60 focus:outline-none text-xs sm:text-sm text-amber-100 placeholder:text-stone-500"
              />
            </div>

            {/* Description */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-cinzel font-bold text-amber-200/80 uppercase tracking-wider">
                  {isTr ? 'Açıklama' : 'Description'}
                </label>
                <span className="text-[10px] text-stone-500">{description.length}/4000</span>
              </div>
              <textarea
                data-testid="feedback-description-input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={5}
                maxLength={4000}
                required
                placeholder={
                  isTr
                    ? 'Detayları, adımları veya önerinizi yazın...'
                    : 'Describe the details, steps to reproduce, or your suggestion...'
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/55 border border-amber-900/35 focus:border-amber-500/60 focus:outline-none text-xs sm:text-sm text-amber-100 placeholder:text-stone-500 resize-y"
              />
            </div>

            {/* Captured Platform Info */}
            <div className="rounded-xl bg-black/45 border border-amber-900/25 px-3 py-2 flex items-center gap-2 text-[11px] text-stone-400">
              <MonitorSmartphone size={13} className="text-sky-400 shrink-0" />
              <span className="truncate">
                {isTr ? 'Algılanan Platform:' : 'Detected Platform:'}{' '}
                <strong className="text-stone-200">{platformInfo}</strong>
              </span>
            </div>

            <button
              type="submit"
              data-testid="feedback-submit-btn"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-600/85 to-amber-500/85 hover:from-amber-500 hover:to-amber-400 text-black text-xs sm:text-sm font-cinzel font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-amber-950/50 transition-all cursor-pointer disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>{isTr ? 'GÖNDERİLİYOR...' : 'SUBMITTING...'}</span>
                </>
              ) : (
                <>
                  <Send size={15} />
                  <span>{isTr ? 'GERİ BİLDİRİMİ GÖNDER' : 'SUBMIT FEEDBACK'}</span>
                </>
              )}
            </button>
          </form>
        </section>

        {/* Right: Reports List & GM Triage */}
        <section className="lg:col-span-7 space-y-4">
          {/* GM Scope Tabs */}
          {isGM && (
            <div
              data-testid="feedback-scope-tabs"
              className="arcane-glass p-2 rounded-2xl border border-amber-900/35 flex flex-wrap items-center gap-2"
            >
              <button
                type="button"
                data-testid="feedback-scope-all"
                onClick={() => setScope('all')}
                className={`px-4 py-2 rounded-xl text-xs font-cinzel font-bold flex items-center gap-2 transition-all cursor-pointer ${
                  effectiveScope === 'all'
                    ? 'bg-rose-500/20 border border-rose-500/45 text-rose-200'
                    : 'text-stone-400 hover:text-amber-200 hover:bg-white/5 border border-transparent'
                }`}
              >
                <Crown size={14} className={effectiveScope === 'all' ? 'text-rose-400' : 'text-stone-500'} />
                <span>{isTr ? 'Tüm Bildirimler' : 'All Reports'}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] bg-black/50 border border-rose-900/40 text-rose-300">
                  {reports.length}
                </span>
              </button>

              <button
                type="button"
                data-testid="feedback-scope-mine"
                onClick={() => setScope('mine')}
                className={`px-4 py-2 rounded-xl text-xs font-cinzel font-bold flex items-center gap-2 transition-all cursor-pointer ${
                  effectiveScope === 'mine'
                    ? 'bg-amber-500/20 border border-amber-500/45 text-amber-200'
                    : 'text-stone-400 hover:text-amber-200 hover:bg-white/5 border border-transparent'
                }`}
              >
                <Shield size={14} className={effectiveScope === 'mine' ? 'text-amber-400' : 'text-stone-500'} />
                <span>{isTr ? 'Benim Bildirimlerim' : 'My Reports'}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] bg-black/50 border border-amber-900/40 text-amber-300">
                  {myReports.length}
                </span>
              </button>
            </div>
          )}

          {/* Filter Bar */}
          <div className="arcane-glass p-3.5 rounded-2xl border border-amber-900/30 space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1">
                <Search
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-amber-400/70 pointer-events-none"
                />
                <input
                  type="text"
                  data-testid="feedback-search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    isTr
                      ? 'Başlık, açıklama, sayfa veya kullanıcı ara...'
                      : 'Search title, description, page, or user...'
                  }
                  className="w-full pl-10 pr-3 py-2 rounded-xl bg-black/55 border border-amber-900/35 focus:border-amber-500/60 focus:outline-none text-xs sm:text-sm text-amber-100 placeholder:text-stone-500"
                />
              </div>

              <select
                data-testid="feedback-filter-status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | FeedbackStatus)}
                aria-label={isTr ? 'Durum filtresi' : 'Filter by status'}
                className="px-3 py-2 rounded-xl bg-black/55 border border-amber-900/35 text-xs sm:text-sm text-amber-100 font-cinzel focus:outline-none cursor-pointer"
              >
                <option value="all" className="bg-[#0e1017]">
                  {isTr ? 'Tüm Durumlar' : 'All Statuses'}
                </option>
                {(Object.keys(STATUS_META) as FeedbackStatus[]).map((st) => (
                  <option key={st} value={st} className="bg-[#0e1017]">
                    {isTr ? STATUS_META[st].labelTr : STATUS_META[st].labelEn}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: 'all', labelTr: 'Tümü', labelEn: 'All' },
                  { key: 'bug', labelTr: 'Hatalar', labelEn: 'Bugs' },
                  { key: 'suggestion', labelTr: 'Öneriler', labelEn: 'Suggestions' },
                  { key: 'general', labelTr: 'Genel', labelEn: 'General' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  data-testid={`feedback-filter-cat-${cat.key}`}
                  onClick={() => setCategoryFilter(cat.key)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-cinzel font-bold border transition-all cursor-pointer ${
                    categoryFilter === cat.key
                      ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                      : 'bg-black/40 border-amber-900/30 text-stone-400 hover:text-stone-200'
                  }`}
                >
                  {isTr ? cat.labelTr : cat.labelEn}
                </button>
              ))}
            </div>
          </div>

          {/* Error Banner */}
          {fetchError && (
            <div className="p-4 rounded-2xl bg-rose-950/40 border border-rose-700/50 text-rose-200 text-xs flex items-center justify-between gap-3">
              <span>{fetchError}</span>
              <button
                type="button"
                onClick={() => void loadReports()}
                className="px-3 py-1.5 rounded-lg bg-rose-900/50 hover:bg-rose-800/60 text-xs font-cinzel font-bold cursor-pointer"
              >
                {isTr ? 'Tekrar Dene' : 'Retry'}
              </button>
            </div>
          )}

          {/* Reports List */}
          {loading ? (
            <div className="space-y-3">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="arcane-glass rounded-2xl border border-amber-900/25 p-5 space-y-3 animate-pulse"
                >
                  <div className="h-4 w-1/3 rounded bg-amber-950/50" />
                  <div className="h-5 w-2/3 rounded bg-stone-800/60" />
                  <div className="h-12 w-full rounded bg-black/40" />
                </div>
              ))}
            </div>
          ) : filteredReports.length === 0 ? (
            <div className="arcane-glass rounded-2xl border border-amber-900/30 p-8 text-center space-y-2">
              <MessageSquare className="w-10 h-10 mx-auto text-amber-400/60" />
              <h3 className="text-sm sm:text-base font-cinzel font-bold text-amber-100">
                {isTr ? 'Henüz Geri Bildirim Bulunmuyor' : 'No Feedback Reports Yet'}
              </h3>
              <p className="text-xs text-stone-400">
                {isTr
                  ? 'Sol taraftaki formu kullanarak ilk hata bildirimini veya önerini paylaşabilirsin.'
                  : 'Use the form to submit the first bug report or feature suggestion.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {filteredReports.map((report) => {
                const statusInfo = STATUS_META[report.status] ?? STATUS_META.open;
                const severityInfo = SEVERITY_OPTIONS.find((s) => s.key === report.severity);
                const canDelete = Boolean(
                  isGM || (userId && report.profile_id === userId && report.status === 'open')
                );
                const isReplyOpen = replyOpenId === report.id;

                return (
                  <article
                    key={report.id}
                    data-testid={`feedback-item-${report.id}`}
                    className="arcane-glass rounded-2xl border border-amber-900/30 p-4 sm:p-5 space-y-3"
                  >
                    {/* Top Badges */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[10px] font-cinzel font-bold uppercase ${
                            report.category === 'bug'
                              ? 'bg-rose-950/60 border-rose-600/45 text-rose-200'
                              : report.category === 'suggestion'
                                ? 'bg-amber-950/60 border-amber-600/45 text-amber-200'
                                : 'bg-sky-950/60 border-sky-600/45 text-sky-200'
                          }`}
                        >
                          {report.category === 'bug' ? (
                            <Bug size={11} />
                          ) : report.category === 'suggestion' ? (
                            <Lightbulb size={11} />
                          ) : (
                            <MessageSquare size={11} />
                          )}
                          <span>
                            {report.category === 'bug'
                              ? isTr
                                ? 'Hata'
                                : 'Bug'
                              : report.category === 'suggestion'
                                ? isTr
                                  ? 'Öneri'
                                  : 'Idea'
                                : isTr
                                  ? 'Genel'
                                  : 'General'}
                          </span>
                        </span>

                        {report.category === 'bug' && severityInfo && (
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-cinzel font-bold uppercase ${severityInfo.badgeClass}`}
                          >
                            {isTr ? severityInfo.labelTr : severityInfo.labelEn}
                          </span>
                        )}

                        <span
                          className={`px-2.5 py-0.5 rounded-full border text-[10px] font-cinzel font-bold uppercase ${statusInfo.badgeClass}`}
                        >
                          {isTr ? statusInfo.labelTr : statusInfo.labelEn}
                        </span>
                      </div>

                      <span className="text-[11px] text-stone-400">
                        {formatDate(report.created_at)}
                      </span>
                    </div>

                    {/* Title & Description */}
                    <div className="space-y-1.5">
                      <h3 className="text-sm sm:text-base font-cinzel font-bold text-amber-100">
                        {report.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-stone-300 whitespace-pre-wrap leading-relaxed">
                        {report.description}
                      </p>
                    </div>

                    {/* Meta Strip */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-stone-400">
                      {isGM && report.profile?.username && (
                        <span className="text-amber-300/90 font-medium">
                          @{report.profile.username}
                        </span>
                      )}
                      {report.page_path && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin size={11} className="text-amber-400/80" />
                          <code>{report.page_path}</code>
                        </span>
                      )}
                      {report.platform && (
                        <span className="inline-flex items-center gap-1">
                          <MonitorSmartphone size={11} className="text-sky-400/80" />
                          <span>{report.platform}</span>
                        </span>
                      )}
                    </div>

                    {/* Official Admin/GM Response */}
                    {report.admin_response && (
                      <div className="rounded-xl bg-emerald-950/35 border border-emerald-700/40 p-3 space-y-1">
                        <div className="flex items-center gap-1.5 text-[10px] font-cinzel font-bold uppercase tracking-wider text-emerald-300">
                          <Crown size={11} />
                          <span>{isTr ? 'GM / Yönetici Yanıtı' : 'GM / Admin Response'}</span>
                        </div>
                        <p className="text-xs text-emerald-100/90 whitespace-pre-wrap">
                          {report.admin_response}
                        </p>
                      </div>
                    )}

                    {/* Action / Triage Row */}
                    {(isGM || canDelete) && (
                      <div className="pt-2.5 border-t border-amber-900/25 flex flex-wrap items-center justify-between gap-2">
                        {isGM ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              data-testid={`feedback-status-select-${report.id}`}
                              value={report.status}
                              disabled={updatingStatusId === report.id}
                              onChange={(e) =>
                                void handleStatusChange(report, e.target.value as FeedbackStatus)
                              }
                              aria-label={isTr ? 'Bildirim durumu' : 'Report status'}
                              className="px-2.5 py-1.5 rounded-lg bg-black/60 border border-amber-900/40 text-xs font-cinzel text-amber-100 focus:outline-none cursor-pointer disabled:opacity-50"
                            >
                              {(Object.keys(STATUS_META) as FeedbackStatus[]).map((st) => (
                                <option key={st} value={st} className="bg-[#0e1017]">
                                  {isTr ? STATUS_META[st].labelTr : STATUS_META[st].labelEn}
                                </option>
                              ))}
                            </select>

                            <button
                              type="button"
                              data-testid={`feedback-reply-toggle-${report.id}`}
                              onClick={() => openReplyBox(report)}
                              className="px-3 py-1.5 rounded-lg bg-black/50 hover:bg-amber-500/15 border border-amber-900/40 text-amber-200 text-xs font-cinzel font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <MessageCircleReply size={13} className="text-amber-400" />
                              <span>
                                {report.admin_response
                                  ? isTr
                                    ? 'Yanıtı Düzenle'
                                    : 'Edit Reply'
                                  : isTr
                                    ? 'Yanıtla'
                                    : 'Reply'}
                              </span>
                            </button>
                          </div>
                        ) : (
                          <div />
                        )}

                        {canDelete && (
                          <div className="flex items-center gap-1.5 ml-auto">
                            {confirmDeleteId === report.id ? (
                              <>
                                <button
                                  type="button"
                                  data-testid={`feedback-delete-confirm-${report.id}`}
                                  disabled={deletingId === report.id}
                                  onClick={() => void handleDelete(report)}
                                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-cinzel font-bold cursor-pointer disabled:opacity-50"
                                >
                                  {deletingId === report.id
                                    ? isTr
                                      ? 'Siliniyor...'
                                      : 'Deleting...'
                                    : isTr
                                      ? 'Onayla & Sil'
                                      : 'Confirm Delete'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  disabled={deletingId === report.id}
                                  className="px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-cinzel font-bold cursor-pointer"
                                >
                                  {isTr ? 'İptal' : 'Cancel'}
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                data-testid={`feedback-delete-${report.id}`}
                                onClick={() => setConfirmDeleteId(report.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-950/35 hover:bg-rose-600/80 border border-rose-800/45 text-rose-300 hover:text-white text-xs font-cinzel font-bold flex items-center gap-1 transition-colors cursor-pointer"
                              >
                                <Trash2 size={13} />
                                <span>{isTr ? 'Sil' : 'Delete'}</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* GM Reply Editor */}
                    {isGM && isReplyOpen && (
                      <div className="pt-2 space-y-2">
                        <textarea
                          data-testid={`feedback-reply-input-${report.id}`}
                          value={replyDraft}
                          onChange={(e) => setReplyDraft(e.target.value)}
                          rows={3}
                          placeholder={
                            isTr
                              ? 'Oyuncuya iletilecek yanıtı veya çözüm notunu yazın...'
                              : 'Write a response or resolution note for the player...'
                          }
                          className="w-full px-3 py-2 rounded-xl bg-black/65 border border-amber-500/40 focus:outline-none text-xs text-amber-100 placeholder:text-stone-500"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setReplyOpenId(null);
                              setReplyDraft('');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-stone-300 text-xs font-cinzel font-bold cursor-pointer"
                          >
                            {isTr ? 'İptal' : 'Cancel'}
                          </button>
                          <button
                            type="button"
                            data-testid={`feedback-reply-save-${report.id}`}
                            disabled={savingReplyId === report.id}
                            onClick={() => void handleSaveReply(report)}
                            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-cinzel font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            {savingReplyId === report.id && (
                              <Loader2 size={12} className="animate-spin" />
                            )}
                            <span>{isTr ? 'Yanıtı Kaydet' : 'Save Reply'}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
