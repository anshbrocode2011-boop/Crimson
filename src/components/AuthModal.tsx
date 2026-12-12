import React, { useState } from 'react';
import { User, Lock, AlertCircle, ArrowRight, CheckCircle2, X } from 'lucide-react';
import { LUA_LOGO_URL } from '../constants/assets';
import { triggerHaptic } from '../utils/haptics';

export interface AuthUser {
  id: string;
  username: string;
}

interface AuthModalProps {
  isOpen: boolean;
  onAuthenticated: (user: AuthUser, isNewRegistration?: boolean) => void;
  onClose?: () => void;
}

const ACCOUNTS_STORAGE_KEY = 'lua_registered_users_v1';

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onAuthenticated,
  onClose,
}) => {
  const [tab, setTab] = useState<'signin' | 'register'>('register');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const getLocalAccounts = (): Record<string, { id: string; username: string; passwordHash: string }> => {
    try {
      const raw = localStorage.getItem(ACCOUNTS_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  };

  const saveLocalAccount = (user: { id: string; username: string; passwordHash: string }) => {
    try {
      const accounts = getLocalAccounts();
      accounts[user.username.toLowerCase()] = user;
      localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));
    } catch {}
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const cleanName = username.trim();
    const cleanPass = password.trim();

    if (!cleanName || !cleanPass) {
      setError('Please provide both username and password.');
      return;
    }

    if (cleanName.length < 2) {
      setError('Username must be at least 2 characters.');
      return;
    }

    if (cleanPass.length < 3) {
      setError('Password must be at least 3 characters.');
      return;
    }

    setIsSubmitting(true);
    triggerHaptic('tap');

    // Duplicate check for registration
    const localAccounts = getLocalAccounts();
    const lowerName = cleanName.toLowerCase();

    if (tab === 'register') {
      if (localAccounts[lowerName]) {
        setError('This name already exists. Please choose another username.');
        setIsSubmitting(false);
        triggerHaptic('switch');
        return;
      }
    }

    try {
      const endpoint = tab === 'register' ? '/api/auth/register' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanName, password: cleanPass }),
      });

      const data = await res.json();

      if (!res.ok) {
        if (tab === 'signin') {
          const localAcc = localAccounts[lowerName];
          if (localAcc) {
            if (localAcc.passwordHash === btoa(cleanPass)) {
              setSuccessMsg(`Welcome back, ${localAcc.username}!`);
              setTimeout(() => {
                onAuthenticated({ id: localAcc.id, username: localAcc.username }, false);
              }, 400);
              return;
            } else {
              setError('Incorrect password.');
              setIsSubmitting(false);
              return;
            }
          }
        }

        setError(data.error || 'Authentication failed. Please try again.');
        setIsSubmitting(false);
        return;
      }

      if (tab === 'register') {
        saveLocalAccount({
          id: data.user.id,
          username: data.user.username,
          passwordHash: btoa(cleanPass),
        });
        setSuccessMsg(`Account created! Welcome, ${data.user.username}.`);
        triggerHaptic('thinking');
        setTimeout(() => {
          onAuthenticated(data.user, true); // Trigger onboarding flow
        }, 500);
      } else {
        setSuccessMsg(`Welcome back, ${data.user.username}!`);
        triggerHaptic('switch');
        setTimeout(() => {
          onAuthenticated(data.user, false);
        }, 400);
      }
    } catch {
      // Offline fallback
      if (tab === 'register') {
        if (localAccounts[lowerName]) {
          setError('This name already exists. Please choose another username.');
          setIsSubmitting(false);
          return;
        }

        const fallbackUser = {
          id: 'ID_' + Math.random().toString(36).substring(2, 8).toUpperCase(),
          username: cleanName,
          passwordHash: btoa(cleanPass),
        };
        saveLocalAccount(fallbackUser);
        setSuccessMsg(`Account created! Welcome, ${fallbackUser.username}.`);
        setTimeout(() => {
          onAuthenticated({ id: fallbackUser.id, username: fallbackUser.username }, true);
        }, 500);
      } else {
        const localAcc = localAccounts[lowerName];
        if (!localAcc) {
          setError('User not found. Please create an account.');
          setIsSubmitting(false);
          return;
        }
        if (localAcc.passwordHash !== btoa(cleanPass)) {
          setError('Incorrect password.');
          setIsSubmitting(false);
          return;
        }

        setSuccessMsg(`Welcome back, ${localAcc.username}!`);
        setTimeout(() => {
          onAuthenticated({ id: localAcc.id, username: localAcc.username }, false);
        }, 500);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed top-0 right-0 bottom-0 left-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/65 sm:backdrop-blur-sm overflow-y-auto scroll-touch">
      {/* Light Theme Entrance Auth Lobby Card */}
      <div className="relative w-full max-w-sm max-h-[92vh] overflow-y-auto scroll-touch rounded-2xl sm:rounded-3xl p-4 sm:p-7 bg-white text-slate-900 border border-slate-200/90 shadow-2xl transition-all my-auto">
        {/* Soft atmospheric gradient highlight */}
        <div className="absolute -top-10 left-1/2 -translate-x-1/2 w-44 h-20 bg-gradient-to-r from-purple-200/60 via-blue-200/50 to-blue-200/60 rounded-full blur-2xl pointer-events-none" />

        {/* Optional Dismiss Close Button */}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            title="Continue as Guest"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {/* Hero Logo Placement */}
        <div className="flex flex-col items-center text-center mb-5">
          <div className="w-16 h-16 rounded-2xl p-1.5 bg-white border border-slate-200 shadow-md flex items-center justify-center mb-3">
            <img
              src={LUA_LOGO_URL}
              alt="Crimson Logo"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900">
            Crimson
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Your Celestial AI Assistant
          </p>
        </div>

        {/* Light Theme Tab Switcher */}
        <div className="grid grid-cols-2 p-1 rounded-2xl mb-4 bg-slate-100 border border-slate-200/80">
          <button
            type="button"
            onClick={() => {
              setTab('register');
              setError(null);
              setSuccessMsg(null);
            }}
            className={`py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              tab === 'register'
                ? 'bg-white text-slate-900 shadow-sm border border-slate-200/80'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Create Account
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('signin');
              setError(null);
              setSuccessMsg(null);
            }}
            className={`py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              tab === 'signin'
                ? 'bg-white text-slate-900 shadow-sm border border-slate-200/80'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Sign In
          </button>
        </div>

        {/* Error Notification */}
        {error && (
          <div className="mb-3.5 p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-xs text-rose-700 animate-in fade-in">
            <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
            <span className="leading-snug">{error}</span>
          </div>
        )}

        {/* Success Notification */}
        {successMsg && (
          <div className="mb-3.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5 text-xs text-emerald-700 animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <span className="leading-snug">{successMsg}</span>
          </div>
        )}

        {/* Form in Light Theme */}
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="text-xs font-semibold block text-slate-700 mb-1">
              Username / Name
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={tab === 'register' ? 'Choose your unique name' : 'Enter your name'}
                required
                autoFocus
                className="w-full pl-9 pr-3 py-2.5 rounded-xl text-[16px] sm:text-xs outline-none border transition-all bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400 focus:bg-white focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
              />
            </div>
            {tab === 'register' && (
              <span className="text-[10px] text-slate-400 mt-1 block">
                If name already exists, you will be prompted to pick another.
              </span>
            )}
          </div>

          <div>
            <label className="text-xs font-semibold block text-slate-700 mb-1">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Enter password"
                required
                className="w-full pl-9 pr-3 py-2.5 rounded-xl text-[16px] sm:text-xs outline-none border transition-all bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400 focus:bg-white focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || !username.trim() || !password.trim()}
            className="w-full mt-2 py-3 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all bg-slate-900 hover:bg-slate-800 text-white shadow-md hover:shadow-lg active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <span>{tab === 'register' ? 'Create Account & Continue' : 'Sign In'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
};
