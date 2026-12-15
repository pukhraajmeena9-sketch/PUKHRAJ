import React, { useEffect, useMemo, useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import { DailyActivityLog, Lang } from '../../types/app';
import { getLocalDateKey } from '../../data/constants';

interface DailyActivityLogSectionProps {
  lang: Lang;
  activeLeader: string;
  selectedMember: string;
  dailyLogs: DailyActivityLog[];
  onUpsertDailyLog: (log: {
    date: string;
    callsDone: number;
    infoGiven: number;
    detailGiven?: number;
    plansShown: number;
    signups: number;
    note: string;
  }) => void;
  onDeleteDailyLog: (id: string) => void;
}

export const DailyActivityLogSection: React.FC<DailyActivityLogSectionProps> =
  React.memo(
    ({
      lang,
      activeLeader,
      selectedMember,
      dailyLogs,
      onUpsertDailyLog,
      onDeleteDailyLog,
    }) => {
      const isHi = lang === 'hi';
      const [logDate, setLogDate] = useState(getLocalDateKey());
      const [logCalls, setLogCalls] = useState<number | ''>('');
      const [logInfo, setLogInfo] = useState<number | ''>('');
      const [logDetail, setLogDetail] = useState<number | ''>('');
      const [logPlans, setLogPlans] = useState<number | ''>('');
      const [logSignups, setLogSignups] = useState<number | ''>('');
      const [logNote, setLogNote] = useState('');
      const [dailySearchDate, setDailySearchDate] = useState('');

      const leaderDailyLogs = useMemo(
        () =>
          dailyLogs.filter(
            (l) =>
              l.leader === activeLeader &&
              (l.member || l.leader) === selectedMember
          ),
        [dailyLogs, activeLeader, selectedMember]
      );

      useEffect(() => {
        const existing = leaderDailyLogs.find((l) => l.date === logDate);
        if (existing) {
          setLogCalls(existing.callsDone);
          setLogInfo(existing.infoGiven);
          setLogDetail(existing.detailGiven ?? '');
          setLogPlans(existing.plansShown);
          setLogSignups(existing.signups);
          setLogNote(existing.note);
        } else {
          setLogCalls('');
          setLogInfo('');
          setLogDetail('');
          setLogPlans('');
          setLogSignups('');
          setLogNote('');
        }
      }, [logDate, leaderDailyLogs]);

      const sortedFilteredLogs = useMemo(() => {
        const q = dailySearchDate.trim().toLowerCase();
        const filtered = q
          ? leaderDailyLogs.filter(
              (l) => l.date.includes(q) || l.note.toLowerCase().includes(q)
            )
          : leaderDailyLogs;
        return [...filtered].sort((a, b) => b.date.localeCompare(a.date));
      }, [leaderDailyLogs, dailySearchDate]);

      const handleDailyLogSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!logDate) return;
        onUpsertDailyLog({
          date: logDate,
          callsDone: Number(logCalls) || 0,
          infoGiven: Number(logInfo) || 0,
          detailGiven: Number(logDetail) || 0,
          plansShown: Number(logPlans) || 0,
          signups: Number(logSignups) || 0,
          note: logNote.trim(),
        });
      };

      return (
        <div className="space-y-4 rounded-xl border border-emerald-300 bg-[#fffdf2] p-5 shadow-sm">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-bold text-emerald-800">
                {isHi
                  ? '📅 दिनांक-वार दैनिक गतिविधि और प्रगति रिपोर्ट (Date-Wise Daily Log)'
                  : '📅 Date-Wise Daily Activity & Progress Log'}
              </h3>
              <p className="text-xs text-stone-600">
                {isHi
                  ? 'हर दिन की तारीख चुनकर अपनी टीम की कॉल, इन्फो, प्लान और साइनअप की प्रगति दर्ज करें।'
                  : 'Select any date to log or update daily team calls, info given, plans, and signups.'}
              </p>
            </div>
          </div>

          <form
            onSubmit={handleDailyLogSubmit}
            className="grid grid-cols-1 gap-3 rounded-lg border border-amber-200 bg-yellow-50 p-4 sm:grid-cols-2 lg:grid-cols-6"
          >
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                {isHi ? 'तारीख (Date)' : 'Date'}
              </label>
              <input
                type="date"
                value={logDate}
                onChange={(e) => setLogDate(e.target.value)}
                required
                className="w-full rounded border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-stone-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                {isHi ? 'कॉल (Calls)' : 'Calls'}
              </label>
              <input
                type="number"
                min="0"
                value={logCalls}
                onChange={(e) =>
                  setLogCalls(e.target.value === '' ? '' : Number(e.target.value))
                }
                placeholder="0"
                className="w-full rounded border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-stone-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                {isHi ? 'इन्फो (Info)' : 'Info Given'}
              </label>
              <input
                type="number"
                min="0"
                value={logInfo}
                onChange={(e) =>
                  setLogInfo(e.target.value === '' ? '' : Number(e.target.value))
                }
                placeholder="0"
                className="w-full rounded border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-stone-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                {isHi ? 'डिटेल (Detail)' : 'Detail'}
              </label>
              <input
                type="number"
                min="0"
                value={logDetail}
                onChange={(e) =>
                  setLogDetail(
                    e.target.value === '' ? '' : Number(e.target.value)
                  )
                }
                placeholder="0"
                className="w-full rounded border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-stone-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                {isHi ? 'प्लान / लाइनअप (Plans)' : 'Plans Shown'}
              </label>
              <input
                type="number"
                min="0"
                value={logPlans}
                onChange={(e) =>
                  setLogPlans(e.target.value === '' ? '' : Number(e.target.value))
                }
                placeholder="0"
                className="w-full rounded border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-stone-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-stone-700">
                {isHi ? 'साइनअप / क्लोज़ (Signups)' : 'Signups'}
              </label>
              <input
                type="number"
                min="0"
                value={logSignups}
                onChange={(e) =>
                  setLogSignups(
                    e.target.value === '' ? '' : Number(e.target.value)
                  )
                }
                placeholder="0"
                className="w-full rounded border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-stone-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div className="flex flex-col items-center gap-2 sm:col-span-2 sm:flex-row lg:col-span-6">
              <input
                type="text"
                value={logNote}
                onChange={(e) => setLogNote(e.target.value)}
                placeholder={
                  isHi
                    ? 'आज का विशेष विवरण / रिमार्क...'
                    : 'Today specific remarks / notes...'
                }
                className="flex-1 rounded border border-amber-300 bg-white px-3 py-1.5 text-xs text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[36px] w-full rounded bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white transition-colors hover:bg-emerald-500 sm:w-auto whitespace-nowrap"
              >
                {isHi ? 'दैनिक डेटा सेव करें' : 'Save Daily Log'}
              </button>
            </div>
          </form>

          {leaderDailyLogs.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-stone-700">
                  {isHi
                    ? 'पुराना दिनांक-वार रिकॉर्ड (Date-Wise History):'
                    : 'Date-Wise History:'}
                </span>
                <div className="relative w-48">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-500" />
                  <input
                    type="text"
                    value={dailySearchDate}
                    onChange={(e) => setDailySearchDate(e.target.value)}
                    placeholder={
                      isHi ? 'तारीख से खोजें (उदा. 2026)...' : 'Search by date...'
                    }
                    className="w-full rounded border border-amber-300 bg-white py-1 pl-8 pr-3 text-xs text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-amber-200 bg-white">
                <table className="w-full border-collapse text-left text-xs text-stone-800">
                  <thead>
                    <tr className="border-b border-amber-200 bg-yellow-100 text-[10px] font-semibold uppercase tracking-wider text-emerald-900">
                      <th className="px-3 py-2">{isHi ? 'तारीख' : 'Date'}</th>
                      <th className="px-3 py-2 text-center">
                        {isHi ? 'कॉल' : 'Calls'}
                      </th>
                      <th className="px-3 py-2 text-center">
                        {isHi ? 'इन्फो' : 'Info'}
                      </th>
                      <th className="px-3 py-2 text-center font-bold text-amber-900">
                        {isHi ? 'डिटेल' : 'Detail'}
                      </th>
                      <th className="px-3 py-2 text-center">
                        {isHi ? 'प्लान' : 'Plans'}
                      </th>
                      <th className="px-3 py-2 text-center">
                        {isHi ? 'साइनअप' : 'Signups'}
                      </th>
                      <th className="px-3 py-2">
                        {isHi ? 'रिमार्क / विवरण' : 'Remarks'}
                      </th>
                      <th className="px-3 py-2 text-center">
                        {isHi ? 'हटाएं' : 'Action'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-200/80 bg-white">
                    {sortedFilteredLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-yellow-50">
                        <td className="px-3 py-2 font-mono font-semibold text-emerald-800 whitespace-nowrap">
                          {log.date}
                        </td>
                        <td className="px-3 py-2 text-center font-mono tabular-nums">
                          {log.callsDone}
                        </td>
                        <td className="px-3 py-2 text-center font-mono tabular-nums">
                          {log.infoGiven}
                        </td>
                        <td className="px-3 py-2 text-center font-mono font-semibold text-amber-800 tabular-nums">
                          {log.detailGiven || 0}
                        </td>
                        <td className="px-3 py-2 text-center font-mono tabular-nums">
                          {log.plansShown}
                        </td>
                        <td className="px-3 py-2 text-center font-mono font-bold text-amber-800 tabular-nums">
                          {log.signups}
                        </td>
                        <td className="max-w-xs truncate px-3 py-2 text-stone-700">
                          {log.note || '—'}
                        </td>
                        <td className="px-3 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => onDeleteDailyLog(log.id)}
                            aria-label={`Delete log for ${log.date}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded text-stone-500 hover:text-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      );
    }
  );

DailyActivityLogSection.displayName = 'DailyActivityLogSection';
