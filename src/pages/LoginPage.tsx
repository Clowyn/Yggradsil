import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { LoginForm } from '../components/auth/LoginForm';
import { RegisterForm } from '../components/auth/RegisterForm';
import { ArcaneLoadingFallback } from '../components/common/ArcaneLoadingFallback';
import { useAuth } from '../contexts/AuthContext';
import { INITIAL_AUTH_CALLBACK } from '../lib/supabase';
import { playSound } from '../lib/audio';
import { Flame, Shield, Scroll, Globe } from 'lucide-react';

export function LoginPage() {
  const { user, loading, isPasswordRecovery, locale, setLocale } = useAuth();
  const [isLogin, setIsLogin] = useState(true);
  const isTr = locale === 'tr';

  if (
    loading &&
    (INITIAL_AUTH_CALLBACK.hasAccessToken ||
      INITIAL_AUTH_CALLBACK.hasCode ||
      Boolean(INITIAL_AUTH_CALLBACK.tokenHash))
  ) {
    return (
      <ArcaneLoadingFallback
        fullScreen
        message={isTr ? 'E-POSTA MÜHRÜ DOĞRULANIYOR...' : 'VERIFYING EMAIL SEAL...'}
        subMessage={isTr ? 'Lonca kaydınız tamamlanıyor' : 'Completing your guild enrollment'}
      />
    );
  }

  if (isPasswordRecovery) return <Navigate to="/reset-password" replace />;

  // Redirect if already logged in
  if (user) return <Navigate to="/" replace />;

  return (
    <div className="min-h-dvh-screen w-full flex bg-[#08090c] arcane-bg relative overflow-hidden">
      {/* Left Column: Dark Fantasy Lore Artwork & Realm Ambiance */}
      <div className="hidden lg:flex lg:w-1/2 relative bg-[#0e1017] overflow-hidden flex-col justify-between p-12 border-r border-amber-900/30">
        {/* Background Artwork - Optimized WebP asset */}
        <div
          className="absolute inset-0 bg-cover bg-center bg-no-repeat transition-transform duration-[20s] hover:scale-105 opacity-30 mix-blend-luminosity"
          style={{ backgroundImage: 'url(/assets/login-bg.webp)' }}
        />

        {/* Ambient Gradients */}
        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-[#08090c]/60 to-[#08090c] pointer-events-none" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#08090c] via-transparent to-[#08090c]/70 pointer-events-none" />

        {/* Floating Hearth Amber Orbs - GPU Accelerated CSS keyframes */}
        <div
          className="absolute top-1/4 left-1/4 w-80 h-80 rounded-full bg-amber-600/15 blur-[120px] pointer-events-none animate-ambient-float-1"
        />
        <div
          className="absolute bottom-1/4 right-1/4 w-96 h-96 rounded-full bg-rose-900/20 blur-[140px] pointer-events-none animate-ambient-float-2"
        />

        {/* Top Header */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-amber-950/40 border border-amber-900/40 flex items-center justify-center text-amber-400 shadow-md">
            <Flame size={22} className="animate-candle-flicker" />
          </div>
          <div>
            <span className="font-cinzel text-base font-extrabold text-amber-100 tracking-wider uppercase">
              YGGDRASIL • REALM
            </span>
            <p className="text-[10px] font-cinzel text-amber-200/60 tracking-wider">
              {isTr ? 'KARANLIK FANTEZİ SEFER SİSTEMİ' : 'GRIMDARK FANTASY EXPEDITION OS'}
            </p>
          </div>
        </div>

        {/* Bottom Chronicle Lore Box (Double-Bezel) */}
        <div className="relative z-10 double-bezel">
          <div className="double-bezel-core p-6">
            <div className="flex items-center justify-between mb-2.5 pb-2.5 border-b border-amber-900/25">
              <div className="flex items-center gap-2 text-xs font-cinzel text-amber-300 font-bold">
                <Scroll size={15} />
                <span>{isTr ? 'DÜNYA AĞACI KRONİKLERİ' : 'CHRONICLES OF THE WORLD TREE'}</span>
              </div>
              <span className="text-[10px] font-cinzel text-amber-400 flex items-center gap-1 font-semibold">
                <Shield size={12} />
                <span>{isTr ? 'SIĞINAK HAZIR' : 'SANCTUARY READY'}</span>
              </span>
            </div>
            <p className="text-xs text-stone-300 leading-relaxed font-inter">
              {isTr
                ? 'Yggdrasil diyarına adım atın. Kadim büyü kitapları, taktiksel savaş haritaları ve sefer günlükleri sizi bekliyor.'
                : 'Enter the realm of Yggdrasil. Ancient spell grimoires, tactical expedition war tables, and party chronicles are attuned.'}
            </p>
          </div>
        </div>
      </div>

      {/* Right Column: Authentication Form */}
      <div className="w-full lg:w-1/2 flex items-center justify-center relative p-6 sm:p-12 bg-[#08090c]">
        {/* Subtle Ambient Radial Light */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_rgba(245,158,11,0.05)_0%,_rgba(8,9,12,1)_100%)] pointer-events-none" />

        {/* Locale Switcher (Prevents need for browser auto-translation) */}
        <button
          type="button"
          data-testid="login-locale-toggle"
          onClick={() => {
            playSound('paper_flip');
            setLocale(isTr ? 'en' : 'tr');
          }}
          aria-label={isTr ? 'Dili İngilizce yap' : 'Switch language to Turkish'}
          className="absolute top-4 right-4 sm:top-6 sm:right-6 z-20 flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-900/45 bg-black/55 hover:bg-amber-500/15 text-amber-200 text-xs font-cinzel font-bold transition-all cursor-pointer shadow-sm"
        >
          <Globe size={13} className="text-amber-400" />
          <span>{isTr ? 'TR' : 'EN'}</span>
        </button>

        {/* Content Container */}
        <div className="w-full max-w-md relative z-10 flex flex-col items-center">
          {isLogin ? (
            <LoginForm key="login" onToggle={() => setIsLogin(false)} />
          ) : (
            <RegisterForm key="register" onToggle={() => setIsLogin(true)} />
          )}
        </div>
      </div>
    </div>
  );
}
