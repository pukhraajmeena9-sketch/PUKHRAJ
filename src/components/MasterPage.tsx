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
  ShieldCheck,
  MailCheck,
  X,
} from 'lucide-react';
import {
  AuthorizedMemberEntry,
  DailyActivityLog,
  Lang,
  MemberAttendanceRecord,
  Prospect,
} from '../types/app';
import { getLocalDateKey } from '../data/constants';

interface MasterPageProps {
  lang: Lang;
  leaders: string[];
  prospects: Prospect[];
  dailyLogs: DailyActivityLog[];
  memberAttendance: MemberAttendanceRecord[];
  spreadsheetId: string;
  canSyncSheets: boolean;
  isSyncing: boolean;
  isWorkspaceAdmin?: boolean;
  authorizedMembers?: AuthorizedMemberEntry[];
  onAuthorizeTeamMember?: (email: string, label?: string) => Promise<boolean>;
  onRevokeTeamMember?: (email: string) => Promise<boolean>;
  onOpenLeader: (leader: string) => void;
  onOpenTraining: () => void;
  onOpenDrive: () => void;
  onSyncToSheet: () => void;
  onPullFromSheet: () => void;
  onToast: (msgHi: string, msgEn: string) => void;
  onAddLeader: (name: string, customPin?: string) => void;
  onDeleteLeader?: (leader: string) => void;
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
    isWorkspaceAdmin = false,
    authorizedMembers = [],
    onAuthorizeTeamMember,
    onRevokeTeamMember,
    onOpenLeader,
    onOpenTraining,
    onOpenDrive,
    onSyncToSheet,
    onPullFromSheet,
    onToast,
    onAddLeader,
    onDeleteLeader,
  }) => {
    const isHi = lang === 'hi';
    const [masterDate, setMasterDate] = useState(getLocalDateKey());
    const [newLeaderName, setNewLeaderName] = useState('');
    const [newLeaderPin, setNewLeaderPin] = useState('');

    // Admin team email access form
    const [teamEmailDraft, setTeamEmailDraft] = useState('');
    const [teamLabelDraft, setTeamLabelDraft] = useState('');
    const [isSavingMemberEmail, setIsSavingMemberEmail] = useState(false);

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

    const handleAuthorizeSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!onAuthorizeTeamMember || !teamEmailDraft.trim() || isSavingMemberEmail) {
        return;
      }
      setIsSavingMemberEmail(true);
      try {
        const ok = await onAuthorizeTeamMember(
          teamEmailDraft.trim(),
          teamLabelDraft.trim() || undefined
        );
        if (ok) {
          setTeamEmailDraft('');
          setTeamLabelDraft('');
        }
      } finally {
        setIsSavingMemberEmail(false);
      }
    };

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
              MASTER CONTROL CENTER · ADMIN VIEW
            </p>
            <h2 className="mt-1 text-xl font-bold text-stone-950 md:text-2xl">
              {isHi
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
            </div>
          </div>
        </form>

        {/* Admin-Only Verified Team Email Access Control */}
        {isWorkspaceAdmin && onAuthorizeTeamMember && onRevokeTeamMember && (
          <div className="rounded-xl border border-emerald-300 bg-[#fffdf2] p-5 shadow-sm space-y-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                <div>
                  <h3 className="text-sm font-bold text-stone-900">
                    {isHi
                      ? 'सत्यापित टीम ईमेल एक्सेस (Verified Google Email Access)'
                      : 'Verified Team Email Access (RBAC)'}
                  </h3>
                  <p className="text-xs text-stone-600">
                    {isHi
                      ? 'केवल यहाँ जोड़े गए Verified Gmail खाते ही केंद्रीय टीम डेटा देख और अपडेट कर सकते हैं (Delete केवल Admin के पास रहेगा)।'
                      : 'Only verified Gmail accounts listed here can read/write central team workspace data (Delete stays Admin-only).'}
                  </p>
                </div>
              </div>

              <form
                onSubmit={(e) => void handleAuthorizeSubmit(e)}
                className="flex flex-wrap items-center gap-2"
              >
                <input
                  type="email"
                  required
                  value={teamEmailDraft}
                  onChange={(e) => setTeamEmailDraft(e.target.value)}
                  placeholder={
                    isHi ? 'member@gmail.com' : 'teammember@gmail.com'
                  }
                  aria-label="Authorized Team Email"
                  className="min-h-[38px] min-w-[200px] flex-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none sm:text-sm"
                />
                <input
                  type="text"
                  value={teamLabelDraft}
                  onChange={(e) => setTeamLabelDraft(e.target.value)}
                  placeholder={isHi ? 'नाम / लेबल (वैकल्पिक)' : 'Label (optional)'}
                  aria-label="Authorized Member Label"
                  className="min-h-[38px] w-36 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none sm:text-sm"
                />
                <button
                  type="submit"
                  disabled={isSavingMemberEmail || !teamEmailDraft.trim()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <MailCheck className="h-4 w-4" />
                  <span>
                    {isSavingMemberEmail
                      ? isHi
                        ? 'जोड़ रहा है...'
                        : 'Adding...'
                      : isHi
                        ? 'ईमेल अनुमति दें'
                        : 'Grant Access'}
                  </span>
                </button>
              </form>
            </div>

            {authorizedMembers.length > 0 && (
              <div className="flex flex-wrap gap-2 border-t border-amber-200 pt-3">
                {authorizedMembers.map((m) => (
                  <div
                    key={m.key}
                    className="inline-flex items-center gap-2 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs text-stone-800"
                  >
                    <span className="font-semibold text-emerald-900">
                      {m.label}
                    </span>
                    <span className="font-mono text-[11px] text-stone-600">
                      {m.email}
                    </span>
                    <button
                      type="button"
                      onClick={() => void onRevokeTeamMember(m.email)}
                      aria-label={`Revoke ${m.email}`}
                      title={isHi ? 'एक्सेस हटाएं' : 'Revoke access'}
                      className="rounded p-0.5 text-stone-500 hover:bg-rose-100 hover:text-rose-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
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
                {leaders.map((leader) => {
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
                })}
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
                {leaders.map((leader) => {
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
                })}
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
