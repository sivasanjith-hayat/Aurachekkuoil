import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Eye,
  EyeOff,
  Lock,
  MonitorSmartphone,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { useAdmin, type AdminLoginResult } from './AdminContext';
import type { AdminActiveInstanceInfo } from '../../shared/adminAuth';

export const AdminLoginGate: React.FC = () => {
  const { navigate } = useStore();
  const {
    needsClaim,
    activeInstance,
    sessionNotice,
    loginAdmin,
    claimAdmin,
    clearSessionNotice,
  } = useAdmin();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [conflictInstance, setConflictInstance] = useState<AdminActiveInstanceInfo | null>(null);

  const handleSubmit = async (e: React.FormEvent, forceTakeover = false) => {
    e.preventDefault();
    setErrorMsg(null);
    clearSessionNotice();
    if (!username.trim() || !password) {
      setErrorMsg('Enter both your Admin ID and password.');
      return;
    }
    setSubmitting(true);
    try {
      const res: AdminLoginResult = needsClaim
        ? await claimAdmin(username.trim(), password)
        : await loginAdmin(username.trim(), password, forceTakeover);

      if (res.ok) {
        setConflictInstance(null);
        setPassword('');
        return;
      }
      if (res.code === 'ADMIN_SESSION_ACTIVE') {
        setConflictInstance(res.activeInstance || activeInstance);
        setErrorMsg(
          res.message ||
            'Admin is already active on another browser or device. Only 1 admin instance is allowed at a time.'
        );
        return;
      }
      setConflictInstance(null);
      setErrorMsg(res.message || 'Sign-in failed. Please verify your Admin ID and password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FFF6DE] text-[#1D1B16] flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-md rounded-2xl bg-white border border-[#4B2E1A]/20 shadow-[0_20px_50px_rgba(31,77,54,0.12)] overflow-hidden">
        {/* Heritage Forest Green Header */}
        <div className="bg-[#1F4D36] text-[#FFF6DE] px-6 py-6 border-b border-[#E3A21A]/30">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-[#E3A21A] text-[11px] font-bold tracking-wide uppercase">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Single-Admin Console</span>
            </div>
            <div className="w-16 h-11 rounded-xl bg-[#F6F3EC] border border-[#E3A21A]/60 overflow-hidden shrink-0">
              <img
                src="/assets/aistudio/auratm_16afcc77.jpg"
                alt="Aura Chekku Oil Mill Logo"
                className="w-full h-full object-cover scale-[1.4]"
              />
            </div>
          </div>
          <h1 className="font-display text-2xl font-bold text-[#FFF6DE]">
            {needsClaim ? 'Initialize Single Admin' : 'Aura Chekku Admin'}
          </h1>
          <p className="text-xs text-[#DDEBCB]/85 mt-1">
            {needsClaim
              ? 'Create the single owner credentials for this store. Only one admin instance can run at any time.'
              : 'Sign in with the single Mill Owner account. Customer accounts cannot access this console.'}
          </p>
        </div>

        <div className="p-6 space-y-4">
          {sessionNotice && (
            <div
              role="alert"
              data-testid="admin-session-notice"
              className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="leading-relaxed">{sessionNotice}</div>
            </div>
          )}

          {activeInstance?.active && !conflictInstance && (
            <div
              data-testid="admin-active-lock-banner"
              className="p-3 rounded-xl bg-[#FFF6DE]/80 border border-[#4B2E1A]/15 text-xs text-[#4B2E1A] flex items-start gap-2.5"
            >
              <MonitorSmartphone className="w-4 h-4 text-[#1F4D36] shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-[#1D1B16]">1 Active Admin Instance Detected</div>
                <div className="text-[11px] opacity-85 mt-0.5">
                  Currently open on <strong>{activeInstance.deviceLabel || 'another browser'}</strong>
                  {activeInstance.sessionIdMasked ? ` (${activeInstance.sessionIdMasked})` : ''}.
                </div>
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              data-testid="admin-login-error"
              className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-950 text-xs font-medium leading-relaxed"
            >
              {errorMsg}
            </div>
          )}

          {conflictInstance && (
            <div
              data-testid="admin-conflict-panel"
              className="p-4 rounded-xl bg-amber-50 border-2 border-amber-400 text-amber-950 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <MonitorSmartphone className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <div className="font-bold text-sm">Single-Instance Lock Active</div>
                  <p className="leading-relaxed">
                    Another device (<strong>{conflictInstance.deviceLabel || 'Another Browser'}</strong>
                    {conflictInstance.startedAt
                      ? `, signed in ${new Date(conflictInstance.startedAt).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`
                      : ''}
                    ) currently holds the only active Admin session.
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="admin-force-takeover-btn"
                disabled={submitting}
                onClick={(e) => void handleSubmit(e, true)}
                className="w-full min-h-[42px] px-4 rounded-xl bg-[#1F4D36] hover:bg-[#173b29] text-[#FFF6DE] text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
              >
                <UserCheck className="w-4 h-4 text-[#E3A21A]" />
                {submitting ? 'Transferring Admin Lock...' : 'Sign Out Other Device & Take Over Here'}
              </button>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e, false)} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="admin-username" className="block text-xs font-bold text-[#4B2E1A]">
                Admin ID
              </label>
              <input
                id="admin-username"
                data-testid="admin-login-username"
                type="text"
                autoComplete="username"
                autoFocus
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter Admin ID"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FFF6DE]/50 border border-[#4B2E1A]/25 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#1F4D36]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="admin-password" className="block text-xs font-bold text-[#4B2E1A]">
                Admin Password
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  data-testid="admin-login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={needsClaim ? 'new-password' : 'current-password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter Admin Password"
                  className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl bg-[#FFF6DE]/50 border border-[#4B2E1A]/25 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#1F4D36]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg hover:bg-[#4B2E1A]/10 flex items-center justify-center text-[#4B2E1A]/75 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              data-testid="admin-login-submit"
              disabled={submitting}
              className="w-full min-h-[46px] px-4 rounded-xl bg-[#E3A21A] hover:bg-[#d59614] text-[#1D1B16] font-bold text-sm flex items-center justify-center gap-2 border-2 border-[#1D1B16] shadow-[3px_3px_0_#1D1B16] active:translate-y-0.5 active:shadow-[1px_1px_0_#1D1B16] transition cursor-pointer disabled:opacity-60"
            >
              <Lock className="w-4 h-4" />
              {submitting
                ? 'Verifying Credentials...'
                : needsClaim
                  ? 'Save Single Admin & Enter'
                  : 'Unlock Admin Console'}
            </button>
          </form>

          <div className="pt-2 border-t border-[#4B2E1A]/12 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-1.5 font-semibold text-[#1F4D36] hover:underline cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Storefront
            </button>
            <span className="text-[11px] text-[#4B2E1A]/65 font-mono">Supabase Locked</span>
          </div>
        </div>
      </div>
    </div>
  );
};
