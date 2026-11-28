import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env?.VITE_SUPABASE_URL || 'https://placeholder.supabase.co';
const supabaseAnonKey = import.meta.env?.VITE_SUPABASE_ANON_KEY || 'placeholder-key';

export interface InitialAuthCallback {
  type: string | null;
  hasAccessToken: boolean;
  hasCode: boolean;
  tokenHash: string | null;
  error: string | null;
  errorCode: string | null;
  errorDescription: string | null;
}

const EMPTY_AUTH_CALLBACK: InitialAuthCallback = {
  type: null,
  hasAccessToken: false,
  hasCode: false,
  tokenHash: null,
  error: null,
  errorCode: null,
  errorDescription: null,
};

export function parseAuthCallbackFromUrl(urlStr?: string): InitialAuthCallback {
  try {
    const target = urlStr ?? (typeof window !== 'undefined' ? window.location.href : '');
    if (!target) return { ...EMPTY_AUTH_CALLBACK };

    const url = new URL(target);
    const rawHash = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
    const hashParams = new URLSearchParams(rawHash);
    const searchParams = url.searchParams;

    return {
      type: hashParams.get('type') || searchParams.get('type') || null,
      hasAccessToken: Boolean(hashParams.get('access_token')),
      hasCode: Boolean(searchParams.get('code')),
      tokenHash: searchParams.get('token_hash') || hashParams.get('token_hash') || null,
      error: hashParams.get('error') || searchParams.get('error') || null,
      errorCode: hashParams.get('error_code') || searchParams.get('error_code') || null,
      errorDescription:
        hashParams.get('error_description') || searchParams.get('error_description') || null,
    };
  } catch {
    return { ...EMPTY_AUTH_CALLBACK };
  }
}

// Capture auth hash/query callback state synchronously before GoTrue clears the URL hash
export const INITIAL_AUTH_CALLBACK: InitialAuthCallback = parseAuthCallbackFromUrl();

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    detectSessionInUrl: true,
    persistSession: true,
    autoRefreshToken: true,
  },
});

export function getAuthRedirectUrl(path = ''): string | undefined {
  const envSiteUrl = (import.meta.env?.VITE_SITE_URL as string | undefined)?.trim();
  const baseUrl = envSiteUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  if (!baseUrl) return undefined;

  const normalizedBase = baseUrl.replace(/\/+$/, '');
  if (path && path !== '/') {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    return `${normalizedBase}${normalizedPath}`;
  }
  return normalizedBase;
}

export const isSupabaseConfigured = () => {
  return supabaseUrl !== 'https://placeholder.supabase.co' && supabaseAnonKey !== 'placeholder-key';
};

export const isSupabaseOffline = () => !isSupabaseConfigured();
