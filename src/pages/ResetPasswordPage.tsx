import { useState, useEffect, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Flame,
  Shield,
  Scroll,
  KeyRound,
  Mail,
  MailCheck,
  Lock,
  Eye,
  EyeOff,
  ShieldCheck,
  CheckCircle2,
  ArrowLeft,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { INITIAL_AUTH_CALLBACK, isSupabaseConfigured } from '../lib/supabase';
import { arcaneToast } from '../lib/toast';
import { playSound } from '../lib/audio';
import { ArcaneLoadingFallback } from '../components/common/ArcaneLoadingFallback';
import { PasswordStrengthMeter } from '../components/auth/PasswordStrengthMeter';

type ResetStep = 'request' | 'email_sent' | 'update' | 'success';

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const {
    user,
    loading,
    isPasswordRecovery,
    clearPasswordRecovery,
    authCallbackError,
    clearAuthCallbackError,
    requestPasswordReset,
    updatePassword,
    signOut,
  } = useAuth();

  const [step, setStep] = useState<ResetStep>('request');
  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  if (
    loading &&
    (INITIAL_AUTH_CALLBACK.hasAccessToken ||
      INITIAL_AUTH_CALLBACK.hasCode ||
      Boolean(INITIAL_AUTH_CALLBACK.tokenHash))
  ) {
    return (
      <ArcaneLoadingFallback
        fullScreen
        message="VERIFYING RECOVERY SEAL..."
        subMessage="Attuning your cipher forge"
      />
    );
  }

  const supabaseReady = isSupabaseConfigured();

  const activeView: ResetStep =
    step === 'success'
      ? 'success'
      : isPasswordRecovery || Boolean(user)
        ? 'update'
        : step === 'email_sent'
          ? 'email_sent'
          : 'request';

  const displayError = error || (activeView === 'request' ? authCallbackError : null);

  const handleRequestReset = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    clearAuthCallbackError();

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please enter your traveler email address.');
      return;
    }

    setSubmitting(true);
    try {
      playSound('lock_click');
      await requestPasswordReset(trimmedEmail);
      playSound('unlock');
      setStep('email_sent');
      setCooldown(60);
    } catch (err: unknown) {
      playSound('stone_tap');
      const rawMsg = err instanceof Error ? err.message : 'Unable to send recovery email.';
      if (/rate limit/i.test(rawMsg)) {
        setError(
          'Email rate limit exceeded. Please wait a few minutes before requesting another recovery seal.'
        );
      } else {
        setError(rawMsg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || submitting || !email.trim()) return;
    setError('');
    setSubmitting(true);
    try {
      playSound('lock_click');
      await requestPasswordReset(email.trim());
      playSound('unlock');
      setCooldown(60);
      arcaneToast.info('A fresh recovery seal has been dispatched to your inbox.', 'SEAL DISPATCHED');
    } catch (err: unknown) {
      playSound('stone_tap');
      const rawMsg = err instanceof Error ? err.message : 'Unable to resend recovery email.';
      setError(
        /rate limit/i.test(rawMsg)
          ? 'Email rate limit exceeded. Please wait a few minutes before trying again.'
          : rawMsg
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdatePassword = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    clearAuthCallbackError();

    if (newPassword.length < 6) {
      playSound('stone_tap');
      setError('New password must contain at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      playSound('stone_tap');
      setError('Passwords do not match. Please re-enter both fields.');
      return;
    }

    setSubmitting(true);
    try {
      playSound('lock_click');
      await updatePassword(newPassword);
      playSound('unlock');
      arcaneToast.success('Your password has been updated successfully.', 'CIPHER REFORGED');
      setStep('success');
    } catch (err: unknown) {
      playSound('stone_tap');
      setError(err instanceof Error ? err.message : 'Failed to update password. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEnterRealm = () => {
    playSound('paper_flip');
    clearPasswordRecovery();
    navigate('/', { replace: true });
  };

  const handleSwitchAccount = async () => {
    playSound('paper_flip');
    clearPasswordRecovery();
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-dvh-screen w-full flex bg-[#08090c] arcane-bg relative overflow-hidden">
      {/* Left Column: Dark Fantasy Lore Artwork & Recovery Protocol */}
      <div className="hidden lg:flex lg:w-1/2 relative bg-[#0e1017] overflow-hidden flex-col justify-between p-12 border-r border-amber-900/30">
        <div
          className="absolute inset-0 bg-cover bg-center bg-no-repeat transition-transform duration-[20s] hover:scale-105 opacity-30 mix-blend-luminosity"
          style={{ backgroundImage: 'url(/assets/login-bg.webp)' }}
        />

        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-[#08090c]/60 to-[#08090c] pointer-events-none" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#08090c] via-transparent to-[#08090c]/70 pointer-events-none" />

        <div className="absolute top-1/4 left-1/4 w-80 h-80 rounded-full bg-amber-600/15 blur-[120px] pointer-events-none animate-ambient-float-1" />
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 rounded-full bg-rose-900/20 blur-[140px] pointer-events-none animate-ambient-float-2" />

        {/* Top Header */}
        <Link to="/login" className="relative z-10 flex items-center gap-3 w-fit group">
          <div className="w-11 h-11 rounded-2xl bg-amber-950/40 border border-amber-900/40 flex items-center justify-center text-amber-400 shadow-md group-hover:border-amber-500/60 transition-colors">
            <Flame size={22} className="animate-candle-flicker" />
          </div>
          <div>
            <span className="font-cinzel text-base font-extrabold text-amber-100 tracking-wider uppercase group-hover:text-amber-300 transition-colors">
              YGGDRASIL • REALM
            </span>
            <p className="text-[10px] font-cinzel text-amber-200/60 tracking-wider">
              GRIMDARK FANTASY EXPEDITION OS
            </p>
          </div>
        </Link>

        {/* Bottom Recovery Lore Box (Double-Bezel) */}
        <div className="relative z-10 double-bezel">
          <div className="double-bezel-core p-6 space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-amber-900/25">
              <div className="flex items-center gap-2 text-xs font-cinzel text-amber-300 font-bold">
                <Scroll size={15} />
                <span>ARCANE RECOVERY PROTOCOL</span>
              </div>
              <span className="text-[10px] font-cinzel text-amber-400 flex items-center gap-1 font-semibold">
                <Shield size={12} />
                ENCRYPTED SEAL
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs font-inter text-stone-300">
              <div className="p-2.5 rounded-xl bg-black/40 border border-amber-900/20">
                <div className="text-[10px] font-cinzel font-bold text-amber-400 uppercase mb-1">
                  01 • Summon Seal
                </div>
                <p className="text-[11px] text-stone-400 leading-relaxed">
                  Request a time-limited recovery link dispatched to your guild email.
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-black/40 border border-amber-900/20">
                <div className="text-[10px] font-cinzel font-bold text-amber-400 uppercase mb-1">
                  02 • Reforge Cipher
                </div>
                <p className="text-[11px] text-stone-400 leading-relaxed">
                  Open the verified seal to set a fresh, hardened password for your account.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Column: Interactive Recovery Flow */}
      <div className="w-full lg:w-1/2 flex items-center justify-center relative p-6 sm:p-12 bg-[#08090c]">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_rgba(245,158,11,0.05)_0%,_rgba(8,9,12,1)_100%)] pointer-events-none" />

        <div className="w-full max-w-md relative z-10 flex flex-col items-center">
          {/* Mobile / Tablet Compact Brand Header */}
          <Link to="/login" className="lg:hidden flex items-center gap-2.5 mb-5">
            <div className="w-9 h-9 rounded-xl bg-amber-950/50 border border-amber-900/50 flex items-center justify-center text-amber-400">
              <Flame size={18} className="animate-candle-flicker" />
            </div>
            <span className="font-cinzel text-sm font-extrabold text-amber-100 tracking-wider uppercase">
              YGGDRASIL • REALM
            </span>
          </Link>

          <div className="w-full arcane-glass rounded-2xl p-7 sm:p-9 shadow-2xl border border-amber-900/35 bg-[#0e1017]/90 animate-fade-in-up">
            {!supabaseReady && (
              <div
                data-testid="supabase-config-warning"
                className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-950/35 px-3.5 py-2.5 text-xs font-inter text-amber-200"
              >
                <AlertTriangle size={15} className="text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Supabase environment variables (<code>VITE_SUPABASE_URL</code> /{' '}
                  <code>VITE_SUPABASE_ANON_KEY</code>) are not configured for this build.
                </span>
              </div>
            )}

            {/* VIEW 1: REQUEST PASSWORD RESET */}
            {activeView === 'request' && (
              <>
                <div className="text-center mb-6">
                  <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-900/40 text-amber-400 mb-3.5 shadow-md">
                    <KeyRound size={26} />
                  </div>
                  <div className="text-[10px] font-cinzel text-amber-400 uppercase tracking-widest mb-1">
                    ARCANE RECOVERY • STEP 1 OF 2
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-cinzel text-gold-gradient font-black tracking-wider uppercase">
                    REFORGE YOUR CIPHER
                  </h1>
                  <p className="text-stone-400 text-xs mt-1.5 font-inter tracking-wide">
                    Enter your traveler email to receive a password reset link
                  </p>
                </div>

                <form onSubmit={handleRequestReset} className="space-y-4">
                  <div className="space-y-1">
                    <label
                      htmlFor="reset-email"
                      className="text-[11px] font-cinzel text-amber-200/80 uppercase tracking-wider flex items-center justify-between"
                    >
                      <span>TRAVELER EMAIL</span>
                      <span className="text-stone-500 text-[9px] font-inter">REQUIRED</span>
                    </label>
                    <div className="relative">
                      <Mail
                        size={15}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-500"
                      />
                      <input
                        id="reset-email"
                        data-testid="reset-email-input"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="adventurer@yggdrasil.realm"
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-black/50 border border-amber-900/30 text-amber-100 placeholder:text-stone-600 font-inter text-xs focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500/30 shadow-inner transition-all duration-200"
                        required
                      />
                    </div>
                  </div>

                  {displayError && (
                    <p
                      data-testid="reset-error-message"
                      className="text-rose-300 text-xs font-inter text-center bg-rose-950/30 border border-rose-900/40 rounded-xl py-2 px-3 tracking-wide animate-fade-in-up"
                    >
                      {displayError}
                    </p>
                  )}

                  <button
                    type="submit"
                    data-testid="reset-request-submit"
                    disabled={submitting}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-600 via-amber-500 to-amber-400 text-black font-cinzel font-extrabold text-xs tracking-widest uppercase shadow-[0_0_20px_rgba(245,158,11,0.25)] hover:shadow-[0_0_30px_rgba(245,158,11,0.4)] hover:scale-[1.01] active:scale-[0.99] transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer mt-2"
                  >
                    {submitting ? (
                      <div className="w-5 h-5 border-2 border-black/30 border-t-black rounded-full animate-spin" />
                    ) : (
                      <>
                        <KeyRound size={15} />
                        SEND RECOVERY SEAL
                      </>
                    )}
                  </button>
                </form>

                <div className="flex items-center gap-3 my-5">
                  <div className="flex-1 h-px bg-gradient-to-r from-transparent via-amber-900/30 to-transparent" />
                  <span className="text-[10px] text-amber-200/40 font-cinzel uppercase tracking-widest">
                    OR
                  </span>
                  <div className="flex-1 h-px bg-gradient-to-r from-transparent via-amber-900/30 to-transparent" />
                </div>

                <div className="text-center">
                  <Link
                    to="/login"
                    data-testid="back-to-login-link"
                    onClick={() => {
                      playSound('paper_flip');
                      clearAuthCallbackError();
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-cinzel font-bold text-amber-400 hover:text-amber-200 underline underline-offset-4 transition-colors"
                  >
                    <ArrowLeft size={13} />
                    RETURN TO SANCTUM PORTAL
                  </Link>
                </div>
              </>
            )}

            {/* VIEW 2: EMAIL SENT CONFIRMATION */}
            {activeView === 'email_sent' && (
              <div className="text-center space-y-5">
                <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 shadow-[0_0_24px_rgba(16,185,129,0.2)]">
                  <MailCheck size={28} />
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] font-cinzel text-emerald-400 uppercase tracking-widest">
                    SEAL DISPATCHED
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-cinzel text-gold-gradient font-black tracking-wider uppercase">
                    CHECK YOUR INBOX
                  </h1>
                  <p className="text-stone-400 text-xs font-inter leading-relaxed">
                    We sent a password recovery link to
                  </p>
                  <div className="inline-block px-3.5 py-1.5 rounded-xl bg-amber-950/35 border border-amber-500/30 text-amber-200 font-mono text-xs">
                    {email.trim()}
                  </div>
                </div>

                <p className="text-xs text-stone-400 font-inter leading-relaxed bg-black/35 border border-amber-900/20 rounded-xl p-3">
                  Open the link in your email to return here and set a new password. If it does not appear within a minute, check your spam folder.
                </p>

                {error && (
                  <p
                    data-testid="reset-error-message"
                    className="text-rose-300 text-xs font-inter text-center bg-rose-950/30 border border-rose-900/40 rounded-xl py-2 px-3 tracking-wide"
                  >
                    {error}
                  </p>
                )}

                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    data-testid="reset-resend-btn"
                    onClick={handleResend}
                    disabled={cooldown > 0 || submitting}
                    className="w-full py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 font-cinzel font-bold text-xs tracking-wider uppercase transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <RefreshCw size={14} className={submitting ? 'animate-spin' : ''} />
                    {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend Recovery Seal'}
                  </button>

                  <div className="flex items-center justify-between text-xs pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        playSound('paper_flip');
                        setError('');
                        setStep('request');
                      }}
                      className="text-stone-400 hover:text-amber-200 font-inter underline underline-offset-4 cursor-pointer transition-colors"
                    >
                      Use a different email
                    </button>

                    <Link
                      to="/login"
                      data-testid="back-to-login-link"
                      onClick={() => playSound('paper_flip')}
                      className="text-amber-400 hover:text-amber-200 font-cinzel font-bold underline underline-offset-4 transition-colors"
                    >
                      SIGN IN
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {/* VIEW 3: UPDATE PASSWORD (RECOVERY OR AUTHENTICATED SESSION) */}
            {activeView === 'update' && (
              <>
                <div className="text-center mb-5">
                  <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-900/40 text-amber-400 mb-3.5 shadow-md">
                    <ShieldCheck size={26} />
                  </div>
                  <div className="text-[10px] font-cinzel text-amber-400 uppercase tracking-widest mb-1">
                    CIPHER FORGE • STEP 2 OF 2
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-cinzel text-gold-gradient font-black tracking-wider uppercase">
                    SET NEW PASSWORD
                  </h1>
                  <p className="text-stone-400 text-xs mt-1.5 font-inter tracking-wide">
                    Inscribe a strong new cipher to protect your guild chronicle
                  </p>
                </div>

                {user && !isPasswordRecovery && (
                  <div className="mb-4 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-950/30 border border-amber-500/25 text-[11px] font-inter text-stone-300">
                    <span className="truncate">Signed in as {user.email}</span>
                    <Link
                      to="/"
                      className="text-amber-400 hover:text-amber-200 font-cinzel font-bold shrink-0 whitespace-nowrap"
                    >
                      ← Dashboard
                    </Link>
                  </div>
                )}

                <form onSubmit={handleUpdatePassword} className="space-y-4">
                  {/* New Password */}
                  <div className="space-y-1">
                    <label
                      htmlFor="reset-new-password"
                      className="text-[11px] font-cinzel text-amber-200/80 uppercase tracking-wider flex items-center justify-between"
                    >
                      <span>NEW SECRET CIPHER</span>
                      <span className="text-stone-500 text-[9px] font-inter">MIN 6 CHARS</span>
                    </label>
                    <div className="relative">
                      <Lock
                        size={15}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-500"
                      />
                      <input
                        id="reset-new-password"
                        data-testid="reset-new-password-input"
                        type={showNewPassword ? 'text' : 'password'}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="••••••••••••"
                        className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-black/50 border border-amber-900/30 text-amber-100 placeholder:text-stone-600 font-inter text-xs focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500/30 shadow-inner transition-all duration-200"
                        required
                        minLength={6}
                      />
                      <button
                        type="button"
                        aria-label="Toggle new password visibility"
                        onClick={() => setShowNewPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-500 hover:text-amber-300 transition-colors cursor-pointer"
                      >
                        {showNewPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>

                  {/* Confirm Password */}
                  <div className="space-y-1">
                    <label
                      htmlFor="reset-confirm-password"
                      className="text-[11px] font-cinzel text-amber-200/80 uppercase tracking-wider flex items-center justify-between"
                    >
                      <span>CONFIRM NEW CIPHER</span>
                      <span className="text-stone-500 text-[9px] font-inter">REPEAT</span>
                    </label>
                    <div className="relative">
                      <Lock
                        size={15}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-500"
                      />
                      <input
                        id="reset-confirm-password"
                        data-testid="reset-confirm-password-input"
                        type={showConfirmPassword ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="••••••••••••"
                        className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-black/50 border border-amber-900/30 text-amber-100 placeholder:text-stone-600 font-inter text-xs focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500/30 shadow-inner transition-all duration-200"
                        required
                        minLength={6}
                      />
                      <button
                        type="button"
                        aria-label="Toggle confirm password visibility"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-500 hover:text-amber-300 transition-colors cursor-pointer"
                      >
                        {showConfirmPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>

                  <PasswordStrengthMeter
                    password={newPassword}
                    confirmPassword={confirmPassword}
                  />

                  {error && (
                    <p
                      data-testid="reset-error-message"
                      className="text-rose-300 text-xs font-inter text-center bg-rose-950/30 border border-rose-900/40 rounded-xl py-2 px-3 tracking-wide animate-fade-in-up"
                    >
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    data-testid="reset-update-submit"
                    disabled={submitting}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-600 via-amber-500 to-amber-400 text-black font-cinzel font-extrabold text-xs tracking-widest uppercase shadow-[0_0_20px_rgba(245,158,11,0.25)] hover:shadow-[0_0_30px_rgba(245,158,11,0.4)] hover:scale-[1.01] active:scale-[0.99] transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer mt-2"
                  >
                    {submitting ? (
                      <div className="w-5 h-5 border-2 border-black/30 border-t-black rounded-full animate-spin" />
                    ) : (
                      <>
                        <ShieldCheck size={15} />
                        SEAL NEW CIPHER
                      </>
                    )}
                  </button>
                </form>
              </>
            )}

            {/* VIEW 4: SUCCESS */}
            {activeView === 'success' && (
              <div className="text-center space-y-5">
                <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 shadow-[0_0_26px_rgba(16,185,129,0.25)]">
                  <CheckCircle2 size={28} />
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] font-cinzel text-emerald-400 uppercase tracking-widest">
                    SEAL COMPLETE
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-cinzel text-gold-gradient font-black tracking-wider uppercase">
                    CIPHER REFORGED
                  </h1>
                  <p className="text-stone-400 text-xs font-inter leading-relaxed">
                    Your password has been updated and your Yggdrasil session is ready.
                  </p>
                </div>

                <div className="space-y-2.5 pt-2">
                  <button
                    type="button"
                    data-testid="reset-enter-realm-btn"
                    onClick={handleEnterRealm}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-600 via-amber-500 to-amber-400 text-black font-cinzel font-extrabold text-xs tracking-widest uppercase shadow-[0_0_20px_rgba(245,158,11,0.25)] hover:shadow-[0_0_30px_rgba(245,158,11,0.4)] hover:scale-[1.01] active:scale-[0.99] transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Shield size={15} />
                    ENTER THE REALM
                  </button>

                  <button
                    type="button"
                    data-testid="reset-switch-account-btn"
                    onClick={handleSwitchAccount}
                    className="w-full py-2 text-xs font-inter text-stone-400 hover:text-amber-200 underline underline-offset-4 transition-colors cursor-pointer"
                  >
                    Sign in with another account
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
