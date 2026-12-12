import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef, type ReactNode } from 'react';
import type { EmailOtpType, Session } from '@supabase/supabase-js';
import type { Profile, Locale, UserRole } from '../lib/types';
import { supabase, getAuthRedirectUrl, INITIAL_AUTH_CALLBACK, type InitialAuthCallback } from '../lib/supabase';
import { arcaneToast } from '../lib/toast';
import { clearTableMessages } from '../lib/tableChannel';

const SUPPORTED_OTP_TYPES: ReadonlySet<EmailOtpType> = new Set([
  'recovery',
  'signup',
  'email',
  'magiclink',
  'invite',
  'email_change',
]);

// Deduplicate one-time token_hash OTP verification across React StrictMode double-mounts
let tokenHashVerifyPromise: Promise<{ session: Session | null; error: Error | null }> | null = null;

interface AuthState {
  user: { id: string; email: string } | null;
  profile: Profile | null;
  isAdmin: boolean;
  isGM: boolean;
  loading: boolean;
  locale: Locale;
  isPasswordRecovery: boolean;
  clearPasswordRecovery: () => void;
  authCallbackError: string | null;
  clearAuthCallbackError: () => void;
  setLocale: (l: Locale) => void;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, username: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  signOut: () => Promise<void>;
}

function formatAuthCallbackError(callback: InitialAuthCallback): string | null {
  if (!callback.error && !callback.errorCode && !callback.errorDescription) {
    return null;
  }
  if (
    callback.errorCode === 'otp_expired' ||
    (callback.errorDescription && /expired|invalid/i.test(callback.errorDescription))
  ) {
    return 'E-posta onay bağlantısının süresi dolmuş veya daha önce kullanılmış. Hesabınız onaylandıysa doğrudan giriş yapabilirsiniz.';
  }
  return callback.errorDescription || callback.error || 'E-posta doğrulama bağlantısı geçersiz.';
}

const AuthContext = createContext<AuthState | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

const LOCALE_STORAGE_KEY = 'dnd_locale';

