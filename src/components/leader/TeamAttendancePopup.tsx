import React from 'react';
import { CalendarX2, CheckCheck, Save, X } from 'lucide-react';
import { Lang } from '../../types/app';

interface TeamAttendancePopupProps {
  isOpen: boolean;
  lang: Lang;
  memberTabs: string[];
  memberAttDate: string;
  attStatusMap: Record<string, 'Present' | 'Absent'>;
  presentCount: number;
  absentCount: number;
  attIsSaving: boolean;
  onChangeDate: (date: string) => void;
  onToggleStatus: (memberName: string, status: 'Present' | 'Absent') => void;
  onMarkAllPresent: () => void;
  onSaveAttendance: () => void;
  onClose: () => void;
}

export const TeamAttendancePopup: React.FC<TeamAttendancePopupProps> = React.memo(
  ({
    isOpen,
    lang,
    memberTabs,
    memberAttDate,
    attStatusMap,
    presentCount,
    absentCount,
    attIsSaving,
    onChangeDate,
    onToggleStatus,
    onMarkAllPresent,
    onSaveAttendance,
    onClose,
  }) => {
    if (!isOpen) return null;
    const isHi = lang === 'hi';

    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
        aria-label="Team Present Attendance"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-[300px] max-w-full overflow-hidden rounded-xl border border-emerald-400 bg-[#fffdf2] shadow-2xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-yellow-100 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <CalendarX2 className="h-4 w-4 shrink-0 text-emerald-700" />
              <span className="text-xs font-bold text-stone-900">
                {isHi ? 'टीम मेंबर Present:' : 'Team Present:'}{' '}
                <span className="font-mono text-emerald-700 tabular-nums">
                  {presentCount}/{memberTabs.length}
                </span>
                {absentCount > 0 && (
                  <span className="ml-1.5 font-mono text-[11px] text-rose-700 tabular-nums">
                    · Absent: {absentCount}
                  </span>
                )}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <input
                id="member-att-date"
                type="date"
                value={memberAttDate}
                onChange={(e) => onChangeDate(e.target.value)}
                aria-label="Attendance Date"
                className="min-h-[30px] rounded-md border border-amber-300 bg-white px-2 py-0.5 font-mono text-xs font-bold text-stone-900 focus:border-sky-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={onMarkAllPresent}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-emerald-400 bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800 transition-colors hover:bg-emerald-200 whitespace-nowrap"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Mark All Present</span>
              </button>
              <button
                type="button"
                disabled={attIsSaving}
                onClick={onSaveAttendance}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-md bg-sky-600 px-2.5 py-0.5 text-xs font-bold text-white transition-colors hover:bg-sky-500 disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{attIsSaving ? 'Saving...' : 'Save Attendance'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Team Present popup"
                className="ml-1 inline-flex h-[30px] w-[30px] items-center justify-center rounded-md border border-amber-300 bg-white text-stone-600 transition-colors hover:bg-amber-100 hover:text-stone-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="max-h-[60vh] overflow-auto bg-white">
            <table className="w-full border-collapse text-left text-xs text-stone-800">
              <thead className="sticky top-0 z-10 border-b border-amber-200 bg-yellow-100">
                <tr className="text-[11px] font-semibold text-stone-800">
                  <th className="w-8 px-1.5 py-1.5 text-center">#</th>
                  <th className="px-2 py-1.5">Member Name</th>
                  <th className="w-14 px-1.5 py-1.5 text-center text-rose-700">
                    Absent
                  </th>
                  <th className="w-14 px-1.5 py-1.5 text-center text-emerald-700">
                    Present
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-200/80 bg-white">
                {memberTabs.map((member, idx) => {
                  const status = attStatusMap[member];
                  const isPresent = status === 'Present';
                  const isAbsent = status === 'Absent';
                  return (
                    <tr
                      key={member}
                      className={`h-8 transition-colors hover:bg-yellow-50 ${
                        isPresent
                          ? 'bg-emerald-50'
                          : isAbsent
                            ? 'bg-rose-50'
                            : ''
                      }`}
                    >
                      <td className="px-1.5 py-1 text-center font-mono text-[11px] text-stone-500 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-2 py-1 font-medium text-stone-900">
                        {member}
                      </td>
                      <td className="px-1.5 py-1 text-center">
                        <input
                          type="checkbox"
                          checked={isAbsent}
                          onChange={() => onToggleStatus(member, 'Absent')}
                          aria-label={`Mark ${member} Absent`}
                          className="h-4 w-4 cursor-pointer accent-rose-600 align-middle"
                        />
                      </td>
                      <td className="px-1.5 py-1 text-center">
                        <input
                          type="checkbox"
                          checked={isPresent}
                          onChange={() => onToggleStatus(member, 'Present')}
                          aria-label={`Mark ${member} Present`}
                          className="h-4 w-4 cursor-pointer accent-emerald-600 align-middle"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }
);

TeamAttendancePopup.displayName = 'TeamAttendancePopup';
