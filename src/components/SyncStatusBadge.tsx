import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CloudOff,
  LogIn,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { Lang, SyncStatus } from '../types/app';

interface SyncStatusBadgeProps {
  lang: Lang;
  status: SyncStatus;
  userEmail?: string | null;
  isLoggingIn?: boolean;
  onSignIn: () => void;
}

export const SyncStatusBadge: React.FC<SyncStatusBadgeProps> = ({
  lang,
  status,
  userEmail,
  isLoggingIn,
  onSignIn,
}) => {
  const isHi = lang === 'hi';

  if (status === 'auth_required') {
    return (
      <button
        type="button"
        disabled={isLoggingIn}
        onClick={onSignIn}
        title={
          isHi
            ? 'क्लाउड डेटा सिंक के लिए Google से साइन इन करें'
            : 'Sign in with Google to enable cloud sync'
        }
        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-sky-400 bg-sky-100 px-3 py-1 text-xs font-bold text-sky-900 transition-colors hover:bg-sky-200 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
      >
        <LogIn className="h-3.5 w-3.5 shrink-0" />
        <span>
          {isLoggingIn
            ? isHi
              ? 'साइन इन...'
              : 'Signing in...'
            : isHi
              ? 'Google Sign-In'
              : 'Google Sign-In'}
        </span>
      </button>
    );
  }

  if (status === 'pending_approval') {
    return (
      <span
        role="status"
        title={
          userEmail
            ? `${userEmail}: ${isHi ? 'Master Leader स्वीकृति लंबित — Firestore सिंक बंद है' : 'Pending Master Leader approval — Firestore sync blocked'}`
            : undefined
        }
        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-400 bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-950 whitespace-nowrap shrink-0"
      >
        <Clock className="h-3.5 w-3.5 text-amber-800" />
        <span className="hidden sm:inline">
          {isHi ? 'स्वीकृति लंबित' : 'Pending Approval'}
        </span>
      </span>
    );
  }

  if (status === 'rejected_approval') {
    return (
      <span
        role="status"
        title={
          userEmail
            ? `${userEmail}: ${isHi ? 'ईमेल स्वीकृत नहीं — Firestore सिंक बंद है' : 'Email not approved — Firestore sync blocked'}`
            : undefined
        }
        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-800 whitespace-nowrap shrink-0"
      >
        <ShieldAlert className="h-3.5 w-3.5 text-rose-700" />
        <span className="hidden sm:inline">
          {isHi ? 'अस्वीकृत' : 'Not Approved'}
        </span>
      </span>
    );
  }

  if (status === 'syncing') {
    return (
      <span
        role="status"
        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-300 bg-[#fffdf2] px-2.5 py-1 text-[11px] font-semibold text-amber-900 whitespace-nowrap shrink-0"
      >
        <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-700" />
        <span className="hidden sm:inline">
          {isHi ? 'सिंक हो रहा है...' : 'Syncing...'}
        </span>
      </span>
    );
  }

  if (status === 'offline') {
    return (
      <span
        role="status"
        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-400 bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-950 whitespace-nowrap shrink-0"
      >
        <CloudOff className="h-3.5 w-3.5 text-amber-800" />
        <span className="hidden sm:inline">
          {isHi ? 'ऑफ़लाइन' : 'Offline'}
        </span>
      </span>
    );
  }

  if (status === 'error') {
    return (
      <span
        role="status"
        title={userEmail || undefined}
        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-800 whitespace-nowrap shrink-0"
      >
        <AlertTriangle className="h-3.5 w-3.5 text-rose-700" />
        <span className="hidden sm:inline">
          {isHi ? 'सिंक त्रुटि' : 'Sync Issue'}
        </span>
      </span>
    );
  }

  return (
    <span
      role="status"
      title={userEmail ? `${isHi ? 'सिंक सक्रिय' : 'Synced'}: ${userEmail}` : undefined}
      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 whitespace-nowrap shrink-0"
    >
      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
      <span className="hidden sm:inline">
        {isHi ? 'सिंक सुरक्षित' : 'Synced'}
      </span>
    </span>
  );
};
