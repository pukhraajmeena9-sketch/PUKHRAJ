import React, { useMemo } from 'react';
import {
  CalendarX2,
  HardDrive,
  LogOut,
  Sparkles,
  UploadCloud,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Lang, Prospect } from '../../types/app';

interface LeaderHeaderCardProps {
  lang: Lang;
  activeLeader: string;
  memberTabs: string[];
  selectedMember: string;
  prospects: Prospect[];
  presentCount: number;
  memberAttDate: string;
  onSelectMember: (member: string) => void;
  onOpenAddTeamMember: () => void;
  onOpenAttendancePopup: () => void;
  onOpenGemini: () => void;
  onOpenDrive: () => void;
  onOpenPartnerImport: () => void;
  onLeaderLogout: () => void;
  onDeleteTeamMember?: (name: string) => void;
}

export const LeaderHeaderCard: React.FC<LeaderHeaderCardProps> = React.memo(
  ({
    lang,
    activeLeader,
    memberTabs,
    selectedMember,
    prospects,
    presentCount,
    memberAttDate,
    onSelectMember,
    onOpenAddTeamMember,
    onOpenAttendancePopup,
    onOpenGemini,
    onOpenDrive,
    onOpenPartnerImport,
    onLeaderLogout,
    onDeleteTeamMember,
  }) => {
    const isHi = lang === 'hi';

    const memberCountMap = useMemo(() => {
      const counts: Record<string, number> = {};
      for (const p of prospects) {
        if (p.leader !== activeLeader || !p.name.trim()) continue;
        const m = p.member || p.leader;
        counts[m] = (counts[m] || 0) + 1;
      }
      return counts;
    }, [prospects, activeLeader]);

    return (
      <div className="space-y-4 rounded-xl border border-sky-300 bg-[#fffdf2] p-5 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-wider text-sky-800">
              LEADER PAGE · PARTNER FUNNEL
            </p>
            <h2 className="mt-1 text-xl font-bold text-stone-950 md:text-2xl">
              Leader: {activeLeader}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenAddTeamMember}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-emerald-500 whitespace-nowrap"
            >
              <UserPlus className="h-4 w-4" />
              <span>+ Add Team Member</span>
            </button>

            <button
              type="button"
              onClick={onOpenAttendancePopup}
              className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border border-emerald-400 bg-white px-3.5 py-2 text-xs font-bold text-stone-900 shadow-sm transition-colors hover:border-emerald-500 hover:bg-emerald-50 whitespace-nowrap"
            >
              <CalendarX2 className="h-4 w-4 shrink-0 text-emerald-700" />
              <span>{isHi ? 'टीम मेंबर Present:' : 'Team Present:'}</span>
              <span className="font-mono text-emerald-700 tabular-nums">
                {presentCount}/{memberTabs.length}
              </span>
              <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[11px] text-emerald-800">
                {memberAttDate}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenGemini}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-sky-300 bg-sky-100 px-3.5 py-2 text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-200 whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4" />
              <span>Gemini AI</span>
            </button>

            <button
              type="button"
              onClick={onOpenDrive}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-amber-300 bg-yellow-100 px-3.5 py-2 text-xs font-semibold text-stone-900 transition-colors hover:bg-amber-200 whitespace-nowrap"
            >
              <HardDrive className="h-4 w-4 text-amber-800" />
              <span>Google Drive</span>
            </button>

            <button
              type="button"
              onClick={onOpenPartnerImport}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-amber-300 bg-amber-100 px-3.5 py-2 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-200 whitespace-nowrap"
            >
              <UploadCloud className="h-4 w-4" />
              <span>
                {isHi ? 'शीट / CSV से अपलोड' : 'Upload Partner List'}
              </span>
            </button>

            <button
              type="button"
              onClick={onLeaderLogout}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-800 transition-colors hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700 whitespace-nowrap"
            >
              <LogOut className="h-4 w-4" />
              <span>{isHi ? 'लॉगआउट' : 'Logout'}</span>
            </button>
          </div>
        </div>

        {/* Team Members Selector Board */}
        <div className="border-t border-amber-200 pt-3.5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <label
                htmlFor="team-member-select"
                className="flex items-center gap-2 text-xs font-semibold text-stone-700"
              >
                <Users className="h-3.5 w-3.5 text-emerald-700" />
                <span>
                  {isHi
                    ? 'टीम सदस्य बोर्ड (सदस्य चुनें):'
                    : 'Team Members Board (Select Member):'}
                </span>
              </label>

              <select
                id="team-member-select"
                value={selectedMember}
                onChange={(e) => onSelectMember(e.target.value)}
                aria-label={
                  isHi
                    ? 'टीम सदस्य बोर्ड (सदस्य चुनें)'
                    : 'Team Members Board Select Member'
                }
                className="min-h-[36px] rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 focus:border-amber-600 focus:outline-none"
              >
                {memberTabs.map((member) => (
                  <option key={member} value={member}>
                    {member} ({memberCountMap[member] || 0})
                  </option>
                ))}
              </select>
              {selectedMember !== activeLeader && onDeleteTeamMember && (
                <button
                  type="button"
                  onClick={() => onDeleteTeamMember(selectedMember)}
                  title={
                    isHi
                      ? `${selectedMember} को हटाएं`
                      : `Remove ${selectedMember}`
                  }
                  aria-label={`Remove team member ${selectedMember}`}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-amber-300 bg-white text-stone-500 transition-colors hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <span className="font-mono text-xs font-semibold text-emerald-700 tabular-nums">
              {isHi ? 'चयनित:' : 'Selected:'} {selectedMember}
            </span>
          </div>
        </div>
      </div>
    );
  }
);

LeaderHeaderCard.displayName = 'LeaderHeaderCard';
