import { Loader2 } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { useAuth } from '../context/AuthContext';

interface AuthFormProps {
  mode: 'login' | 'register';
  onModeChange: (mode: 'login' | 'register') => void;
  onSuccess?: () => void;
  reason?: string | null;
}

export function AuthForm({ mode, onModeChange, onSuccess, reason }: AuthFormProps) {
  const { signIn, signUp, isConfigured } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationMsg, setConfirmationMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setConfirmationMsg(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        const res = await signIn(email, password);
        if (res.error) setError(res.error);
        else onSuccess?.();
      } else {
        const res = await signUp({
          email,
          password,
          username,
          displayName,
        });
        if (res.error) {
          setError(res.error);
        } else if (res.needsEmailConfirmation) {
          setConfirmationMsg(
            'Account created. Check your inbox to confirm your email, then sign in.'
          );
        } else {
          onSuccess?.();
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full">
      <div className="mb-7">
        <p className="font-mono text-[10px] tracking-[0.18em] text-[#787672] uppercase">
          {mode === 'login' ? 'Member Access' : 'Create Account'}
        </p>
        <h2 className="mt-2 font-serif text-[36px] leading-[1.02] tracking-[-0.02em] text-[#eae8e3]">
          {mode === 'login' ? 'Welcome back.' : 'Start your shelf.'}
        </h2>
        {reason && (
          <p className="mt-2.5 text-[13px] leading-relaxed text-[#8e8d8a]">
            {reason}
          </p>
        )}
      </div>

      {!isConfigured && (
        <div className="mb-6 border border-[#eae8e3]/[0.14] bg-[#121216] px-4 py-3 text-[12px] leading-relaxed text-[#a8a6a1]">
          Supabase keys aren’t configured yet. Add{' '}
          <code className="font-mono text-[#eae8e3]">VITE_SUPABASE_URL</code> and{' '}
          <code className="font-mono text-[#eae8e3]">VITE_SUPABASE_ANON_KEY</code>{' '}
          to <code className="font-mono text-[#eae8e3]">.env.local</code>, then
          restart the dev server. Visitors can continue browsing freely in the meantime.
        </div>
      )}

      {confirmationMsg && (
        <div className="mb-5 border border-[#eae8e3]/[0.2] bg-[#eae8e3]/[0.06] px-4 py-3 text-[12.5px] leading-relaxed text-[#eae8e3]">
          {confirmationMsg}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-5 border border-rose-400/25 bg-rose-950/30 px-4 py-3 text-[12.5px] leading-relaxed text-rose-200"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === 'register' && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor={`auth-username-${mode}`}
                className="block font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase"
              >
                Username
              </label>
              <input
                id={`auth-username-${mode}`}
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="night_owl"
                className="mt-1.5 w-full border border-[#eae8e3]/[0.12] bg-[#080809] px-3.5 py-2.5 text-[13.5px] text-[#eae8e3] placeholder:text-[#565553] focus:border-[#eae8e3]/[0.38] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor={`auth-display-${mode}`}
                className="block font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase"
              >
                Display Name
              </label>
              <input
                id={`auth-display-${mode}`}
                type="text"
                autoComplete="name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Optional"
                className="mt-1.5 w-full border border-[#eae8e3]/[0.12] bg-[#080809] px-3.5 py-2.5 text-[13.5px] text-[#eae8e3] placeholder:text-[#565553] focus:border-[#eae8e3]/[0.38] focus:outline-none"
              />
            </div>
          </div>
        )}

        <div>
          <label
            htmlFor={`auth-email-${mode}`}
            className="block font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase"
          >
            Email
          </label>
          <input
            id={`auth-email-${mode}`}
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="mt-1.5 w-full border border-[#eae8e3]/[0.12] bg-[#080809] px-3.5 py-2.5 text-[13.5px] text-[#eae8e3] placeholder:text-[#565553] focus:border-[#eae8e3]/[0.38] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor={`auth-password-${mode}`}
            className="block font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase"
          >
            Password
          </label>
          <input
            id={`auth-password-${mode}`}
            type="password"
            required
            minLength={6}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === 'register' ? 'At least 6 characters' : '••••••••'}
            className="mt-1.5 w-full border border-[#eae8e3]/[0.12] bg-[#080809] px-3.5 py-2.5 text-[13.5px] text-[#eae8e3] placeholder:text-[#565553] focus:border-[#eae8e3]/[0.38] focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={submitting || !isConfigured}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-full bg-[#eae8e3] px-5 py-2.5 text-[12.5px] font-medium text-[#080809] transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-45"
        >
          {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          <span>{mode === 'login' ? 'Sign in' : 'Create account'}</span>
        </button>
      </form>

      <div className="mt-6 border-t border-[#eae8e3]/[0.07] pt-5 text-center text-[12.5px] text-[#8e8d8a]">
        {mode === 'login' ? (
          <>
            New to fyg.?{' '}
            <button
              type="button"
              onClick={() => {
                setError(null);
                setConfirmationMsg(null);
                onModeChange('register');
              }}
              className="text-[#eae8e3] underline decoration-[#eae8e3]/30 underline-offset-4 transition-colors hover:decoration-[#eae8e3]"
            >
              Create an account
            </button>
          </>
        ) : (
          <>
            Already have an account?{' '}
            <button
              type="button"
              onClick={() => {
                setError(null);
                setConfirmationMsg(null);
                onModeChange('login');
              }}
              className="text-[#eae8e3] underline decoration-[#eae8e3]/30 underline-offset-4 transition-colors hover:decoration-[#eae8e3]"
            >
              Sign in
            </button>
          </>
        )}
      </div>
    </div>
  );
}
