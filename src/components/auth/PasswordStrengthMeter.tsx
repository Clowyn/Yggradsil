import { Check, Circle } from 'lucide-react';

interface PasswordStrengthResult {
  hasMinLength: boolean;
  hasLongLength: boolean;
  hasMixedCase: boolean;
  hasNumberOrSymbol: boolean;
  passwordsMatch: boolean;
  score: number;
  label: '' | 'Weak' | 'Fair' | 'Strong' | 'Arcane Ward';
}

function evaluatePasswordStrength(
  password: string,
  confirmPassword: string
): PasswordStrengthResult {
  const hasMinLength = password.length >= 6;
  const hasLongLength = password.length >= 10;
  const hasMixedCase = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const hasNumberOrSymbol = /[\d\W_]/.test(password);
  const passwordsMatch = password.length > 0 && password === confirmPassword;

  let score = 0;
  if (password.length > 0) {
    const metCount = [hasMinLength, hasLongLength, hasMixedCase, hasNumberOrSymbol].filter(
      Boolean
    ).length;
    score = Math.max(1, Math.min(4, metCount));
  }

  const labelMap: Record<number, PasswordStrengthResult['label']> = {
    0: '',
    1: 'Weak',
    2: 'Fair',
    3: 'Strong',
    4: 'Arcane Ward',
  };

  return {
    hasMinLength,
    hasLongLength,
    hasMixedCase,
    hasNumberOrSymbol,
    passwordsMatch,
    score,
    label: labelMap[score] ?? '',
  };
}

export function PasswordStrengthMeter({
  password,
  confirmPassword,
}: {
  password: string;
  confirmPassword: string;
}) {
  const result = evaluatePasswordStrength(password, confirmPassword);

  const segmentColor = (index: number): string => {
    if (result.score === 0 || index >= result.score) {
      return 'bg-stone-800/80 border border-stone-700/40';
    }
    if (result.score === 1) {
      return 'bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.45)]';
    }
    if (result.score === 2) {
      return 'bg-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.45)]';
    }
    if (result.score === 3) {
      return 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.4)]';
    }
    return 'bg-emerald-400 shadow-[0_0_14px_rgba(16,185,129,0.7)]';
  };

  const labelColor =
    result.score === 1
      ? 'text-rose-400'
      : result.score === 2
        ? 'text-amber-400'
        : result.score >= 3
          ? 'text-emerald-300'
          : 'text-stone-500';

  const requirements = [
    { label: 'Min 6 characters', met: result.hasMinLength },
    { label: 'Upper & lowercase', met: result.hasMixedCase },
    { label: 'Number or symbol', met: result.hasNumberOrSymbol },
    { label: 'Passwords match', met: result.passwordsMatch },
  ];

  return (
    <div className="space-y-2.5 pt-1">
      {/* Segmented Strength Bar */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[10px] font-cinzel uppercase tracking-wider">
          <span className="text-stone-400">CIPHER STRENGTH</span>
          <span
            data-testid="password-strength-label"
            className={`font-bold ${labelColor} transition-colors`}
          >
            {result.label || 'Awaiting Cipher'}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`h-1.5 rounded-full transition-all duration-300 ${segmentColor(idx)}`}
            />
          ))}
        </div>
      </div>

      {/* Compact 2x2 Requirement Grid */}
      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 bg-black/35 border border-amber-900/20 rounded-xl p-2.5">
        {requirements.map((req) => (
          <div
            key={req.label}
            className={`flex items-center gap-1.5 text-[11px] font-inter transition-colors ${
              req.met ? 'text-emerald-300' : 'text-stone-500'
            }`}
          >
            {req.met ? (
              <Check size={12} className="text-emerald-400 shrink-0" />
            ) : (
              <Circle size={10} className="text-stone-600 shrink-0" />
            )}
            <span className="truncate">{req.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
