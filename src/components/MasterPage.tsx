import React, { useState } from 'react';
import {
  Download,
  BookOpen,
  UploadCloud,
  DownloadCloud,
  RefreshCw,
  Trash2,
  UserPlus,
  Plus,
} from 'lucide-react';
import {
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
  onOpenLeader: (leader: string) => void;
  onOpenTraining: () => void;
  onSyncToSheet: () => void;
  onPullFromSheet: () => void;
  onToast: (msgHi: string, msgEn: string) => void;
  onAddLeader: (name: string, customPin?: string) => void;
  onDeleteLeader?: (leader: string) => void;
}

export const MasterPage: React.FC<MasterPageProps> = ({
  lang,
  leaders,
  prospects,
  dailyLogs,
  memberAttendance,
  spreadsheetId,
  canSyncSheets,
  isSyncing,
  onOpenLeader,
  onOpenTraining,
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

  const getLeaderPresentCount = (leader: string) =>
    memberAttendance.filter(
      (r) =>
        r.leader === leader &&
        r.status === 'Present' &&
        (attShowAllDates || !attDateFilter || r.date === attDateFilter)
    ).length;

  const grandTotalPresent = leaders.reduce(
    (sum, leader) => sum + getLeaderPresentCount(leader),
    0
  );

  const getCounts = (leader: string) => {
    const list = prospects.filter((p) => p.leader === leader);
    return {
      Info: list.filter((p) => p.stage === 'Info').length,
      Detail: list.filter((p) => p.stage === 'Detail').length,
      PlanLine: list.filter((p) => p.stage === 'Plan Line').length,
      CompletePlan: list.filter((p) => p.stage === 'Complete Plan').length,
      Signup: list.filter((p) => p.stage === 'Signup').length,
      TrainingList: list.filter((p) => p.stage === 'Training').length,
    };
  };

  const totals = leaders.reduce(
    (acc, leader) => {
      const c = getCounts(leader);
      acc.Info += c.Info;
      acc.Detail += c.Detail;
      acc.PlanLine += c.PlanLine;
      acc.CompletePlan += c.CompletePlan;
      acc.Signup += c.Signup;
      acc.TrainingList += c.TrainingList;
      return acc;
    },
    {
      Info: 0,
      Detail: 0,
      PlanLine: 0,
      CompletePlan: 0,
      Signup: 0,
      TrainingList: 0,
    }
  );

  const getDateCounts = (leader: string, date: string) => {
    const list = prospects.filter(
      (p) =>
        p.leader === leader &&
        (p.updatedAt === date || (p.connectupAt && p.connectupAt.startsWith(date)))
    );
    const log = dailyLogs.find((l) => l.leader === leader && l.date === date);

    return {
      Info: Math.max(list.filter((p) => p.stage === 'Info').length, log?.infoGiven || 0),
      Detail: Math.max(list.filter((p) => p.stage === 'Detail').length, log?.detailGiven || 0),
      PlanLine: Math.max(list.filter((p) => p.stage === 'Plan Line').length, log?.plansShown || 0),
      CompletePlan: list.filter((p) => p.stage === 'Complete Plan').length,
      Signup: Math.max(list.filter((p) => p.stage === 'Signup').length, log?.signups || 0),
      TrainingList: list.filter((p) => p.stage === 'Training').length,
    };
  };

  const dateTotals = leaders.reduce(
    (acc, leader) => {
      const c = getDateCounts(leader, masterDate);
      acc.Info += c.Info;
      acc.Detail += c.Detail;
      acc.PlanLine += c.PlanLine;
      acc.CompletePlan += c.CompletePlan;
      acc.Signup += c.Signup;
      acc.TrainingList += c.TrainingList;
      return acc;
    },
    {
      Info: 0,
      Detail: 0,
      PlanLine: 0,
      CompletePlan: 0,
      Signup: 0,
      TrainingList: 0,
    }
  );

  const handleExportCSV = () => {
    const rows: Array<Array<string | number>> = [
      [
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

    leaders.forEach((leader) => {
      const c = getCounts(leader);
      rows.push([
        `"${leader.replace(/"/g, '""')}"`,
        c.Info,
        c.Detail,
        c.PlanLine,
        c.CompletePlan,
        c.Signup,
        c.TrainingList,
        getLeaderPresentCount(leader),
      ]);
    });

    rows.push([
      'GRAND TOTAL',
      totals.Info,
      totals.Detail,
      totals.PlanLine,
      totals.CompletePlan,
      totals.Signup,
      totals.TrainingList,
      grandTotalPresent,
    ]);

    const csvContent = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `PUKHRA_Team_Master_Data_${getLocalDateKey()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onToast('CSV फ़ाइल डाउनलोड हो गई', 'CSV file exported');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-xl border border-slate-800 bg-slate-900 p-6 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-wider text-amber-400">
            MASTER CONTROL CENTER · ADMIN VIEW
          </p>
          <h2 className="mt-1 text-xl font-bold text-slate-50 md:text-2xl">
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
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isSyncing ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <DownloadCloud className="h-4 w-4 text-sky-400" />
                )}
                <span>{isHi ? 'Sheet से लोड' : 'Load Sheet'}</span>
              </button>
              <button
                type="button"
                disabled={isSyncing}
                onClick={onSyncToSheet}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-600/20 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-600/30 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <UploadCloud className="h-4 w-4" />
                <span>{isHi ? 'Sheet सिंक' : 'Sync Sheet'}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onOpenTraining}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-500/20 whitespace-nowrap shrink-0"
          >
            <BookOpen className="h-4 w-4" />
            <span>{isHi ? 'ट्रेनिंग चेकलिस्ट' : 'Training Center'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-sky-500 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" />
            <span>{isHi ? 'CSV डाउनलोड करें' : 'Export CSV'}</span>
          </button>
        </div>
      </div>

      {/* Master Admin Leader Management (Add New Leader) */}
      <form
        onSubmit={handleAddLeaderSubmit}
        className="rounded-xl border border-amber-500/30 bg-slate-900 p-5"
      >
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-2.5">
            <UserPlus className="h-5 w-5 shrink-0 text-amber-400" />
            <div>
              <h3 className="text-sm font-bold text-slate-100">
                {isHi
                  ? 'नया लीडर जोड़ें (Master Admin Authority)'
                  : 'Add New Leader (Master Admin Only)'}
              </h3>
              <p className="text-xs text-slate-400">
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
              className="min-h-[40px] min-w-[180px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none sm:text-sm"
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
              className="min-h-[40px] w-28 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none sm:text-sm"
            />
            <button
              type="submit"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap shrink-0 sm:text-sm"
            >
              <Plus className="h-4 w-4" />
              <span>{isHi ? 'लीडर जोड़ें' : 'Add Leader'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Main Funnel Summary Table */}
      <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-800 bg-slate-950/70 px-6 py-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              {isHi
                ? 'लीडर-वार फनल सारांश (Leader-wise Funnel Summary)'
                : 'Leader-wise Funnel Summary'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              {isHi
                ? 'प्रत्येक लीडर के नाम पर क्लिक करके उनका व्यक्तिगत पोर्टल खोलें। Present कॉलम के लिए तारीख चुनें।'
                : 'Click any leader name to open their personal portal view. Select a date for Team Present Count.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-emerald-300 whitespace-nowrap">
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
              className="min-h-[36px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono text-xs font-bold text-emerald-300 focus:border-emerald-400 focus:outline-none disabled:opacity-40"
            />
            <button
              type="button"
              onClick={() => setAttShowAllDates((v) => !v)}
              className={`min-h-[36px] rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                attShowAllDates
                  ? 'border-emerald-400 bg-emerald-600 text-white'
                  : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {isHi ? 'सभी तारीख' : 'All Dates'}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm text-slate-200">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950 text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-amber-400">
                <th className="px-5 py-3 text-left">
                  {isHi ? 'लीडर का नाम' : 'Leader Name'}
                </th>
                <th className="px-3 py-3 text-right">Info</th>
                <th className="px-3 py-3 text-right font-bold text-amber-300">Detail</th>
                <th className="px-3 py-3 text-right">Plan Lineup</th>
                <th className="px-3 py-3 text-right">Complete Plan</th>
                <th className="px-3 py-3 text-right">Signup / Followup</th>
                <th className="px-3 py-3 text-right">Training</th>
                <th className="px-5 py-3 text-right text-emerald-400">
                  {isHi ? 'टीम Present' : 'Team Present'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {leaders.map((leader) => {
                const c = getCounts(leader);
                const presentCount = getLeaderPresentCount(leader);
                return (
                  <tr
                    key={leader}
                    className="transition-colors hover:bg-slate-800/40"
                  >
                    <td className="px-5 py-3 text-left font-semibold text-slate-100">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenLeader(leader)}
                          className="text-left text-sky-400 hover:text-sky-300 hover:underline"
                        >
                          {leader}
                        </button>
                        {onDeleteLeader && (
                          <button
                            type="button"
                            onClick={() => onDeleteLeader(leader)}
                            title={isHi ? 'लीडर हटाएं' : 'Delete leader'}
                            aria-label={`Delete leader ${leader}`}
                            className="p-1 rounded text-slate-500 hover:bg-rose-500/20 hover:text-rose-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-200">
                      {c.Info}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-amber-300 font-semibold">
                      {c.Detail}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-200">
                      {c.PlanLine}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-200">
                      {c.CompletePlan}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-400 font-semibold">
                      {c.Signup}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-amber-400 font-semibold">
                      {c.TrainingList}
                    </td>
                    <td
                      className={`px-5 py-3 text-right font-mono font-bold tabular-nums ${
                        presentCount > 0 ? 'text-emerald-400' : 'text-slate-500'
                      }`}
                    >
                      {presentCount}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-emerald-500/40 bg-emerald-950/40 font-bold text-emerald-300">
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
                <td className="px-5 py-3.5 text-right font-mono text-emerald-300 tabular-nums">
                  {grandTotalPresent}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Date-Wise Master Backend Report Section - SAME COLUMNS AS ABOVE */}
      <div className="overflow-hidden rounded-xl border border-emerald-500/30 bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-800 bg-slate-950/70 px-6 py-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h3 className="text-base font-bold text-emerald-400">
              {isHi
                ? '📅 दिनांक-वार मास्टर बैकएंड रिपोर्ट (Date-Wise Master Report)'
                : '📅 Date-Wise Master Backend Report'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              {isHi
                ? 'तारीख चुनकर सभी लीडर्स का उस दिन का संपूर्ण फनल डेटा देखें।'
                : 'Select a date to view funnel data for all leaders on that date.'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-slate-300 whitespace-nowrap">
              {isHi ? 'तारीख चुनें:' : 'Select Date:'}
            </label>
            <input
              type="date"
              value={masterDate}
              onChange={(e) => setMasterDate(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-mono font-bold text-emerald-300 focus:border-emerald-400 focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm text-slate-200">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950 text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-emerald-400">
                <th className="px-5 py-3 text-left">
                  {isHi ? 'लीडर का नाम' : 'Leader Name'}
                </th>
                <th className="px-3 py-3 text-right">Info</th>
                <th className="px-3 py-3 text-right font-bold text-amber-300 bg-black">Detail</th>
                <th className="px-3 py-3 text-right">Plan Lineup</th>
                <th className="px-3 py-3 text-right">Complete Plan</th>
                <th className="px-3 py-3 text-right">Signup / Followup</th>
                <th className="px-5 py-3 text-right">Training</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {leaders.map((leader) => {
                const c = getDateCounts(leader, masterDate);
                const presentCountOnDate = memberAttendance.filter(
                  (r) =>
                    r.leader === leader &&
                    r.date === masterDate &&
                    r.status === 'Present'
                ).length;
                return (
                  <tr
                    key={leader}
                    className="transition-colors hover:bg-slate-800/40"
                  >
                    <td className="px-5 py-3 text-left font-semibold text-slate-100">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <button
                            type="button"
                            onClick={() => onOpenLeader(leader)}
                            className="text-left text-sky-400 hover:text-sky-300 hover:underline"
                          >
                            {leader}
                          </button>
                          {presentCountOnDate > 0 && (
                            <div className="mt-0.5 font-mono text-[10px] font-semibold text-emerald-400 tabular-nums">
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
                            className="p-1 rounded text-slate-500 hover:bg-rose-500/20 hover:text-rose-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-200">
                      {c.Info}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-amber-300 font-semibold">
                      {c.Detail}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-200">
                      {c.PlanLine}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-200">
                      {c.CompletePlan}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-400 font-semibold">
                      {c.Signup}
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-amber-400 font-semibold">
                      {c.TrainingList}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-emerald-500/40 bg-emerald-950/40 font-bold text-emerald-300">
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
};
