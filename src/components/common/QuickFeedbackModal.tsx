import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bug,
  Lightbulb,
  MessageSquare,
  MessageSquarePlus,
  X,
  Send,
  Loader2,
  ExternalLink,
  MonitorSmartphone,
  MapPin,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useCampaign } from '../../contexts/CampaignContext';
import {
  closeFeedbackModal,
  getFeedbackModalState,
  subscribeToFeedbackModal,
} from '../../lib/feedbackChannel';
import { detectClientPlatform, submitFeedbackReport } from '../../lib/feedbackService';
import type { FeedbackCategory, FeedbackSeverity } from '../../lib/types';
import { arcaneToast } from '../../lib/toast';
import { playSound } from '../../lib/audio';

const SEVERITIES: Array<{
  key: FeedbackSeverity;
  labelTr: string;
  labelEn: string;
  activeClass: string;
}> = [
  {
    key: 'low',
    labelTr: 'Düşük',
    labelEn: 'Low',
    activeClass: 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200',
  },
  {
    key: 'medium',
    labelTr: 'Orta',
    labelEn: 'Medium',
    activeClass: 'bg-amber-500/20 border-amber-500/50 text-amber-200',
  },
  {
    key: 'high',
    labelTr: 'Yüksek',
    labelEn: 'High',
    activeClass: 'bg-orange-500/20 border-orange-500/55 text-orange-200',
  },
  {
    key: 'critical',
    labelTr: 'Kritik',
    labelEn: 'Critical',
    activeClass: 'bg-rose-500/25 border-rose-500/60 text-rose-200',
  },
];

