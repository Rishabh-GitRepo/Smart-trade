import { useState } from 'react';
import { LogOut, ShieldCheck, X } from 'lucide-react';
import {
  loginAccount,
  logoutAccount,
  registerAccount,
  type AuthSession,
} from '../../services/apiClient';

interface AuthStatusModalProps {
  session: AuthSession | null;
  onClose: () => void;
  onAuthenticated: (session: AuthSession) => void;
  onSignedOut: () => void;
}

export function AuthStatusModal({
  session,
  onClose,
  onAuthenticated,
  onSignedOut,
}: AuthStatusModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const nextSession =
        mode === 'register'
          ? await registerAccount({ email, password, displayName, timezone: 'UTC' })
          : await loginAccount({ email, password });
      onAuthenticated(nextSession);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    if (!session) return;
    setBusy(true);
    try {
      await logoutAccount(session.accessToken, session.refreshToken);
    } catch {
      // Clear client session even if server session already expired.
    } finally {
      setBusy(false);
      onSignedOut();
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md rounded-xl border border-[#263044] bg-[#0f131b] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#1e2536] bg-[#131823]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              {session ? 'Authenticated Session' : 'Sign In to TIH Core API'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-[#1e2536] text-slate-400 hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {session ? (
          <div className="p-4 space-y-3 text-xs">
            <div className="rounded-lg border border-[#1e2536] bg-[#0b0e14] p-3 space-y-1">
              <div className="text-slate-400">Account</div>
              <div className="text-sm font-semibold text-slate-100">{session.user.displayName}</div>
              <div className="font-mono text-slate-300">{session.user.email}</div>
              <div className="flex items-center gap-2 pt-1">
                <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 font-mono">
                  {session.user.role}
                </span>
                <span className="text-slate-500">TZ: {session.user.timezone}</span>
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleLogout}
              className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-rose-600/80 hover:bg-rose-600 text-white font-medium transition disabled:opacity-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out & Revoke Session
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-4 space-y-3 text-xs">
            <div className="flex rounded-md bg-[#0b0e14] p-1 border border-[#1e2536]">
              <button
                type="button"
                onClick={() => setMode('login')}
                className={`flex-1 py-1.5 rounded font-medium ${
                  mode === 'login' ? 'bg-sky-600 text-white' : 'text-slate-400'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setMode('register')}
                className={`flex-1 py-1.5 rounded font-medium ${
                  mode === 'register' ? 'bg-sky-600 text-white' : 'text-slate-400'
                }`}
              >
                Register
              </button>
            </div>

            {error && (
              <div className="rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-rose-300">
                {error}
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label className="block text-slate-400 mb-1">Display Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-md border border-[#263044] bg-[#0b0e14] px-3 py-2 text-slate-100 focus:outline-none focus:border-sky-500"
                />
              </div>
            )}

            <div>
              <label className="block text-slate-400 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-md border border-[#263044] bg-[#0b0e14] px-3 py-2 text-slate-100 focus:outline-none focus:border-sky-500"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-md border border-[#263044] bg-[#0b0e14] px-3 py-2 text-slate-100 focus:outline-none focus:border-sky-500"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full px-4 py-2 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-medium transition disabled:opacity-50"
            >
              {busy ? 'Authenticating...' : mode === 'register' ? 'Create Account' : 'Sign In'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
