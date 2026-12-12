import { useState, type FormEvent } from 'react';
import { UserPlus, Mail, Lock, User, Sparkles } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { playSound } from '../../lib/audio';

interface RegisterFormProps {
  onToggle: () => void;
}

export function RegisterForm({ onToggle }: RegisterFormProps) {
  const { signUp, loading, locale } = useAuth();
  const isTr = locale === 'tr';
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    if (password.length < 6) {
      setError(
        isTr
          ? 'Parolanız en az 6 karakterden oluşmalıdır.'
          : 'Password cipher must contain at least 6 characters.'
      );
      return;
    }
    try {
      playSound('lock_click');
      await signUp(email, password, username);
    } catch (err: unknown) {
      const rawMsg =
        err instanceof Error
          ? err.message
          : isTr
            ? 'Kayıt başarısız oldu. İnternet bağlantınızı kontrol edin.'
            : 'Registration failed. Check network connection.';
      if (rawMsg === 'CONFIRM_EMAIL_REQUIRED') {
        playSound('unlock');
        setInfoMessage(
          'Hesabınız oluşturuldu! E-posta doğrulaması aktif olduğu için gelen kutunuzdaki onay bağlantısına tıklayıp giriş yapabilirsiniz (veya GM Supabase panelinden kullanıcıyı onaylayabilir).'
        );
        return;
      }
      playSound('stone_tap');
      if (rawMsg.toLowerCase().includes('rate limit')) {
        setError(
          'E-posta gönderim limiti aşıldı (Supabase ücretsiz paket saatlik e-posta sınırı). Hesabınız ilk tıklamada oluşmuş olabilir — doğrudan Giriş (Sign In) yapmayı deneyin veya Supabase > Authentication > Providers > Email altından "Confirm email" seçeneğini kapatın.'
        );
      } else {
        setError(rawMsg);
      }
    }
  };

  return (
    <div className="w-full max-w-md mx-auto animate-fade-in-up">
      <div className="arcane-glass rounded-2xl p-7 sm:p-9 shadow-2xl border border-amber-900/35 bg-[#0e1017]/90">
        {/* Guild Enrollment Header */}
        <div className="text-center mb-7">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-900/40 text-amber-400 mb-3.5 shadow-md">
            <Sparkles size={26} />
          </div>
          <div className="flex items-center justify-center gap-1.5 text-[10px] font-cinzel text-amber-400 mb-1">
            <span>{isTr ? 'YENİ MACERACI KAYDI' : 'NEW ADVENTURER ENROLLMENT'}</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-cinzel text-gold-gradient font-black tracking-wider uppercase">
            <span>{isTr ? 'LONCAYA KATIL' : 'JOIN THE GUILD'}</span>
          </h2>
          <p className="text-stone-400 text-xs mt-1.5 font-inter tracking-wide">
            <span>
              {isTr
                ? 'Adını Yggdrasil kroniklerine yazdır'
                : 'Inscribe your name in the Chronicles of Yggdrasil'}
            </span>
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Adventurer Name / Username */}
          <div className="space-y-1">
            <label className="text-[11px] font-cinzel text-amber-200/80 uppercase tracking-wider flex items-center justify-between">
              <span>{isTr ? 'MACERACI ADI' : 'ADVENTURER NAME'}</span>
              <span className="text-stone-500 text-[9px] font-inter">
                {isTr ? 'GÖRÜNEN İSİM' : 'VISIBLE TITLE'}
              </span>
            </label>
            <div className="relative">
              <User
                size={15}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-500"
              />
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={isTr ? 'Bilge Eldrin' : 'Eldrin the Wise'}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-black/50 border border-amber-900/30 text-amber-100 placeholder:text-stone-600 font-inter text-xs focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500/30 shadow-inner transition-all duration-200"
                required
              />
            </div>
          </div>

          {/* Email */}
          <div className="space-y-1">
            <label className="text-[11px] font-cinzel text-amber-200/80 uppercase tracking-wider flex items-center justify-between">
              <span>{isTr ? 'E-POSTA ADRESİ' : 'TRAVELER EMAIL'}</span>
              <span className="text-stone-500 text-[9px] font-inter">
                {isTr ? 'ZORUNLU' : 'REQUIRED'}
              </span>
            </label>
            <div className="relative">
              <Mail
                size={15}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-500"
              />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="adventurer@yggdrasil.realm"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-black/50 border border-amber-900/30 text-amber-100 placeholder:text-stone-600 font-inter text-xs focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500/30 shadow-inner transition-all duration-200"
                required
              />
            </div>
          </div>

          {/* Password */}
          <div className="space-y-1">
            <label className="text-[11px] font-cinzel text-amber-200/80 uppercase tracking-wider flex items-center justify-between">
              <span>{isTr ? 'GİZLİ PAROLA' : 'SECRET CIPHER'}</span>
              <span className="text-stone-500 text-[9px] font-inter">
                {isTr ? 'EN AZ 6 KARAKTER' : 'MIN 6 CHARS'}
              </span>
            </label>
            <div className="relative">
              <Lock
                size={15}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-500"
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-black/50 border border-amber-900/30 text-amber-100 placeholder:text-stone-600 font-inter text-xs focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500/30 shadow-inner transition-all duration-200"
                required
                minLength={6}
              />
            </div>
          </div>

          {/* Error */}
          {error && (
            <p className="text-rose-300 text-xs font-inter text-center bg-rose-950/30 border border-rose-900/40 rounded-xl py-2 px-3 tracking-wide animate-fade-in-up">
              <span>{error}</span>
            </p>
          )}

          {/* Info (Confirmation Required) */}
          {infoMessage && (
            <div className="text-emerald-200 text-xs font-inter text-center bg-emerald-950/35 border border-emerald-500/40 rounded-xl py-2.5 px-3 tracking-wide animate-fade-in-up space-y-2">
              <p>
                <span>{infoMessage}</span>
              </p>
              <button
                type="button"
                onClick={onToggle}
                className="text-amber-300 hover:text-amber-100 font-cinzel font-bold underline underline-offset-4 cursor-pointer"
              >
                <span>{isTr ? 'Giriş Ekranına Geç →' : 'Giriş Ekranına Geç (Sign In) →'}</span>
              </button>
            </div>
          )}

          {/* Submit */}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-600 via-amber-500 to-amber-400 text-black font-cinzel font-extrabold text-xs tracking-widest uppercase shadow-[0_0_20px_rgba(245,158,11,0.25)] hover:shadow-[0_0_30px_rgba(245,158,11,0.4)] hover:scale-[1.01] active:scale-[0.99] transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer mt-2"
          >
            {loading ? (
              <span className="inline-flex w-5 h-5 border-2 border-black/30 border-t-black rounded-full animate-spin" />
            ) : (
              <span className="inline-flex items-center justify-center gap-2">
                <UserPlus size={15} />
                <span>{isTr ? 'YEMİNİNİ MÜHÜRLE' : 'SEAL YOUR OATH'}</span>
              </span>
            )}
          </button>
        </form>

        {/* Divider */}
        <div className="flex items-center gap-3 my-5">
          <div className="flex-1 h-px bg-gradient-to-r from-transparent via-amber-900/30 to-transparent" />
          <span className="text-[10px] text-amber-200/40 font-cinzel uppercase tracking-widest">
            {isTr ? 'VEYA' : 'OR'}
          </span>
          <div className="flex-1 h-px bg-gradient-to-r from-transparent via-amber-900/30 to-transparent" />
        </div>

        {/* Toggle */}
        <p className="text-center text-xs font-inter text-stone-400">
          <span>{isTr ? 'Zaten hesabın var mı?' : 'Already swore your oath?'}</span>{' '}
          <button
            type="button"
            onClick={() => {
              playSound('paper_flip');
              onToggle();
            }}
            className="text-amber-400 hover:text-amber-200 font-cinzel font-bold underline underline-offset-4 transition-colors cursor-pointer"
          >
            <span>{isTr ? 'GİRİŞ YAP' : 'SIGN IN TO REALM'}</span>
          </button>
        </p>
      </div>
    </div>
  );
}
