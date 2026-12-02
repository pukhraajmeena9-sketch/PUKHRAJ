import React, { useState } from 'react';
import { User } from 'firebase/auth';
import {
  FileSpreadsheet,
  RefreshCw,
  UploadCloud,
  DownloadCloud,
  Plus,
  ExternalLink,
  LogOut,
  Unlink,
} from 'lucide-react';
import { Lang } from '../types/app';

interface GoogleSheetsBarProps {
  lang: Lang;
  user: User | null;
  needsAuth: boolean;
  isLoggingIn: boolean;
  isSyncing: boolean;
  spreadsheetId: string;
  spreadsheetTitle: string;
  lastSyncedAt: string | null;
  onGoogleLogin: () => void;
  onLogout: () => void;
  onCreateNewSheet: () => void;
  onConnectExistingSheet: (rawInput: string) => void;
  onPullFromSheet: () => void;
  onSyncToSheet: () => void;
  onDisconnectSheet: () => void;
  onOpenPartnerImport: () => void;
}

export const GoogleSheetsBar: React.FC<GoogleSheetsBarProps> = ({
  lang,
  user,
  needsAuth,
  isLoggingIn,
  isSyncing,
  spreadsheetId,
  spreadsheetTitle,
  lastSyncedAt,
  onGoogleLogin,
  onLogout,
  onCreateNewSheet,
  onConnectExistingSheet,
  onPullFromSheet,
  onSyncToSheet,
  onDisconnectSheet,
  onOpenPartnerImport,
}) => {
  const isHi = lang === 'hi';
  const [sheetInput, setSheetInput] = useState('');

  const handleConnectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheetInput.trim()) return;
    onConnectExistingSheet(sheetInput);
    setSheetInput('');
  };

  const formattedSyncTime = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleString(isHi ? 'hi-IN' : 'en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-5 md:p-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2 text-base font-bold text-slate-100">
            <FileSpreadsheet className="h-5 w-5 text-emerald-400 shrink-0" />
            <span>
              {isHi
                ? 'Google Sheets कनेक्शन'
                : 'Google Sheets Connection'}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
            <span>
              {user && !needsAuth
                ? user.email || (isHi ? 'Google से जुड़ा है' : 'Connected to Google')
                : isHi
                  ? 'सिंक करने के लिए Google से साइन इन करें'
                  : 'Sign in with Google to sync your spreadsheet'}
            </span>
            {spreadsheetId && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-emerald-400">
                  {spreadsheetTitle || 'PUKHRA Team Sheet'}
                </span>
              </>
            )}
            {formattedSyncTime && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {isHi ? `अंतिम सिंक: ${formattedSyncTime}` : `Last sync: ${formattedSyncTime}`}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenPartnerImport}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-500/20 whitespace-nowrap shrink-0"
          >
            <UploadCloud className="h-3.5 w-3.5" />
            <span>
              {isHi ? 'पार्टनर सूची अपलोड करें' : 'Upload Partner List'}
            </span>
          </button>

          {needsAuth || !user ? (
            <button
              type="button"
              onClick={onGoogleLogin}
              disabled={isLoggingIn}
              className="gsi-material-button"
            >
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    style={{ display: 'block' }}
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {isLoggingIn
                    ? isHi
                      ? 'साइन इन हो रहा है...'
                      : 'Signing in...'
                    : 'Sign in with Google'}
                </span>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{isHi ? 'साइन आउट' : 'Sign Out'}</span>
            </button>
          )}
        </div>
      </div>

      {!needsAuth && user && (
        <div className="mt-5 border-t border-slate-800 pt-5">
          {spreadsheetId ? (
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-3 text-sm text-slate-300">
                <span className="font-mono text-xs text-slate-400">
                  ID: {spreadsheetId.slice(0, 14)}...
                </span>
                <a
                  href={`https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400 hover:text-amber-300 hover:underline whitespace-nowrap"
                >
                  <span>{isHi ? 'Google Sheet खोलें' : 'Open in Google Sheets'}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={onDisconnectSheet}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-slate-200 whitespace-nowrap"
                >
                  <Unlink className="h-3.5 w-3.5" />
                  <span>{isHi ? 'शीट बदलें' : 'Switch Sheet'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={onPullFromSheet}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isSyncing ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <DownloadCloud className="h-4 w-4 text-sky-400" />
                  )}
                  <span>{isHi ? 'Sheet से लोड करें' : 'Load from Sheet'}</span>
                </button>

                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={onSyncToSheet}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isSyncing ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <UploadCloud className="h-4 w-4" />
                  )}
                  <span>{isHi ? 'Sheet में सेव करें' : 'Save to Sheet'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 md:flex-row md:items-center">
              <button
                type="button"
                disabled={isSyncing}
                onClick={onCreateNewSheet}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isSyncing ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                <span>
                  {isHi ? 'नई Google Sheet बनाएं' : 'Create New Google Sheet'}
                </span>
              </button>

              <span className="text-center text-xs text-slate-500">
                {isHi ? 'या' : 'or'}
              </span>

              <form
                onSubmit={handleConnectSubmit}
                className="flex flex-1 flex-col gap-2 sm:flex-row"
              >
                <input
                  type="text"
                  value={sheetInput}
                  onChange={(e) => setSheetInput(e.target.value)}
                  placeholder={
                    isHi
                      ? 'मौजूदा Google Sheet का URL या ID पेस्ट करें...'
                      : 'Paste existing Google Sheet URL or ID...'
                  }
                  className="min-h-[42px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isSyncing || !sheetInput.trim()}
                  className="min-h-[42px] rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-100 transition-colors hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isHi ? 'कनेक्ट करें' : 'Connect Sheet'}
                </button>
              </form>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