function detectInitialLocale(): Locale {
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved === 'tr' || saved === 'en') {
      return saved;
    }
  } catch {
    // ignore storage access issues
  }
  if (typeof navigator !== 'undefined') {
    const lang = navigator.language?.toLowerCase() ?? '';
    if (lang.startsWith('tr')) {
      return 'tr';
    }
  }
  return 'en';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<{ id: string; email: string } | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [locale, setLocale] = useState<Locale>(() => detectInitialLocale());
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(
    () =>
      INITIAL_AUTH_CALLBACK.type === 'recovery' &&
      !INITIAL_AUTH_CALLBACK.error &&
      !INITIAL_AUTH_CALLBACK.errorCode
  );
  const [authCallbackError, setAuthCallbackError] = useState<string | null>(() =>
    formatAuthCallbackError(INITIAL_AUTH_CALLBACK)
  );
  const localeRef = useRef<Locale>(locale);
  const signupToastShownRef = useRef(false);
  useEffect(() => {
    localeRef.current = locale;
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // ignore storage errors
    }
  }, [locale]);

  const clearPasswordRecovery = useCallback(() => {
    setIsPasswordRecovery(false);
  }, []);

  const clearAuthCallbackError = useCallback(() => {
    setAuthCallbackError(null);
  }, []);

  const isAdmin = profile?.role === 'admin';
  const isGM = profile?.role === 'gm' || profile?.role === 'admin';

  // In-flight profile fetch deduplication map
  const inFlightProfileFetchRef = useRef<Map<string, Promise<Profile | null>>>(new Map());

  const fetchProfile = useCallback(async (userId: string, email?: string, metaUsername?: string, metaLocale?: string) => {
    if (inFlightProfileFetchRef.current.has(userId)) {
      return inFlightProfileFetchRef.current.get(userId);
    }

    const fetchPromise = (async () => {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .maybeSingle();

        if (error) {
          console.error('Error fetching profile:', error);
        }

        if (data) {
          let effectiveProfile: Profile = data;
          if (data.role === 'player') {
            try {
              const { data: gmMemberships } = await supabase
                .from('campaign_members')
                .select('role')
                .eq('profile_id', userId)
                .eq('role', 'gm')
                .limit(1);
              if (gmMemberships && gmMemberships.length > 0) {
                effectiveProfile = { ...data, role: 'gm' };
              }
            } catch {
              // ignore
            }
          }
          setProfile(effectiveProfile);
          if (effectiveProfile.locale) {
            setLocale(effectiveProfile.locale as Locale);
          }
          return effectiveProfile;
        } else {
          console.warn('Profile record missing for user, creating default profile...');
          const role: UserRole = 'player';

          const effectiveLocale: Locale =
            metaLocale === 'tr' || metaLocale === 'en' ? metaLocale : localeRef.current;
          const username = metaUsername?.trim() || (email ? email.split('@')[0] : 'Adventurer');
          const { data: newProfile, error: insertError } = await supabase
            .from('profiles')
            .insert({
              id: userId,
              username,
              role,
              locale: effectiveLocale,
            })
            .select()
            .single();

          if (!insertError && newProfile) {
            setProfile(newProfile);
            if (newProfile.locale) {
              setLocale(newProfile.locale as Locale);
            }
            return newProfile;
          } else {
            setProfile(null);
            return null;
          }
        }
      } catch (err) {
        console.error('Failed to load profile:', err);
        setProfile(null);
        return null;
      } finally {
        setLoading(false);
        inFlightProfileFetchRef.current.delete(userId);
      }
    })();

    inFlightProfileFetchRef.current.set(userId, fetchPromise);
    return fetchPromise;
  }, []);

  // Listen for auth state changes with de-duplicated initial session
  useEffect(() => {
    let isMounted = true;
    const safetyTimer = setTimeout(() => {
      if (isMounted) {
        setLoading(false);
      }
    }, 6000);

    // Strip processed auth error params from URL so page refreshes do not replay stale errors
    if (
      typeof window !== 'undefined' &&
      (INITIAL_AUTH_CALLBACK.error ||
        INITIAL_AUTH_CALLBACK.errorCode ||
        INITIAL_AUTH_CALLBACK.errorDescription)
    ) {
      try {
        const currentUrl = new URL(window.location.href);
        currentUrl.searchParams.delete('error');
        currentUrl.searchParams.delete('error_code');
        currentUrl.searchParams.delete('error_description');

        if (currentUrl.hash) {
          const hashParams = new URLSearchParams(currentUrl.hash.slice(1));
          hashParams.delete('error');
          hashParams.delete('error_code');
          hashParams.delete('error_description');
          const nextHash = hashParams.toString();
          currentUrl.hash = nextHash ? `#${nextHash}` : '';
        }

        window.history.replaceState(window.history.state, '', currentUrl.toString());
      } catch {
        // ignore history API errors
      }
    }

    const handleAuthenticatedSession = async (sessionUser: {
      id: string;
      email?: string;
      user_metadata?: Record<string, unknown>;
    }) => {
      setUser({ id: sessionUser.id, email: sessionUser.email ?? '' });
      if (INITIAL_AUTH_CALLBACK.type === 'signup' && !signupToastShownRef.current) {
        signupToastShownRef.current = true;
        arcaneToast.success("E-posta adresiniz doğrulandı! Yggdrasil'e hoş geldiniz.", 'EMAIL VERIFIED');
      }
      const metaUsername =
        typeof sessionUser.user_metadata?.username === 'string'
          ? sessionUser.user_metadata.username
          : undefined;
      const metaLocale =
        typeof sessionUser.user_metadata?.locale === 'string'
          ? sessionUser.user_metadata.locale
          : undefined;
      await fetchProfile(sessionUser.id, sessionUser.email, metaUsername, metaLocale);
    };

    const checkSession = async () => {
      try {
        // Handle Supabase token_hash OTP email confirmation / password recovery links cleanly
        const otpType = INITIAL_AUTH_CALLBACK.type as EmailOtpType | null;
        if (INITIAL_AUTH_CALLBACK.tokenHash && otpType && SUPPORTED_OTP_TYPES.has(otpType)) {
          if (typeof window !== 'undefined') {
            try {
              const cleanUrl = new URL(window.location.href);
              cleanUrl.searchParams.delete('token_hash');
              cleanUrl.searchParams.delete('type');
              window.history.replaceState(window.history.state, '', cleanUrl.toString());
            } catch {
              // ignore history API errors
            }
          }

          if (!tokenHashVerifyPromise) {
            tokenHashVerifyPromise = supabase.auth
              .verifyOtp({
                token_hash: INITIAL_AUTH_CALLBACK.tokenHash,
                type: otpType,
              })
              .then(({ data, error }) => ({
                session: data.session ?? null,
                error: error ? new Error(error.message) : null,
              }));
          }

          const { session: verifiedSession, error: verifyError } = await tokenHashVerifyPromise;
          if (!isMounted) return;

          if (verifyError || !verifiedSession?.user) {
            setUser(null);
            setProfile(null);
            setIsPasswordRecovery(false);
            setAuthCallbackError(
              'E-posta onay veya şifre sıfırlama bağlantısının süresi dolmuş ya da geçersiz. Lütfen yeni bir bağlantı isteyin.'
            );
            setLoading(false);
            return;
          }

          if (otpType === 'recovery') {
            setIsPasswordRecovery(true);
          }
          await handleAuthenticatedSession(verifiedSession.user);
          return;
        }

        const { data: { session } } = await supabase.auth.getSession();
        if (!isMounted) return;

        // Strip trailing bare '#' left behind when GoTrue clears window.location.hash
        if (typeof window !== 'undefined' && window.location.href.endsWith('#')) {
          try {
            window.history.replaceState(window.history.state, '', window.location.href.slice(0, -1));
          } catch {
            // ignore history API errors
          }
        }

        if (session?.user) {
          await handleAuthenticatedSession(session.user);
        } else {
          setUser(null);
          setProfile(null);
          setIsPasswordRecovery(false);
          if (INITIAL_AUTH_CALLBACK.type === 'recovery') {
            setAuthCallbackError(
              (prev) =>
                prev ??
                'Password reset link is invalid or has expired. Please request a new recovery email.'
            );
          }
          setLoading(false);
        }
      } catch (err) {
        console.error('Error checking auth session:', err);
        if (isMounted) setLoading(false);
      } finally {
        clearTimeout(safetyTimer);
      }
    };

    checkSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!isMounted) return;
      // Skip redundant initial event since checkSession handles it with local cache
      if (event === 'INITIAL_SESSION') return;

      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }

      if (session?.user) {
        await handleAuthenticatedSession(session.user);
      } else {
        setUser(null);
        setProfile(null);
        setIsPasswordRecovery(false);
        setLoading(false);
      }
    });

    return () => {
      isMounted = false;
      clearTimeout(safetyTimer);
      subscription.unsubscribe();
    };
  }, [fetchProfile]);

  // Subscribe to live role changes on profiles and campaign_members for the current user
  useEffect(() => {
    if (!user?.id) return;

    const channel = supabase
      .channel(`auth-role-sync-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'profiles',
          filter: `id=eq.${user.id}`,
        },
        () => {
          fetchProfile(user.id, user.email);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'campaign_members',
          filter: `profile_id=eq.${user.id}`,
        },
        () => {
          fetchProfile(user.id, user.email);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, user?.email, fetchProfile]);

  const handleSetLocale = useCallback(async (newLocale: Locale) => {
    setLocale(newLocale);
    if (user) {
      try {
        await supabase
          .from('profiles')
          .update({ locale: newLocale })
          .eq('id', user.id);
      } catch (err) {
        console.error('Failed to save locale preference:', err);
      }
    }
  }, [user]);

  const signIn = useCallback(async (email: string, password: string) => {
    setLoading(true);
    setAuthCallbackError(null);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setLoading(false);
      throw error;
    }
  }, []);

  const signUp = useCallback(async (email: string, password: string, username: string) => {
    setLoading(true);
    const emailRedirectTo = getAuthRedirectUrl();
    // 1. Sign up user in Supabase auth (persist username & locale in metadata so it survives email confirmation)
    const { data, error: authError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        ...(emailRedirectTo ? { emailRedirectTo } : {}),
        data: {
          username: username.trim(),
          locale,
        },
      },
    });
    if (authError) {
      setLoading(false);
      throw authError;
    }
    if (!data.user) {
      setLoading(false);
      throw new Error('Sign up failed: no user returned.');
    }

    // If Supabase "Confirm email" is enabled, data.session is null until the user clicks the email link.
    // Do not attempt an unauthenticated profiles insert (which would fail RLS and cause repeated clicks/rate-limits);
    // fetchProfile will automatically create the profile row upon first confirmed sign-in.
    if (!data.session) {
      setLoading(false);
      throw new Error('CONFIRM_EMAIL_REQUIRED');
    }

    // 2. Client fallback insert always uses 'player'; handle_new_user() trigger handles first-user admin server-side
    const role: UserRole = 'player';

    // 3. Create profile in database (ignoreDuplicates preserves trigger-assigned role if already created)
    const { error: profileError } = await supabase.from('profiles').upsert(
      {
        id: data.user.id,
        username: username.trim() || email.split('@')[0],
        role,
        locale,
      },
      { onConflict: 'id', ignoreDuplicates: true }
    );

    if (profileError) {
      setLoading(false);
      throw profileError;
    }
  }, [locale]);

  const requestPasswordReset = useCallback(async (email: string) => {
    setAuthCallbackError(null);
    const redirectTo = getAuthRedirectUrl('/reset-password');
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      ...(redirectTo ? { redirectTo } : {}),
    });
    if (error) {
      throw error;
    }
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    setAuthCallbackError(null);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      throw error;
    }
    setIsPasswordRecovery(false);
  }, []);

  const signOut = useCallback(async () => {
    setLoading(true);
    clearTableMessages();
    try {
      localStorage.removeItem('dnd_active_character_id');
    } catch {
      // ignore
    }
    try {
      await supabase.auth.signOut();
      setUser(null);
      setProfile(null);
      setIsPasswordRecovery(false);
    } catch (err) {
      console.error('Error signing out:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const value = useMemo<AuthState>(() => ({
    user,
    profile,
    isAdmin,
    isGM,
    loading,
    locale,
    isPasswordRecovery,
    clearPasswordRecovery,
    authCallbackError,
    clearAuthCallbackError,
    setLocale: handleSetLocale,
    signIn,
    signUp,
    requestPasswordReset,
    updatePassword,
    signOut,
  }), [user, profile, isAdmin, isGM, loading, locale, isPasswordRecovery, clearPasswordRecovery, authCallbackError, clearAuthCallbackError, handleSetLocale, signIn, signUp, requestPasswordReset, updatePassword, signOut]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

