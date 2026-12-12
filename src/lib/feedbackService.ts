import { supabase, isSupabaseOffline } from './supabase';
import { notifyFeedbackUpdated } from './feedbackChannel';
import type {
  FeedbackCategory,
  FeedbackReport,
  FeedbackSeverity,
  FeedbackStatus,
  Profile,
} from './types';

const LOCAL_FEEDBACK_KEY = 'dnd_feedback_reports_local';

const FEEDBACK_SELECT =
  '*, profile:profiles!feedback_reports_profile_id_fkey(id, username, role, avatar_url)';

function isMissingTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  if (err.code === '42P01' || err.code === 'PGRST205') return true;
  const msg = (err.message || '').toLowerCase();
  return msg.includes('does not exist') || msg.includes('schema cache');
}

export function detectClientPlatform(): string {
  if (typeof window === 'undefined') return 'Unknown';

  const width = window.innerWidth;
  const height = window.innerHeight;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';

  const formFactor = width < 768 ? 'Mobile' : width < 1100 ? 'Tablet' : 'Desktop';

  let os = 'Web';
  if (/Android/i.test(ua)) {
    os = 'Android';
  } else if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) {
    os = 'iPadOS';
  } else if (/iPhone|iPod/i.test(ua)) {
    os = 'iOS';
  } else if (/Windows/i.test(ua)) {
    os = 'Windows';
  } else if (/Mac/i.test(ua)) {
    os = 'macOS';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux';
  }

  return `${formFactor} (${width}×${height} • ${os})`;
}

function readLocalReports(): FeedbackReport[] {
  try {
    const raw = localStorage.getItem(LOCAL_FEEDBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as FeedbackReport[]) : [];
  } catch {
    return [];
  }
}

function writeLocalReports(reports: FeedbackReport[]): void {
  try {
    localStorage.setItem(LOCAL_FEEDBACK_KEY, JSON.stringify(reports));
  } catch {
    // ignore storage quota errors
  }
}

export async function fetchFeedbackReports(params: {
  userId: string;
  isGM: boolean;
}): Promise<{ reports: FeedbackReport[]; isLocalFallback: boolean }> {
  const { userId, isGM } = params;

  if (isSupabaseOffline()) {
    const local = readLocalReports();
    const scoped = isGM ? local : local.filter((r) => r.profile_id === userId);
    return { reports: scoped, isLocalFallback: true };
  }

  let query = supabase
    .from('feedback_reports')
    .select(FEEDBACK_SELECT)
    .order('created_at', { ascending: false });

  if (!isGM) {
    query = query.eq('profile_id', userId);
  }

  const { data, error } = await query;

  if (error) {
    if (isMissingTableError(error)) {
      const local = readLocalReports();
      const scoped = isGM ? local : local.filter((r) => r.profile_id === userId);
      return { reports: scoped, isLocalFallback: true };
    }
    throw error;
  }

  const rows = (data as unknown as FeedbackReport[]) || [];
  const safeRows = isGM ? rows : rows.filter((r) => r.profile_id === userId);
  return { reports: safeRows, isLocalFallback: false };
}

export interface SubmitFeedbackInput {
  userId: string;
  campaignId: string | null;
  category: FeedbackCategory;
  severity: FeedbackSeverity;
  title: string;
  description: string;
  pagePath: string;
  platform: string;
  authorProfile?: Pick<Profile, 'id' | 'username' | 'role' | 'avatar_url'> | null;
}

