import React, { useMemo, useState } from 'react';
import {
  Download,
  BookOpen,
  UploadCloud,
  DownloadCloud,
  RefreshCw,
  Trash2,
  UserPlus,
  Plus,
  HardDrive,
  Shield,
  LogOut,
  Lock,
  ArrowRightLeft,
  Check,
  Clock,
  Mail,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import {
  DailyActivityLog,
  EmailApprovalRecord,
  Lang,
  MemberAttendanceRecord,
  Prospect,
  SubMasterAccount,
} from '../types/app';
import { MASTER_ADMIN_EMAIL, getLocalDateKey } from '../data/constants';

interface MasterPageProps {
  lang: Lang;
  leaders: string[];
  prospects: Prospect[];
  dailyLogs: DailyActivityLog[];
  memberAttendance: MemberAttendanceRecord[];
  spreadsheetId: string;
  canSyncSheets: boolean;
  isSyncing: boolean;
  isChildMasterMode?: boolean;
  activeChildMasterName?: string;
  isEmailIsolatedChild?: boolean;
  subMasters?: SubMasterAccount[];
  isCloudSignedIn?: boolean;
  isMasterEmailAdmin?: boolean;
  userEmail?: string | null;
  emailApprovals?: EmailApprovalRecord[];
  onApproveEmail?: (input: {
    email: string;
    requesterUid?: string;
    displayName?: string;
    reviewNote?: string;
    masterWorkspaceId?: string;
  }) => Promise<boolean>;
  onRejectEmail?: (input: {
    email: string;
    requesterUid?: string;
    displayName?: string;
    reviewNote?: string;
  }) => Promise<boolean>;
  onDeleteEmailApproval?: (emailKey: string) => void;
  onSignInMasterGoogle?: () => void;
  onOpenLeader: (leader: string) => void;
  onOpenTraining: () => void;
  onOpenDrive: () => void;
  onSyncToSheet: () => void;
  onPullFromSheet: () => void;
  onToast: (msgHi: string, msgEn: string) => void;
  onAddLeader: (name: string, customPin?: string) => void;
  onDeleteLeader?: (leader: string) => void;
  onClearAllLeaders?: () => void;
  onRegisterChildMaster?: (input: {
    name: string;
    designatedEmail?: string;
    childPin: string;
  }) => Promise<unknown>;
  onToggleChildMasterStatus?: (childId: string) => void;
  onDeleteChildMaster?: (childId: string) => void;
  onSwitchToChildWorkspace?: (child: SubMasterAccount) => void;
  onExitChildWorkspace?: () => void;
  onLockMaster?: () => void;
}

interface StageCounts {
  Info: number;
  Detail: number;
  PlanLine: number;
  CompletePlan: number;
  Signup: number;
  TrainingList: number;
}

const EMPTY_COUNTS: StageCounts = {
  Info: 0,
  Detail: 0,
  PlanLine: 0,
  CompletePlan: 0,
  Signup: 0,
  TrainingList: 0,
};

export const MasterPage: React.FC<MasterPageProps> = React.memo(
  ({
    lang,
    leaders,
    prospects,
    dailyLogs,
    memberAttendance,
    spreadsheetId,
    canSyncSheets,
    isSyncing,
    isChildMasterMode = false,
    activeChildMasterName = '',
    isEmailIsolatedChild = false,
    subMasters = [],
    isCloudSignedIn = false,
    isMasterEmailAdmin = false,
    userEmail = null,
    emailApprovals = [],
    onApproveEmail,
    onRejectEmail,
    onDeleteEmailApproval,
    onSignInMasterGoogle,
    onOpenLeader,
    onOpenTraining,
    onOpenDrive,
    onSyncToSheet,
    onPullFromSheet,
    onToast,
    onAddLeader,
    onDeleteLeader,
    onClearAllLeaders,
    onRegisterChildMaster,
    onToggleChildMasterStatus,
    onDeleteChildMaster,
    onSwitchToChildWorkspace,
    onExitChildWorkspace,
    onLockMaster,
  }) => {
    const isHi = lang === 'hi';
    const [masterDate, setMasterDate] = useState(getLocalDateKey());
    const [newLeaderName, setNewLeaderName] = useState('');
    const [newLeaderPin, setNewLeaderPin] = useState('');
    const [childName, setChildName] = useState('');
    const [childPin, setChildPin] = useState('');
    const [childEmail, setChildEmail] = useState('');
    const [isCreatingChild, setIsCreatingChild] = useState(false);

    // Email Approval Dashboard UI state
    const [approvalFilter, setApprovalFilter] = useState<
      'pending' | 'approved' | 'rejected' | 'all'
    >('pending');
    const [manualApproveEmail, setManualApproveEmail] = useState('');
    const [manualApproveNote, setManualApproveNote] = useState('');
    const [isSubmittingApproval, setIsSubmittingApproval] = useState(false);

    // Team Present count filter inside Leader-wise Funnel Summary
    const [attDateFilter, setAttDateFilter] = useState(getLocalDateKey());
    const [attShowAllDates, setAttShowAllDates] = useState(false);

    const handleAddLeaderSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      const cleanName = newLeaderName.trim();
      if (!cleanName) return;
      onAddLeader(cleanName, newLeaderPin.trim() || undefined);
      setNewLeaderName('');
      setNewLeaderPin('');
    };

    const handleRegisterChildSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!onRegisterChildMaster || isCreatingChild) return;
      setIsCreatingChild(true);
      try {
        const res = await onRegisterChildMaster({
          name: childName,
          childPin,
          designatedEmail: childEmail,
        });
        if (res) {
          setChildName('');
          setChildPin('');
          setChildEmail('');
        }
      } finally {
        setIsCreatingChild(false);
      }
    };

    const handleManualPreApproveSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!onApproveEmail || isSubmittingApproval) return;
      const cleanEmail = manualApproveEmail.trim().toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        onToast(
          'कृपया मान्य Google ईमेल पता दर्ज करें',
          'Please enter a valid Google email address'
        );
        return;
      }
      setIsSubmittingApproval(true);
      try {
        const ok = await onApproveEmail({
          email: cleanEmail,
          reviewNote: manualApproveNote.trim() || 'Pre-approved by Master Leader',
        });
        if (ok) {
          setManualApproveEmail('');
          setManualApproveNote('');
        }
      } finally {
        setIsSubmittingApproval(false);
      }
    };

    const approvalCounts = useMemo(() => {
      let pending = 0;
      let approved = 0;
      let rejected = 0;
      for (const rec of emailApprovals) {
        if (rec.status === 'pending') pending += 1;
        else if (rec.status === 'approved') approved += 1;
        else if (rec.status === 'rejected') rejected += 1;
      }
      return { pending, approved, rejected, all: emailApprovals.length };
    }, [emailApprovals]);

    const filteredApprovals = useMemo(() => {
      if (approvalFilter === 'all') return emailApprovals;
      return emailApprovals.filter((r) => r.status === approvalFilter);
    }, [emailApprovals, approvalFilter]);

    const approvalStatusByEmail = useMemo(() => {
      const map: Record<string, EmailApprovalRecord['status']> = {};
      for (const rec of emailApprovals) {
        map[rec.email.toLowerCase()] = rec.status;
      }
      return map;
    }, [emailApprovals]);

    const isolatedChildEmailSet = useMemo(() => {
      const set = new Set<string>();
      for (const s of subMasters) {
        if (s.designatedEmail) {
          set.add(s.designatedEmail.trim().toLowerCase());
        }
      }
      return set;
    }, [subMasters]);

    const presentCountByLeader = useMemo(() => {
      const map: Record<string, number> = {};
      for (const leader of leaders) {
        map[leader] = 0;
      }
      for (const r of memberAttendance) {
        if (
          r.status === 'Present' &&
          (attShowAllDates || !attDateFilter || r.date === attDateFilter)
        ) {
          map[r.leader] = (map[r.leader] || 0) + 1;
        }
      }
      return map;
    }, [leaders, memberAttendance, attShowAllDates, attDateFilter]);

    const grandTotalPresent = useMemo(
      () =>
        leaders.reduce(
          (sum, leader) => sum + (presentCountByLeader[leader] || 0),
          0
        ),
      [leaders, presentCountByLeader]
    );

    const { countsByLeader, totals } = useMemo(() => {
      const byLeader: Record<string, StageCounts> = {};
      for (const leader of leaders) {
        byLeader[leader] = { ...EMPTY_COUNTS };
      }

      for (const p of prospects) {
        const bucket = byLeader[p.leader];
        if (!bucket) continue;
        if (p.stage === 'Info') bucket.Info += 1;
        else if (p.stage === 'Detail') bucket.Detail += 1;
        else if (p.stage === 'Plan Line') bucket.PlanLine += 1;
        else if (p.stage === 'Complete Plan') bucket.CompletePlan += 1;
        else if (p.stage === 'Signup') bucket.Signup += 1;
        else if (p.stage === 'Training') bucket.TrainingList += 1;
      }

      const grand = { ...EMPTY_COUNTS };
      for (const leader of leaders) {
        const c = byLeader[leader] || EMPTY_COUNTS;
        grand.Info += c.Info;
        grand.Detail += c.Detail;
        grand.PlanLine += c.PlanLine;
        grand.CompletePlan += c.CompletePlan;
        grand.Signup += c.Signup;
        grand.TrainingList += c.TrainingList;
      }

      return { countsByLeader: byLeader, totals: grand };
    }, [leaders, prospects]);

    const { dateCountsByLeader, dateTotals, masterDatePresentByLeader } = useMemo(() => {
      const byLeader: Record<string, StageCounts> = {};
      const presentOnDate: Record<string, number> = {};
      const logSumByLeader: Record<
        string,
        { infoGiven: number; detailGiven: number; plansShown: number; signups: number }
      > = {};

      for (const leader of leaders) {
        byLeader[leader] = { ...EMPTY_COUNTS };
        presentOnDate[leader] = 0;
      }

      for (const l of dailyLogs) {
        if (l.date === masterDate) {
          const current = logSumByLeader[l.leader] || {
            infoGiven: 0,
            detailGiven: 0,
            plansShown: 0,
            signups: 0,
          };
          current.infoGiven += l.infoGiven || 0;
          current.detailGiven += l.detailGiven || 0;
          current.plansShown += l.plansShown || 0;
          current.signups += l.signups || 0;
          logSumByLeader[l.leader] = current;
        }
      }

      for (const p of prospects) {
        const matchesDate =
          p.updatedAt === masterDate ||
          (Boolean(p.connectupAt) && p.connectupAt!.startsWith(masterDate));
        if (!matchesDate) continue;
        const bucket = byLeader[p.leader];
        if (!bucket) continue;
        if (p.stage === 'Info') bucket.Info += 1;
        else if (p.stage === 'Detail') bucket.Detail += 1;
        else if (p.stage === 'Plan Line') bucket.PlanLine += 1;
        else if (p.stage === 'Complete Plan') bucket.CompletePlan += 1;
        else if (p.stage === 'Signup') bucket.Signup += 1;
        else if (p.stage === 'Training') bucket.TrainingList += 1;
      }

      for (const r of memberAttendance) {
        if (r.date === masterDate && r.status === 'Present') {
          presentOnDate[r.leader] = (presentOnDate[r.leader] || 0) + 1;
        }
      }

      const grand = { ...EMPTY_COUNTS };
      for (const leader of leaders) {
        const bucket = byLeader[leader];
        const log = logSumByLeader[leader];
        if (log) {
          bucket.Info = Math.max(bucket.Info, log.infoGiven);
          bucket.Detail = Math.max(bucket.Detail, log.detailGiven);
          bucket.PlanLine = Math.max(bucket.PlanLine, log.plansShown);
          bucket.Signup = Math.max(bucket.Signup, log.signups);
        }
        grand.Info += bucket.Info;
        grand.Detail += bucket.Detail;
        grand.PlanLine += bucket.PlanLine;
        grand.CompletePlan += bucket.CompletePlan;
        grand.Signup += bucket.Signup;
        grand.TrainingList += bucket.TrainingList;
      }

      return {
        dateCountsByLeader: byLeader,
        dateTotals: grand,
        masterDatePresentByLeader: presentOnDate,
      };
    }, [leaders, prospects, dailyLogs, memberAttendance, masterDate]);

    const escapeCsvCell = (value: string | number | undefined | null): string => {
      const cleaned = String(value ?? '').replace(/\r?\n+/g, ' ').trim();
      return `"${cleaned.replace(/"/g, '""')}"`;
    };

    const downloadCsvFile = (
      rows: Array<Array<string | number>>,
      filename: string
    ) => {
      const csvContent =
        '\uFEFF' + rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    };

    const handleExportCSV = () => {
      const rows: Array<Array<string | number>> = [
        [
          'Sr No',
          'Leader Name',
          'Info',
          'Detail',
          'Plan Lineup',
          'Complete Plan',
          'Signup / Followup',
          'Training List',
          'Team Present Count',
        ],
      ];

      leaders.forEach((leader, idx) => {
        const c = countsByLeader[leader] || EMPTY_COUNTS;
        rows.push([
          idx + 1,
          leader,
          c.Info,
          c.Detail,
          c.PlanLine,
          c.CompletePlan,
          c.Signup,
          c.TrainingList,
          presentCountByLeader[leader] || 0,
        ]);
      });

      rows.push([
        '',
        'GRAND TOTAL',
        totals.Info,
        totals.Detail,
        totals.PlanLine,
        totals.CompletePlan,
        totals.Signup,
        totals.TrainingList,
        grandTotalPresent,
      ]);

      downloadCsvFile(rows, `PUKHRAJ_Team_Summary_${getLocalDateKey()}.csv`);
      onToast('सारांश CSV फ़ाइल डाउनलोड हो गई', 'Summary CSV exported');
    };

    const handleExportDetailedCSV = () => {
      const activeEntries = prospects
        .filter((p) => {
          const hasName = Boolean(p.name?.trim());
          const hasPhone = Boolean(p.phone?.trim()) && p.phone.trim() !== '—';
          const hasNote = Boolean(p.note?.trim());
          return hasName || hasPhone || hasNote;
        })
        .sort((a, b) => {
          const leaderCmp = a.leader.localeCompare(b.leader);
          if (leaderCmp !== 0) return leaderCmp;
          const memberCmp = (a.member || a.leader).localeCompare(
            b.member || b.leader
          );
          if (memberCmp !== 0) return memberCmp;
          const stageCmp = a.stage.localeCompare(b.stage);
          if (stageCmp !== 0) return stageCmp;
          const slotCmp = (a.slotNumber ?? 999999) - (b.slotNumber ?? 999999);
          if (slotCmp !== 0) return slotCmp;
          return a.name.localeCompare(b.name);
        });

      const rows: Array<Array<string | number>> = [
        [
          'Sr No',
          'Leader',
          'Team Member',
          'Partner Name',
          'Mobile Number',
          'Funnel Stage',
          'Connectup Status',
          'Connectup Date & Time',
          'Follow-up Note',
          'Updated Date',
        ],
      ];

      activeEntries.forEach((p, idx) => {
        rows.push([
          idx + 1,
          p.leader,
          p.member || p.leader,
          p.name || '—',
          p.phone || '—',
          p.stage,
          p.zone,
          p.connectupAt || '',
          p.note || '',
          p.updatedAt || '',
        ]);
      });

      downloadCsvFile(
        rows,
        `PUKHRAJ_Team_Per_Person_Entries_${getLocalDateKey()}.csv`
      );
      onToast(
        'हर व्यक्ति की अलग एंट्री CSV डाउनलोड हो गई',
        'Per-person detailed CSV exported'
      );
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-4 rounded-xl border border-amber-200 bg-[#fffdf2] p-6 shadow-sm md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-wider text-amber-800">
              {isChildMasterMode
                ? 'CHILD MASTER PORTAL · ISOLATED WORKSPACE'
                : 'MASTER CONTROL CENTER · PARENT ADMIN'}
            </p>
            <h2 className="mt-1 text-xl font-bold text-stone-950 md:text-2xl">
              {isChildMasterMode
                ? isHi
                  ? `Child Master: ${activeChildMasterName} — पृथक डेटा`
                  : `Child Master: ${activeChildMasterName} — Isolated Workspace`
                : isHi
                  ? 'Master Page — सभी लीडर्स का संपूर्ण डेटा'
                  : 'Master Page — All Leaders Data'}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {canSyncSheets && spreadsheetId && (
              <>
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={onPullFromSheet}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-amber-300 bg-yellow-100 px-3.5 py-2 text-xs font-semibold text-stone-800 transition-colors hover:bg-amber-200 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isSyncing ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <DownloadCloud className="h-4 w-4 text-sky-700" />
                  )}
                  <span>{isHi ? 'Sheet से लोड' : 'Load Sheet'}</span>
                </button>
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={onSyncToSheet}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-100 px-3.5 py-2 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-200 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <UploadCloud className="h-4 w-4" />
                  <span>{isHi ? 'Sheet सिंक' : 'Sync Sheet'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onOpenDrive}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-amber-300 bg-yellow-100 px-3.5 py-2 text-xs font-semibold text-stone-900 transition-colors hover:bg-amber-200 whitespace-nowrap shrink-0"
            >
              <HardDrive className="h-4 w-4 text-amber-800" />
              <span>{isHi ? 'Google Drive' : 'Google Drive'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenTraining}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-amber-300 bg-amber-100 px-3.5 py-2 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-200 whitespace-nowrap shrink-0"
            >
              <BookOpen className="h-4 w-4" />
              <span>{isHi ? 'ट्रेनिंग चेकलिस्ट' : 'Training Center'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportCSV}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-sky-500 whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" />
              <span>{isHi ? 'सारांश CSV' : 'Summary CSV'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportDetailedCSV}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-500 whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" />
              <span>{isHi ? 'सभी एंट्री CSV' : 'All Entries CSV'}</span>
            </button>

            {isChildMasterMode && !isEmailIsolatedChild && onExitChildWorkspace ? (
              <button
                type="button"
                onClick={onExitChildWorkspace}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 transition-colors hover:bg-rose-100 whitespace-nowrap shrink-0"
              >
                <LogOut className="h-4 w-4" />
                <span>{isHi ? 'Child Master से बाहर जाएं' : 'Exit Child Master'}</span>
              </button>
            ) : (
              onLockMaster && (
                <button
                  type="button"
                  onClick={onLockMaster}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-800 transition-colors hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700 whitespace-nowrap shrink-0"
                >
                  <LogOut className="h-4 w-4" />
                  <span>{isHi ? 'लॉगआउट' : 'Logout'}</span>
                </button>
              )
            )}
          </div>
        </div>

        {/* Master Admin Leader Management (Add New Leader) */}
        <form
          onSubmit={handleAddLeaderSubmit}
          className="rounded-xl border border-amber-300 bg-[#fffdf2] p-5 shadow-sm"
        >
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-2.5">
              <UserPlus className="h-5 w-5 shrink-0 text-amber-700" />
              <div>
                <h3 className="text-sm font-bold text-stone-900">
                  {isHi
                    ? 'नया लीडर जोड़ें (Master Admin Authority)'
                    : 'Add New Leader (Master Admin Only)'}
                </h3>
                <p className="text-xs text-stone-600">
                  {isHi
                    ? 'केवल Master Admin यहाँ से नया टीम लीडर जोड़ या हटा सकते हैं।'
                    : 'Only Master Admin can add or delete team leaders from Master Portal.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={newLeaderName}
                onChange={(e) => setNewLeaderName(e.target.value)}
                placeholder={
                  isHi ? 'नया लीडर नाम दर्ज करें...' : 'Enter New Leader Name...'
                }
                aria-label="New Leader Name"
                className="min-h-[40px] min-w-[180px] flex-1 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-stone-900 placeholder:text-stone-400 focus:border-amber-600 focus:outline-none sm:text-sm"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                autoComplete="off"
                value={newLeaderPin}
                onChange={(e) => setNewLeaderPin(e.target.value)}
                placeholder={isHi ? 'PIN सेट करें' : 'Set PIN'}
                aria-label="New Leader PIN"
                className="min-h-[40px] w-28 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-stone-900 placeholder:text-stone-400 focus:border-amber-600 focus:outline-none sm:text-sm"
              />
              <button
                type="submit"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-400 px-4 py-2 text-xs font-bold text-stone-950 transition-colors hover:bg-amber-300 whitespace-nowrap shrink-0 sm:text-sm"
              >
                <Plus className="h-4 w-4" />
                <span>{isHi ? 'लीडर जोड़ें' : 'Add Leader'}</span>
              </button>
              {onClearAllLeaders && leaders.length > 0 && (
                <button
                  type="button"
                  onClick={onClearAllLeaders}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 transition-colors hover:bg-rose-100 whitespace-nowrap shrink-0 sm:text-sm"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>{isHi ? 'सभी लीडर हटाएं' : 'Clear All'}</span>
                </button>
              )}
            </div>
          </div>
        </form>

        {/* Email Approval Dashboard (Master Leader Review Gate) */}
        {!isChildMasterMode && (
          <div className="rounded-xl border border-amber-300 bg-[#fffdf2] p-5 shadow-sm">
            <div className="flex flex-col gap-3 border-b border-amber-200 pb-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-start gap-2.5">
                <UserCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-stone-950">
                      {isHi
                        ? 'Email Approval Dashboard — Master Leader Review'
                        : 'Email Approval Dashboard — Master Leader Review'}
                    </h3>
                    {isMasterEmailAdmin && approvalCounts.pending > 0 && (
                      <span className="rounded bg-amber-400 px-2 py-0.5 text-[11px] font-bold text-stone-950">
                        {approvalCounts.pending}{' '}
                        {isHi ? 'लंबित' : 'Pending'}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-stone-600">
                    {isHi
                      ? 'नए Google साइन-इन ईमेल स्वचालित रूप से Pending रहते हैं। जब तक Master Leader यहाँ से ईमेल स्वीकृत नहीं करते, Firestore सिंक पूरी तरह बंद रहता है।'
                      : 'New Google logins land in Pending state. Firestore sync stays strictly disabled until Master Leader approves the email here.'}
                  </p>
                </div>
              </div>

              {isMasterEmailAdmin && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      {
                        key: 'pending',
                        labelHi: `लंबित (${approvalCounts.pending})`,
                        labelEn: `Pending (${approvalCounts.pending})`,
                      },
                      {
                        key: 'approved',
                        labelHi: `स्वीकृत (${approvalCounts.approved})`,
                        labelEn: `Approved (${approvalCounts.approved})`,
                      },
                      {
                        key: 'rejected',
                        labelHi: `अस्वीकृत (${approvalCounts.rejected})`,
                        labelEn: `Rejected (${approvalCounts.rejected})`,
                      },
                      {
                        key: 'all',
                        labelHi: `सभी (${approvalCounts.all})`,
                        labelEn: `All (${approvalCounts.all})`,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setApprovalFilter(tab.key)}
                      className={`min-h-[34px] rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                        approvalFilter === tab.key
                          ? 'border-amber-600 bg-amber-400 text-stone-950'
                          : 'border-amber-300 bg-white text-stone-700 hover:bg-amber-100'
                      }`}
                    >
                      {isHi ? tab.labelHi : tab.labelEn}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {!isMasterEmailAdmin ? (
              <div className="mt-4 flex flex-col gap-3 rounded-lg border border-amber-300 bg-amber-50/80 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" />
                  <div className="text-xs text-stone-800 space-y-1">
                    <p className="font-bold text-stone-950">
                      {isHi
                        ? `Pending ईमेल समीक्षा के लिए Master Leader Google खाता (${MASTER_ADMIN_EMAIL}) आवश्यक है`
                        : `Master Leader Google account (${MASTER_ADMIN_EMAIL}) is required to review pending emails`}
                    </p>
                    <p className="text-stone-600">
                      {userEmail
                        ? isHi
                          ? `वर्तमान साइन-इन ईमेल: ${userEmail}`
                          : `Currently signed in as: ${userEmail}`
                        : isHi
                          ? 'अभी कोई Google खाता साइन-इन नहीं है।'
                          : 'No Google account is currently signed in.'}
                    </p>
                  </div>
                </div>
                {onSignInMasterGoogle && (
                  <button
                    type="button"
                    onClick={onSignInMasterGoogle}
                    className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-bold text-stone-950 transition-colors hover:bg-amber-300 whitespace-nowrap"
                  >
                    <Mail className="h-4 w-4" />
                    <span>
                      {isHi
                        ? 'Master Leader से Sign In करें'
                        : 'Sign in as Master Leader'}
                    </span>
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Manual Pre-Approve Form */}
                {onApproveEmail && (
                  <form
                    onSubmit={(e) => void handleManualPreApproveSubmit(e)}
                    className="mt-4 grid grid-cols-1 gap-2.5 border-b border-amber-200/80 pb-4 sm:grid-cols-12"
                  >
                    <input
                      type="email"
                      value={manualApproveEmail}
                      onChange={(e) => setManualApproveEmail(e.target.value)}
                      required
                      maxLength={200}
                      placeholder={
                        isHi
                          ? 'नया Google ईमेल Pre-Approve करें (उदा. leader@gmail.com)'
                          : 'Pre-approve Google email address (e.g. leader@gmail.com)'
                      }
                      aria-label="Pre-approve Email Address"
                      className="min-h-[40px] rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none sm:col-span-5 sm:text-sm"
                    />
                    <input
                      type="text"
                      value={manualApproveNote}
                      onChange={(e) => setManualApproveNote(e.target.value)}
                      maxLength={120}
                      placeholder={
                        isHi
                          ? 'नोट / भूमिका (वैकल्पिक)'
                          : 'Note / Leader role (optional)'
                      }
                      aria-label="Approval Note"
                      className="min-h-[40px] rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none sm:col-span-4 sm:text-sm"
                    />
                    <button
                      type="submit"
                      disabled={isSubmittingApproval}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap sm:col-span-3 sm:text-sm"
                    >
                      <Check className="h-4 w-4" />
                      <span>
                        {isSubmittingApproval
                          ? isHi
                            ? 'सेव हो रहा है...'
                            : 'Saving...'
                          : isHi
                            ? 'ईमेल Pre-Approve करें'
                            : 'Pre-Approve Email'}
                      </span>
                    </button>
                  </form>
                )}

                {/* Approval Queue List */}
                {filteredApprovals.length > 0 ? (
                  <div className="mt-4 space-y-2.5">
                    {filteredApprovals.map((rec) => {
                      const isPending = rec.status === 'pending';
                      const isApproved = rec.status === 'approved';
                      const isIsolatedChild = isolatedChildEmailSet.has(
                        rec.email.trim().toLowerCase()
                      );
                      return (
                        <div
                          key={rec.emailKey}
                          className="flex flex-col justify-between gap-3 rounded-lg border border-amber-200 bg-white px-4 py-3 sm:flex-row sm:items-center"
                        >
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-stone-950">
                                {rec.email}
                              </span>
                              <span
                                className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold ${
                                  isApproved
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : isPending
                                      ? 'bg-amber-200 text-amber-950'
                                      : 'bg-rose-100 text-rose-700'
                                }`}
                              >
                                {rec.status.toUpperCase()}
                              </span>
                              {isIsolatedChild && (
                                <span className="rounded bg-indigo-100 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-800">
                                  CHILD ISOLATED
                                </span>
                              )}
                              {rec.displayName && (
                                <span className="text-xs font-medium text-stone-700">
                                  ({rec.displayName})
                                </span>
                              )}
                            </div>
                            <p className="font-mono text-[11px] text-stone-500">
                              {isHi ? 'अनुरोध:' : 'Requested:'}{' '}
                              {rec.requestedAtLabel || '—'}
                              {rec.reviewedByEmail
                                ? ` · ${isHi ? 'समीक्षा:' : 'Reviewed:'} ${rec.reviewedAtLabel || ''} (${rec.reviewedByEmail})`
                                : ''}
                              {rec.reviewNote ? ` · ${rec.reviewNote}` : ''}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {onApproveEmail && !isApproved && (
                              <button
                                type="button"
                                onClick={() =>
                                  void onApproveEmail({
                                    email: rec.email,
                                    requesterUid: rec.requesterUid,
                                    displayName: rec.displayName,
                                    reviewNote: rec.reviewNote,
                                    ...(isIsolatedChild
                                      ? { masterWorkspaceId: '' }
                                      : {}),
                                  })
                                }
                                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>
                                  {isHi ? 'स्वीकृत करें' : 'Approve'}
                                </span>
                              </button>
                            )}

                            {onRejectEmail && rec.status !== 'rejected' && (
                              <button
                                type="button"
                                onClick={() =>
                                  void onRejectEmail({
                                    email: rec.email,
                                    requesterUid: rec.requesterUid,
                                    displayName: rec.displayName,
                                    reviewNote: rec.reviewNote,
                                  })
                                }
                                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 whitespace-nowrap"
                              >
                                <X className="h-3.5 w-3.5" />
                                <span>
                                  {isApproved
                                    ? isHi
                                      ? 'एक्सेस रद्द करें'
                                      : 'Revoke'
                                    : isHi
                                      ? 'अस्वीकृत करें'
                                      : 'Reject'}
                                </span>
                              </button>
                            )}

                            {onDeleteEmailApproval && (
                              <button
                                type="button"
                                onClick={() =>
                                  onDeleteEmailApproval(rec.emailKey)
                                }
                                aria-label={`Delete email record ${rec.email}`}
                                className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-md border border-amber-200 bg-white text-stone-500 transition-colors hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-4 flex items-center gap-2 text-xs text-stone-500">
                    <Clock className="h-3.5 w-3.5" />
                    <span>
                      {approvalFilter === 'pending'
                        ? isHi
                          ? 'अभी कोई Pending ईमेल अनुरोध नहीं है।'
                          : 'No pending email requests right now.'
                        : isHi
                          ? 'इस श्रेणी में कोई ईमेल रिकॉर्ड नहीं मिला।'
                          : 'No email records in this filter.'}
                    </span>
                  </p>
                )}
              </>
            )}
          </div>
        )}

        {/* Sub-Master / Child Master Account Registry (Parent Master Admin Only) */}
        {!isChildMasterMode && onRegisterChildMaster && (
          <div className="rounded-xl border border-sky-300 bg-[#fffdf2] p-5 shadow-sm">
            <div className="flex flex-col gap-2 border-b border-amber-200 pb-4">
              <div className="flex items-center gap-2.5">
                <Shield className="h-5 w-5 shrink-0 text-sky-700" />
                <div>
                  <h3 className="text-sm font-bold text-stone-950">
                    {isHi
                      ? 'Child Master (Sub-Master) अकाउंट रजिस्ट्रेशन — Multi-Tenant Isolation'
                      : 'Child Master (Sub-Master) Accounts — Multi-Tenant Isolation'}
                  </h3>
                  <p className="text-xs text-stone-600">
                    {isHi
                      ? 'यहाँ से नया Child Master बनाएं। प्रत्येक Child Master का डेटा, ट्रेनी और लॉग्स उनके अपने अलग वर्कस्पेस में पूरी तरह सुरक्षित व पृथक रहते हैं।'
                      : 'Register or designate a Child Master account. Each Child Master runs in a completely siloed workspace with zero data bleed or cross-access.'}
                  </p>
                </div>
              </div>

              <form
                onSubmit={(e) => void handleRegisterChildSubmit(e)}
                className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-12"
              >
                <input
                  type="text"
                  value={childName}
                  onChange={(e) => setChildName(e.target.value)}
                  maxLength={100}
                  required
                  placeholder={
                    isHi
                      ? 'Child Master / ब्रांच नाम (उदा. Branch East)'
                      : 'Child Master / Branch Name...'
                  }
                  aria-label="Child Master Name"
                  className="min-h-[40px] rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-stone-900 placeholder:text-stone-400 focus:border-sky-600 focus:outline-none sm:col-span-4 sm:text-sm"
                />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={20}
                  required
                  autoComplete="off"
                  value={childPin}
                  onChange={(e) => setChildPin(e.target.value)}
                  placeholder={isHi ? 'Child PIN (4+ अंक)' : 'Child PIN (4+ chars)'}
                  aria-label="Child Master PIN"
                  className="min-h-[40px] rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-stone-900 placeholder:text-stone-400 focus:border-sky-600 focus:outline-none sm:col-span-2 sm:text-sm"
                />
                <input
                  type="email"
                  value={childEmail}
                  onChange={(e) => setChildEmail(e.target.value)}
                  maxLength={200}
                  disabled={!isCloudSignedIn}
                  placeholder={
                    isCloudSignedIn
                      ? isHi
                        ? 'अलग Google Email (वैकल्पिक)'
                        : 'Designated Google Email (optional)'
                      : isHi
                        ? 'Email लिंक हेतु Google Sign-In करें'
                        : 'Sign in with Google to bind email'
                  }
                  aria-label="Designated Child Google Email"
                  className="min-h-[40px] rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-stone-900 placeholder:text-stone-400 focus:border-sky-600 focus:outline-none disabled:bg-amber-50 disabled:text-stone-500 sm:col-span-4 sm:text-sm"
                />
                <button
                  type="submit"
                  disabled={isCreatingChild}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap sm:col-span-2 sm:text-sm"
                >
                  <Plus className="h-4 w-4" />
                  <span>
                    {isCreatingChild
                      ? isHi
                        ? 'बन रहा है...'
                        : 'Creating...'
                      : isHi
                        ? 'Child Master जोड़ें'
                        : 'Register Child'}
                  </span>
                </button>
              </form>
            </div>

            {subMasters.length > 0 ? (
              <div className="mt-4 space-y-2.5">
                {subMasters.map((child) => {
                  const isActive = child.status === 'active';
                  const isEmailBound = Boolean(child.designatedEmail);
                  const boundEmailStatus = isEmailBound
                    ? approvalStatusByEmail[child.designatedEmail.toLowerCase()]
                    : undefined;
                  return (
                    <div
                      key={child.id}
                      className="flex flex-col justify-between gap-3 rounded-lg border border-amber-200 bg-white px-4 py-3 sm:flex-row sm:items-center"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-stone-950">
                            {child.name}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold ${
                              isActive
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {isActive ? 'ACTIVE' : 'REVOKED'}
                          </span>
                          {isEmailBound && isMasterEmailAdmin && (
                            <span
                              className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold ${
                                boundEmailStatus === 'approved'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-900'
                              }`}
                            >
                              {boundEmailStatus === 'approved'
                                ? 'EMAIL APPROVED'
                                : 'EMAIL NOT APPROVED'}
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-[11px] text-stone-500">
                          Workspace: {child.id} ·{' '}
                          {isEmailBound
                            ? `Email-Isolated: ${child.designatedEmail}`
                            : isHi
                              ? 'PIN-Scoped Isolated Workspace'
                              : 'PIN-Scoped Isolated Workspace'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {isEmailBound &&
                          isMasterEmailAdmin &&
                          onApproveEmail &&
                          boundEmailStatus !== 'approved' && (
                            <button
                              type="button"
                              onClick={() =>
                                void onApproveEmail({
                                  email: child.designatedEmail,
                                  reviewNote: `Child Master: ${child.name}`,
                                  masterWorkspaceId: '',
                                })
                              }
                              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
                            >
                              <Check className="h-3.5 w-3.5" />
                              <span>
                                {isHi ? 'Email स्वीकृत करें' : 'Approve Email'}
                              </span>
                            </button>
                          )}

                        {isEmailBound ? (
                          <span className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-800">
                            <Lock className="h-3.5 w-3.5" />
                            <span>
                              {isHi
                                ? 'केवल Child Email से लॉगिन (Zero Cross-Access)'
                                : 'Child Email Only (Zero Cross-Access)'}
                            </span>
                          </span>
                        ) : (
                          onSwitchToChildWorkspace && (
                            <button
                              type="button"
                              disabled={!isActive}
                              onClick={() => onSwitchToChildWorkspace(child)}
                              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-amber-400 px-3 py-1.5 text-xs font-bold text-stone-950 transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                            >
                              <ArrowRightLeft className="h-3.5 w-3.5" />
                              <span>
                                {isHi ? 'Child वर्कस्पेस खोलें' : 'Open Child Workspace'}
                              </span>
                            </button>
                          )
                        )}

                        {onToggleChildMasterStatus && (
                          <button
                            type="button"
                            onClick={() => onToggleChildMasterStatus(child.id)}
                            className={`inline-flex min-h-[34px] items-center rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                              isActive
                                ? 'border-amber-300 bg-white text-stone-700 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700'
                                : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            }`}
                          >
                            {isActive
                              ? isHi
                                ? 'निष्क्रिय करें'
                                : 'Revoke'
                              : isHi
                                ? 'सक्रिय करें'
                                : 'Activate'}
                          </button>
                        )}

                        {onDeleteChildMaster && (
                          <button
                            type="button"
                            onClick={() => onDeleteChildMaster(child.id)}
                            aria-label={`Delete child master ${child.name}`}
                            className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-md border border-amber-200 bg-white text-stone-500 transition-colors hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-3 text-xs text-stone-500">
                {isHi
                  ? 'अभी कोई Child Master अकाउंट नहीं बना है।'
                  : 'No Child Master accounts registered yet.'}
              </p>
            )}
          </div>
        )}

        {/* Main Funnel Summary Table */}
        <div className="overflow-hidden rounded-xl border border-amber-200 bg-[#fffdf2] shadow-sm">
          <div className="flex flex-col gap-3 border-b border-amber-200 bg-yellow-100/70 px-6 py-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h3 className="text-sm font-bold text-stone-900">
                {isHi
                  ? 'लीडर-वार फनल सारांश (Leader-wise Funnel Summary)'
                  : 'Leader-wise Funnel Summary'}
              </h3>
              <p className="mt-0.5 text-xs text-stone-600">
                {isHi
                  ? 'प्रत्येक लीडर के नाम पर क्लिक करके उनका व्यक्तिगत पोर्टल खोलें। Present कॉलम के लिए तारीख चुनें।'
                  : 'Click any leader name to open their personal portal view. Select a date for Team Present Count.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-emerald-800 whitespace-nowrap">
                {isHi ? 'Present तारीख:' : 'Present Date:'}
              </span>
              <input
                type="date"
                value={attDateFilter}
                disabled={attShowAllDates}
                onChange={(e) => {
                  setAttShowAllDates(false);
                  setAttDateFilter(e.target.value);
                }}
                aria-label={isHi ? 'Present तारीख फ़िल्टर' : 'Filter Present by Date'}
                className="min-h-[36px] rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-mono text-xs font-bold text-emerald-800 focus:border-emerald-600 focus:outline-none disabled:opacity-40"
              />
              <button
                type="button"
                onClick={() => setAttShowAllDates((v) => !v)}
                className={`min-h-[36px] rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  attShowAllDates
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-amber-300 bg-white text-stone-700 hover:bg-yellow-100'
                }`}
              >
                {isHi ? 'सभी तारीख' : 'All Dates'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto bg-white">
            <table className="w-full border-collapse text-left text-xs sm:text-sm text-stone-800">
              <thead>
                <tr className="border-b border-amber-200 bg-yellow-100 text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-amber-900">
                  <th className="px-5 py-3 text-left">
                    {isHi ? 'लीडर का नाम' : 'Leader Name'}
                  </th>
                  <th className="px-3 py-3 text-right">Info</th>
                  <th className="px-3 py-3 text-right font-bold text-amber-950 bg-amber-200/70">Detail</th>
                  <th className="px-3 py-3 text-right">Plan Lineup</th>
                  <th className="px-3 py-3 text-right">Complete Plan</th>
                  <th className="px-3 py-3 text-right">Signup / Followup</th>
                  <th className="px-3 py-3 text-right">Training</th>
                  <th className="px-5 py-3 text-right text-emerald-800">
                    {isHi ? 'टीम Present' : 'Team Present'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-200/80 bg-white">
                {leaders.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-5 py-8 text-center text-xs sm:text-sm text-stone-500"
                    >
                      {isHi
                        ? 'अभी कोई लीडर नहीं जुड़ा है — ऊपर से नया लीडर जोड़ें।'
                        : 'No leaders added yet — add a new leader above.'}
                    </td>
                  </tr>
                ) : (
                  leaders.map((leader) => {
                  const c = countsByLeader[leader] || EMPTY_COUNTS;
                  const presentCount = presentCountByLeader[leader] || 0;
                  return (
                    <tr
                      key={leader}
                      className="transition-colors hover:bg-yellow-50"
                    >
                      <td className="px-5 py-3 text-left font-semibold text-stone-900">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenLeader(leader)}
                            className="text-left text-sky-700 hover:text-sky-900 hover:underline"
                          >
                            {leader}
                          </button>
                          {onDeleteLeader && (
                            <button
                              type="button"
                              onClick={() => onDeleteLeader(leader)}
                              title={isHi ? 'लीडर हटाएं' : 'Delete leader'}
                              aria-label={`Delete leader ${leader}`}
                              className="p-1 rounded text-stone-500 hover:bg-rose-100 hover:text-rose-700 transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-stone-800">
                        {c.Info}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-amber-800 font-semibold">
                        {c.Detail}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-stone-800">
                        {c.PlanLine}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-stone-800">
                        {c.CompletePlan}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                        {c.Signup}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-amber-800 font-semibold">
                        {c.TrainingList}
                      </td>
                      <td
                        className={`px-5 py-3 text-right font-mono font-bold tabular-nums ${
                          presentCount > 0 ? 'text-emerald-700' : 'text-stone-400'
                        }`}
                      >
                        {presentCount}
                      </td>
                    </tr>
                  );
                })
                )}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-emerald-400 bg-emerald-100/80 font-bold text-emerald-950">
                  <td className="px-5 py-3.5 text-left">
                    {isHi ? 'महायोग (GRAND TOTAL)' : 'GRAND TOTAL'}
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono tabular-nums">
                    {totals.Info}
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono tabular-nums">
                    {totals.Detail}
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono tabular-nums">
                    {totals.PlanLine}
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono tabular-nums">
                    {totals.CompletePlan}
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono tabular-nums">
                    {totals.Signup}
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono tabular-nums">
                    {totals.TrainingList}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono text-emerald-900 tabular-nums">
                    {grandTotalPresent}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Date-Wise Master Backend Report Section */}
        <div className="overflow-hidden rounded-xl border border-emerald-300 bg-[#fffdf2] shadow-sm">
          <div className="flex flex-col gap-3 border-b border-amber-200 bg-yellow-100/70 px-6 py-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h3 className="text-base font-bold text-emerald-800">
                {isHi
                  ? '📅 दिनांक-वार मास्टर बैकएंड रिपोर्ट (Date-Wise Master Report)'
                  : '📅 Date-Wise Master Backend Report'}
              </h3>
              <p className="mt-0.5 text-xs text-stone-600">
                {isHi
                  ? 'तारीख चुनकर सभी लीडर्स का उस दिन का संपूर्ण फनल डेटा देखें।'
                  : 'Select a date to view funnel data for all leaders on that date.'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-stone-700 whitespace-nowrap">
                {isHi ? 'तारीख चुनें:' : 'Select Date:'}
              </label>
              <input
                type="date"
                value={masterDate}
                onChange={(e) => setMasterDate(e.target.value)}
                className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-mono font-bold text-emerald-800 focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto bg-white">
            <table className="w-full border-collapse text-left text-xs sm:text-sm text-stone-800">
              <thead>
                <tr className="border-b border-amber-200 bg-yellow-100 text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-emerald-900">
                  <th className="px-5 py-3 text-left">
                    {isHi ? 'लीडर का नाम' : 'Leader Name'}
                  </th>
                  <th className="px-3 py-3 text-right">Info</th>
                  <th className="px-3 py-3 text-right font-bold text-amber-950 bg-amber-200/80">Detail</th>
                  <th className="px-3 py-3 text-right">Plan Lineup</th>
                  <th className="px-3 py-3 text-right">Complete Plan</th>
                  <th className="px-3 py-3 text-right">Signup / Followup</th>
                  <th className="px-5 py-3 text-right">Training</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-200/80 bg-white">
                {leaders.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-5 py-8 text-center text-xs sm:text-sm text-stone-500"
                    >
                      {isHi
                        ? 'कोई लीडर डेटा उपलब्ध नहीं है।'
                        : 'No leader data available yet.'}
                    </td>
                  </tr>
                ) : (
                  leaders.map((leader) => {
                  const c = dateCountsByLeader[leader] || EMPTY_COUNTS;
                  const presentCountOnDate = masterDatePresentByLeader[leader] || 0;
                  return (
                    <tr
                      key={leader}
                      className="transition-colors hover:bg-yellow-50"
                    >
                      <td className="px-5 py-3 text-left font-semibold text-stone-900">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <button
                              type="button"
                              onClick={() => onOpenLeader(leader)}
                              className="text-left text-sky-700 hover:text-sky-900 hover:underline"
                            >
                              {leader}
                            </button>
                            {presentCountOnDate > 0 && (
                              <div className="mt-0.5 font-mono text-[10px] font-semibold text-emerald-700 tabular-nums">
                                Present: {presentCountOnDate}
                              </div>
                            )}
                          </div>
                          {onDeleteLeader && (
                            <button
                              type="button"
                              onClick={() => onDeleteLeader(leader)}
                              title={isHi ? 'लीडर हटाएं' : 'Delete leader'}
                              aria-label={`Delete leader ${leader}`}
                              className="p-1 rounded text-stone-500 hover:bg-rose-100 hover:text-rose-700 transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-stone-800">
                        {c.Info}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-amber-800 font-semibold">
                        {c.Detail}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-stone-800">
                        {c.PlanLine}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-stone-800">
                        {c.CompletePlan}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                        {c.Signup}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-amber-800 font-semibold">
                        {c.TrainingList}
                      </td>
                    </tr>
                  );
                })
                )}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-emerald-400 bg-emerald-100/80 font-bold text-emerald-950">
                  <td className="px-5 py-3.5 text-left">
                    {isHi ? `महायोग (${masterDate})` : `TOTAL (${masterDate})`}
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono tabular-nums">
                    {dateTotals.Info}
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono tabular-nums">
                    {dateTotals.Detail}
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono tabular-nums">
                    {dateTotals.PlanLine}
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono tabular-nums">
                    {dateTotals.CompletePlan}
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono tabular-nums">
                    {dateTotals.Signup}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums">
                    {dateTotals.TrainingList}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    );
  }
);

MasterPage.displayName = 'MasterPage';