export function QuickFeedbackModal() {
  const { user, profile, locale } = useAuth();
  const { campaign } = useCampaign();
  const location = useLocation();
  const isTr = locale === 'tr';

  const [isOpen, setIsOpen] = useState(() => getFeedbackModalState().isOpen);
  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [severity, setSeverity] = useState<FeedbackSeverity>('medium');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [presetPagePath, setPresetPagePath] = useState<string | null>(null);
  const [platformInfo, setPlatformInfo] = useState(() => detectClientPlatform());
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    return subscribeToFeedbackModal((state) => {
      setIsOpen(state.isOpen);
      if (state.isOpen) {
        setCategory(state.preset?.category ?? 'bug');
        setPresetPagePath(state.preset?.pagePath ?? null);
        setPlatformInfo(detectClientPlatform());
      }
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        closeFeedbackModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, submitting]);

  const effectivePagePath = presetPagePath || location.pathname || '/';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;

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
      const { isLocalFallback } = await submitFeedbackReport({
        userId: user.id,
        campaignId: campaign?.id ?? null,
        category,
        severity,
        title: cleanTitle,
        description: cleanDescription,
        pagePath: effectivePagePath,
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

      playSound('lock_click');
      setTitle('');
      setDescription('');
      setSeverity('medium');
      closeFeedbackModal();

      arcaneToast.success(
        isLocalFallback
          ? isTr
            ? 'Geri bildiriminiz yerel olarak kaydedildi.'
            : 'Feedback saved locally on this device.'
          : isTr
            ? 'Geri bildiriminiz GM ve geliştirici ekibine iletildi!'
            : 'Your feedback has been submitted!'
      );
    } catch (err) {
      console.error('Error submitting feedback:', err);
      arcaneToast.error(
        isTr
          ? 'Geri bildirim gönderilirken bir hata oluştu.'
          : 'Failed to submit feedback.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => {
            if (!submitting) closeFeedbackModal();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm font-inter"
        >
          <motion.div
            data-testid="quick-feedback-modal"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-[#0e1017] border border-amber-500/40 shadow-[0_24px_64px_rgba(0,0,0,0.9)] overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-amber-900/35 bg-black/40 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/40 flex items-center justify-center text-sky-300 shrink-0">
                  <MessageSquarePlus size={18} />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-cinzel font-extrabold text-amber-100 tracking-wide">
                    {isTr ? 'HIZLI GERİ BİLDİRİM' : 'QUICK FEEDBACK'}
                  </h2>
                  <p className="text-[11px] text-stone-400">
                    {isTr
                      ? 'Hata bildirin veya geliştirme önerisi paylaşın.'
                      : 'Report a bug or suggest a new feature.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => !submitting && closeFeedbackModal()}
                aria-label={isTr ? 'Kapat' : 'Close'}
                className="p-1.5 rounded-xl text-stone-400 hover:text-amber-200 hover:bg-white/5 border border-transparent hover:border-amber-900/40 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Body Form */}
            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {/* Category Selector */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-cinzel font-bold text-amber-200/80 uppercase tracking-wider">
                  {isTr ? 'Bildirim Türü' : 'Category'}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    data-testid="quick-feedback-cat-bug"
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
                    data-testid="quick-feedback-cat-suggestion"
                    onClick={() => setCategory('suggestion')}
                    className={`px-3 py-2 rounded-xl border text-xs font-cinzel font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      category === 'suggestion'
                        ? 'bg-amber-500/20 border-amber-500/55 text-amber-200 shadow-sm'
                        : 'bg-black/45 border-amber-900/30 text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    <Lightbulb size={14} className={category === 'suggestion' ? 'text-amber-400' : ''} />
                    <span>{isTr ? 'Öneri' : 'Idea'}</span>
                  </button>

                  <button
                    type="button"
                    data-testid="quick-feedback-cat-general"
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

              {/* Severity (Bugs only) */}
              {category === 'bug' && (
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-cinzel font-bold text-amber-200/80 uppercase tracking-wider">
                    {isTr ? 'Önem Derecesi' : 'Severity'}
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {SEVERITIES.map((sev) => (
                      <button
                        key={sev.key}
                        type="button"
                        data-testid={`quick-feedback-sev-${sev.key}`}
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

              {/* Title */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-cinzel font-bold text-amber-200/80 uppercase tracking-wider">
                  {isTr ? 'Başlık' : 'Title'}
                </label>
                <input
                  type="text"
                  data-testid="quick-feedback-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={160}
                  required
                  placeholder={
                    category === 'bug'
                      ? isTr
                        ? 'Örn: Mobilde büyü ağacı yakınlaştırması takılıyor'
                        : 'e.g. Spell tree zoom freezes on mobile'
                      : isTr
                        ? 'Örn: Zar tepsisine avantaj/dezavantaj düğmesi eklensin'
                        : 'e.g. Add advantage/disadvantage toggle to dice tray'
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
                  data-testid="quick-feedback-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={4}
                  maxLength={4000}
                  required
                  placeholder={
                    category === 'bug'
                      ? isTr
                        ? 'Ne olduğunu, nasıl tekrar edilebileceğini ve beklenen davranışı yazın...'
                        : 'Describe what happened, steps to reproduce, and expected behavior...'
                      : isTr
                        ? 'Önerinizin oyunu veya arayüzü nasıl iyileştireceğini paylaşın...'
                        : 'Share how this idea improves gameplay or the interface...'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/55 border border-amber-900/35 focus:border-amber-500/60 focus:outline-none text-xs sm:text-sm text-amber-100 placeholder:text-stone-500 resize-y"
                />
              </div>

              {/* Auto-captured Context Strip */}
              <div className="rounded-xl bg-black/45 border border-amber-900/25 px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-stone-400">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin size={12} className="text-amber-400" />
                  <span>
                    {isTr ? 'Sayfa:' : 'Page:'}{' '}
                    <code className="text-amber-200">{effectivePagePath}</code>
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MonitorSmartphone size={12} className="text-sky-400" />
                  <span>{platformInfo}</span>
                </span>
              </div>

              {/* Footer Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-amber-900/25">
                <Link
                  to="/feedback"
                  onClick={() => closeFeedbackModal()}
                  className="inline-flex items-center gap-1.5 text-xs font-cinzel font-bold text-amber-300/90 hover:text-amber-200 transition-colors"
                >
                  <ExternalLink size={13} />
                  <span>{isTr ? 'Tüm Bildirimleri Gör' : 'View All Reports'}</span>
                </Link>

                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => closeFeedbackModal()}
                    disabled={submitting}
                    className="px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700/60 text-stone-300 text-xs font-cinzel font-bold cursor-pointer disabled:opacity-50"
                  >
                    {isTr ? 'İptal' : 'Cancel'}
                  </button>

                  <button
                    type="submit"
                    data-testid="quick-feedback-submit-btn"
                    disabled={submitting}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-600/80 to-amber-500/80 hover:from-amber-500 hover:to-amber-400 text-black text-xs font-cinzel font-extrabold flex items-center gap-1.5 shadow-lg shadow-amber-950/50 transition-all cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>{isTr ? 'Gönderiliyor...' : 'Sending...'}</span>
                      </>
                    ) : (
                      <>
                        <Send size={14} />
                        <span>{isTr ? 'Gönder' : 'Submit'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