export async function submitFeedbackReport(
  input: SubmitFeedbackInput
): Promise<{ report: FeedbackReport; isLocalFallback: boolean }> {
  const nowIso = new Date().toISOString();
  const cleanTitle = input.title.trim();
  const cleanDescription = input.description.trim();
  const cleanPagePath = input.pagePath.trim() || '/';
  const effectiveSeverity: FeedbackSeverity = input.category === 'bug' ? input.severity : 'medium';

  const createLocalReport = (): FeedbackReport => {
    const newReport: FeedbackReport = {
      id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `local-fb-${Date.now()}`,
      profile_id: input.userId,
      campaign_id: input.campaignId,
      category: input.category,
      severity: effectiveSeverity,
      status: 'open',
      title: cleanTitle,
      description: cleanDescription,
      page_path: cleanPagePath,
      platform: input.platform,
      admin_response: null,
      resolved_by: null,
      created_at: nowIso,
      updated_at: nowIso,
      profile: input.authorProfile ?? undefined,
    };
    const existing = readLocalReports();
    writeLocalReports([newReport, ...existing]);
    notifyFeedbackUpdated();
    return newReport;
  };

  if (isSupabaseOffline()) {
    return { report: createLocalReport(), isLocalFallback: true };
  }

  const { data, error } = await supabase
    .from('feedback_reports')
    .insert({
      profile_id: input.userId,
      campaign_id: input.campaignId,
      category: input.category,
      severity: effectiveSeverity,
      status: 'open',
      title: cleanTitle,
      description: cleanDescription,
      page_path: cleanPagePath,
      platform: input.platform,
    })
    .select(FEEDBACK_SELECT)
    .single();

  if (error) {
    if (isMissingTableError(error)) {
      return { report: createLocalReport(), isLocalFallback: true };
    }
    throw error;
  }

  notifyFeedbackUpdated();
  return {
    report: data as unknown as FeedbackReport,
    isLocalFallback: false,
  };
}

export async function updateFeedbackReport(
  id: string,
  patch: {
    status?: FeedbackStatus;
    admin_response?: string | null;
    resolved_by?: string | null;
  },
  opts?: { useLocalFallback?: boolean }
): Promise<{ report: FeedbackReport | null; isLocalFallback: boolean }> {
  const nowIso = new Date().toISOString();

  const updateLocal = (): FeedbackReport | null => {
    const existing = readLocalReports();
    let updatedItem: FeedbackReport | null = null;
    const next = existing.map((item) => {
      if (item.id !== id) return item;
      updatedItem = {
        ...item,
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.admin_response !== undefined ? { admin_response: patch.admin_response } : {}),
        ...(patch.resolved_by !== undefined ? { resolved_by: patch.resolved_by } : {}),
        updated_at: nowIso,
      };
      return updatedItem;
    });
    writeLocalReports(next);
    notifyFeedbackUpdated();
    return updatedItem;
  };

  if (opts?.useLocalFallback || isSupabaseOffline()) {
    return { report: updateLocal(), isLocalFallback: true };
  }

  const { data, error } = await supabase
    .from('feedback_reports')
    .update({
      ...patch,
      updated_at: nowIso,
    })
    .eq('id', id)
    .select(FEEDBACK_SELECT)
    .single();

  if (error) {
    if (isMissingTableError(error)) {
      return { report: updateLocal(), isLocalFallback: true };
    }
    throw error;
  }

  notifyFeedbackUpdated();
  return {
    report: (data as unknown as FeedbackReport) ?? null,
    isLocalFallback: false,
  };
}

export async function deleteFeedbackReport(
  id: string,
  params: { userId: string; isGM: boolean; useLocalFallback?: boolean }
): Promise<{ isLocalFallback: boolean }> {
  const { userId, isGM, useLocalFallback } = params;

  const deleteLocal = () => {
    const existing = readLocalReports();
    const next = existing.filter((item) => {
      if (item.id !== id) return true;
      if (!isGM && item.profile_id !== userId) return true;
      return false;
    });
    writeLocalReports(next);
    notifyFeedbackUpdated();
  };

  if (useLocalFallback || isSupabaseOffline()) {
    deleteLocal();
    return { isLocalFallback: true };
  }

  let query = supabase.from('feedback_reports').delete().eq('id', id);
  if (!isGM) {
    query = query.eq('profile_id', userId);
  }

  const { error } = await query;
  if (error) {
    if (isMissingTableError(error)) {
      deleteLocal();
      return { isLocalFallback: true };
    }
    throw error;
  }

  notifyFeedbackUpdated();
  return { isLocalFallback: false };
}
