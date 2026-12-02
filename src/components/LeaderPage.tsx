import React, { useState, useEffect } from 'react';
import {
  Trash2,
  UploadCloud,
  GraduationCap,
  FileSpreadsheet,
  RefreshCw,
  ListPlus,
  Search,
  X,
  Sparkles,
  Check,
  LogOut,
  BookOpen,
  ExternalLink,
  UserPlus,
  Users,
  CalendarX2,
  CheckCheck,
  Save,
} from 'lucide-react';
import {
  AttendanceBatchItem,
  DailyActivityLog,
  FunnelStage,
  Lang,
  MemberAttendanceRecord,
  Prospect,
  Zone,
} from '../types/app';
import {
  FUNNEL_STAGES,
  formatLocalDateTime,
  getLocalDateKey,
} from '../data/constants';

interface LeaderPageProps {
  lang: Lang;
  activeLeader: string;
  teamMembers: string[];
  activeMember: string;
  onSelectMember: (member: string) => void;
  onAddTeamMember: (name: string) => void;
  onDeleteTeamMember?: (name: string) => void;
  onLeaderLogout: () => void;
  stageFilter: FunnelStage | 'ALL';
  prospects: Prospect[];
  canSyncSheets: boolean;
  hasSpreadsheet: boolean;
  isSyncing: boolean;
  onSetStageFilter: (stage: FunnelStage | 'ALL') => void;
  onBulkAddProspects: (
    items: Array<{
      name: string;
      phone: string;
      zone: Zone;
      stage: FunnelStage;
      note?: string;
      connectupAt?: string;
    }>
  ) => void;
  onUpdateProspectDetails: (
    prospectId: string,
    updates: {
      name?: string;
      phone?: string;
      note?: string;
    }
  ) => void;
  onUpsertSlotProspect: (
    slotNumber: number,
    updates: {
      name?: string;
      phone?: string;
      zone?: Zone;
      note?: string;
      connectupAt?: string;
    }
  ) => void;
  onUpdateConnectup: (prospectId: string, zone: Zone) => void;
  onPromotePositive: (prospectId: string) => void;
  onSaveNote: (prospectId: string, note: string) => void;
  onDeleteProspect: (prospectId: string) => void;
  onOpenPartnerImport: () => void;
  onUploadToGoogleSheet: () => void;
  onOpenGemini: (prospect?: Prospect) => void;
  dailyLogs: DailyActivityLog[];
  memberAttendance: MemberAttendanceRecord[];
  onSaveAttendanceBatch: (
    leader: string,
    date: string,
    items: AttendanceBatchItem[]
  ) => Promise<void> | void;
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
  onOpenTraining?: (traineeName?: string) => void;
  onDeleteTrainee?: (name: string) => void;
  onMoveProspectStage: (prospectId: string, targetStage: FunnelStage) => void;
}

const SIX_STAGE_BOXES: FunnelStage[] = [
  'Info',
  'Detail',
  'Plan Line',
  'Complete Plan',
  'Follow Up',
  'Training',
];

const NEXT_STAGE_MAP: Record<FunnelStage, FunnelStage | null> = {
  'Name List': 'Info',
  Info: 'Detail',
  Detail: 'Plan Line',
  'Plan Line': 'Complete Plan',
  'Complete Plan': 'Follow Up',
  'Follow Up': 'Training',
  Signup: 'Training',
  Training: null,
};

const formatStageDisplay = (stage: FunnelStage): string => {
  if (stage === 'Plan Line') return 'Plan Lineup';
  if (stage === 'Signup') return 'Signup / Followup';
  return stage;
};

export const LeaderPage: React.FC<LeaderPageProps> = ({
  lang,
  activeLeader,
  teamMembers,
  activeMember,
  onSelectMember,
  onAddTeamMember,
  onDeleteTeamMember,
  onLeaderLogout,
  stageFilter,
  prospects,
  canSyncSheets,
  hasSpreadsheet,
  isSyncing,
  onSetStageFilter,
  onBulkAddProspects,
  onUpdateProspectDetails,
  onUpdateConnectup,
  onPromotePositive,
  onSaveNote,
  onDeleteProspect,
  onOpenPartnerImport,
  onUploadToGoogleSheet,
  onUpsertSlotProspect,
  onOpenGemini,
  dailyLogs,
  memberAttendance,
  onSaveAttendanceBatch,
  onUpsertDailyLog,
  onDeleteDailyLog,
  onOpenTraining,
  onDeleteTrainee,
  onMoveProspectStage,
}) => {
  const isHi = lang === 'hi';
  const selectedMember = activeMember || activeLeader;
  const memberTabs =
    teamMembers && teamMembers.length > 0 ? teamMembers : [activeLeader];

  const [showBulkBox, setShowBulkBox] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Add Team Member modal state (for adding a member to the Team Members Selector Board)
  const [isAddTeamMemberOpen, setIsAddTeamMemberOpen] = useState(false);
  const [teamMemberDraft, setTeamMemberDraft] = useState('');

  // Add Partner modal state (for adding a prospect to the selected member's Name List)
  const [isAddPartnerOpen, setIsAddPartnerOpen] = useState(false);
  const [newPartnerName, setNewPartnerName] = useState('');
  const [newPartnerPhone, setNewPartnerPhone] = useState('');
  const [newPartnerStage, setNewPartnerStage] = useState<FunnelStage>(FUNNEL_STAGES[0]);

  // Team Member Attendance Present/Absent state
  const [isAttendancePopupOpen, setIsAttendancePopupOpen] = useState(false);
  const [memberAttDate, setMemberAttDate] = useState(getLocalDateKey());
  const [attStatusMap, setAttStatusMap] = useState<
    Record<string, 'Present' | 'Absent'>
  >({});
  const [attIsDirty, setAttIsDirty] = useState(false);
  const [attIsSaving, setAttIsSaving] = useState(false);

  const buildAttStatusMap = () => {
    const next: Record<string, 'Present' | 'Absent'> = {};
    for (const m of memberTabs) {
      const rec = memberAttendance.find(
        (r) =>
          r.date === memberAttDate &&
          r.leader === activeLeader &&
          r.memberName === m &&
          (r.status === 'Present' || r.status === 'Absent')
      );
      if (rec) {
        next[m] = rec.status;
      }
    }
    return next;
  };

  useEffect(() => {
    setAttStatusMap(buildAttStatusMap());
    setAttIsDirty(false);
  }, [activeLeader, memberAttDate]);

  useEffect(() => {
    if (!attIsDirty) {
      setAttStatusMap(buildAttStatusMap());
    }
  }, [memberTabs, memberAttendance, memberAttDate, activeLeader, attIsDirty]);

  const presentCount = memberTabs.filter(
    (m) => attStatusMap[m] === 'Present'
  ).length;
  const absentCount = memberTabs.filter(
    (m) => attStatusMap[m] === 'Absent'
  ).length;

  const handleSetAttStatus = (
    memberName: string,
    status: 'Present' | 'Absent'
  ) => {
    setAttStatusMap((prev) => {
      const next = { ...prev };
      if (next[memberName] === status) {
        delete next[memberName];
      } else {
        next[memberName] = status;
      }
      return next;
    });
    setAttIsDirty(true);
  };

  const handleMarkAllAttPresent = () => {
    const next: Record<string, 'Present' | 'Absent'> = {};
    for (const m of memberTabs) {
      next[m] = 'Present';
    }
    setAttStatusMap(next);
    setAttIsDirty(true);
  };

  const handleSaveLeaderAttendance = async () => {
    if (attIsSaving) return;
    setAttIsSaving(true);
    try {
      const items: AttendanceBatchItem[] = memberTabs.map((memberName) => ({
        memberName,
        status: attStatusMap[memberName] ?? null,
      }));
      await onSaveAttendanceBatch(activeLeader, memberAttDate, items);
      setAttIsDirty(false);
    } finally {
      setAttIsSaving(false);
    }
  };

  // Daily Activity Log state
  const [logDate, setLogDate] = useState(getLocalDateKey());
  const [logCalls, setLogCalls] = useState<number | ''>('');
  const [logInfo, setLogInfo] = useState<number | ''>('');
  const [logDetail, setLogDetail] = useState<number | ''>('');
  const [logPlans, setLogPlans] = useState<number | ''>('');
  const [logSignups, setLogSignups] = useState<number | ''>('');
  const [logNote, setLogNote] = useState('');

  const leaderDailyLogs = dailyLogs.filter(
    (l) => l.leader === activeLeader && (l.member || l.leader) === selectedMember
  );
  const [dailySearchDate, setDailySearchDate] = useState('');

  useEffect(() => {
    const existing = dailyLogs.find(
      (l) =>
        l.leader === activeLeader &&
        (l.member || l.leader) === selectedMember &&
        l.date === logDate
    );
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
  }, [logDate, activeLeader, selectedMember, dailyLogs]);

  const filteredDailyLogs = leaderDailyLogs.filter((l) => {
    if (!dailySearchDate.trim()) return true;
    return (
      l.date.includes(dailySearchDate.trim()) ||
      l.note.toLowerCase().includes(dailySearchDate.trim().toLowerCase())
    );
  });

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

  // Note modal state for [N] Normal
  const [editingProspect, setEditingProspect] = useState<Prospect | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const leaderProspects = prospects.filter(
    (p) => p.leader === activeLeader && (p.member || p.leader) === selectedMember
  );

  // Active stage defaults to 'Name List' unless user picks a specific box or 'ALL'
  const currentStage: FunnelStage | 'ALL' = stageFilter;

  const countForStage = (st: FunnelStage) =>
    leaderProspects.filter((p) => p.stage === st).length;

  const nameListProspects = leaderProspects.filter(
    (p) => p.stage === 'Name List'
  );

  // Build 100-row Name List (SN 1..100, expanding if >100 exist)
  const slotRowsMap = new Map<number, Prospect>();
  const unslottedProspects: Prospect[] = [];
  for (const p of nameListProspects) {
    if (p.slotNumber && p.slotNumber >= 1 && !slotRowsMap.has(p.slotNumber)) {
      slotRowsMap.set(p.slotNumber, p);
    } else {
      unslottedProspects.push(p);
    }
  }
  let nextOpenSlot = 1;
  for (const p of unslottedProspects) {
    while (slotRowsMap.has(nextOpenSlot)) {
      nextOpenSlot += 1;
    }
    slotRowsMap.set(nextOpenSlot, p);
    nextOpenSlot += 1;
  }
  const totalSlotsCount = Math.max(100, ...Array.from(slotRowsMap.keys()), 100);
  const listSlots = Array.from({ length: totalSlotsCount }, (_, idx) => {
    const sn = idx + 1;
    return { sn, prospect: slotRowsMap.get(sn) || null };
  });

  const visibleProspects = leaderProspects
    .filter((p) => (currentStage === 'ALL' ? true : p.stage === currentStage))
    .filter((p) => {
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) || p.phone.toLowerCase().includes(q)
      );
    });

  const handleGenerate100Slots = () => {
    const existingTotal = leaderProspects.length;
    const needed = Math.max(0, 100 - existingTotal);
    if (needed === 0) return;

    const nowStr = formatLocalDateTime();
    const items = Array.from({ length: needed }, (_, idx) => ({
      name: `Partner ${existingTotal + idx + 1}`,
      phone: '—',
      zone: 'Pending' as Zone,
      stage: 'Name List' as FunnelStage,
      note: '',
      connectupAt: nowStr,
    }));
    onBulkAddProspects(items);
    onSetStageFilter('Name List');
  };

  const handleAddTeamMemberSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = teamMemberDraft.trim();
    if (!trimmed) return;
    onAddTeamMember(trimmed);
    setTeamMemberDraft('');
    setIsAddTeamMemberOpen(false);
  };

  const openAddPartnerModal = (defaultStage: FunnelStage = FUNNEL_STAGES[0]) => {
    setNewPartnerName('');
    setNewPartnerPhone('');
    setNewPartnerStage(defaultStage);
    setIsAddPartnerOpen(true);
  };

  const handleAddPartnerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newPartnerName.trim();
    if (!trimmedName) return;

    onBulkAddProspects([
      {
        name: trimmedName,
        phone: newPartnerPhone.trim() || '—',
        zone: 'Pending',
        stage: newPartnerStage,
        note: '',
        connectupAt: formatLocalDateTime(),
      },
    ]);
    onSetStageFilter(newPartnerStage);
    setNewPartnerName('');
    setNewPartnerPhone('');
    setNewPartnerStage(FUNNEL_STAGES[0]);
    setIsAddPartnerOpen(false);
  };

  const handleAddSinglePartner = () => {
    openAddPartnerModal('Name List');
  };

  const handleBulkPasteSubmit = () => {
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 100);
    if (lines.length === 0) return;

    const nowStr = formatLocalDateTime();
    const items = lines.map((line) => {
      const parts = line.split(/[,\t|]+/).map((s) => s.trim());
      return {
        name: parts[0] || line,
        phone: parts[1] || '—',
        zone: 'Pending' as Zone,
        stage: 'Name List' as FunnelStage,
        note: parts[2] || '',
        connectupAt: nowStr,
      };
    });
    onBulkAddProspects(items);
    onSetStageFilter('Name List');
    setBulkText('');
    setShowBulkBox(false);
  };

  const openNoteDialog = (p: Prospect) => {
    setEditingProspect(p);
    setNoteDraft(p.note || '');
  };

  const handleNoteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProspect) return;
    onSaveNote(editingProspect.id, noteDraft.trim());
    setEditingProspect(null);
  };

  // Column header matching the sketch:
  // Name List -> "Info"
  // Info -> "Detail"
  // Detail -> "Plan Line"
  // Plan Line -> "Complete Plan"
  // Complete Plan -> "Signup"
  // Signup -> "Training"
  // Training -> "Training Center"
  const nextTargetStage =
    currentStage === 'ALL' ? null : NEXT_STAGE_MAP[currentStage];
  const nextTargetStageLabel =
    nextTargetStage === 'Plan Line'
      ? 'Plan Lineup'
      : nextTargetStage === 'Signup'
        ? 'Signup / Followup'
        : nextTargetStage;

  const actionColLabel =
    currentStage === 'ALL'
      ? isHi
        ? 'अगला चरण ([N] / [P])'
        : 'Next Stage ([N] / [P])'
      : nextTargetStageLabel || (isHi ? 'Training सेंटर' : 'Training Center');

  return (
    <div className="space-y-6">
      {/* 1. Leader Header + Team Members Selector Board */}
      <div className="space-y-4 rounded-xl border border-sky-500/30 bg-slate-900 p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-wider text-sky-400">
              LEADER PAGE · PARTNER FUNNEL
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-50 md:text-2xl">
              Leader: {activeLeader}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setTeamMemberDraft('');
                setIsAddTeamMemberOpen(true);
              }}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-emerald-500 whitespace-nowrap"
            >
              <UserPlus className="h-4 w-4" />
              <span>+ Add Team Member</span>
            </button>

            <button
              type="button"
              onClick={() => setIsAttendancePopupOpen(true)}
              className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border border-emerald-500/40 bg-slate-950 px-3.5 py-2 text-xs font-bold text-slate-100 shadow-sm transition-colors hover:border-emerald-400 hover:bg-slate-800 whitespace-nowrap"
            >
              <CalendarX2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>{isHi ? 'टीम मेंबर Present:' : 'Team Present:'}</span>
              <span className="font-mono text-emerald-400 tabular-nums">
                {presentCount}/{memberTabs.length}
              </span>
              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[11px] text-emerald-300">
                {memberAttDate}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onOpenGemini()}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-xs font-semibold text-sky-300 transition-colors hover:bg-sky-500/20 whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4" />
              <span>{isHi ? 'Gemini AI' : 'Gemini AI'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenPartnerImport}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-500/20 whitespace-nowrap"
            >
              <UploadCloud className="h-4 w-4" />
              <span>
                {isHi ? 'शीट / CSV से अपलोड' : 'Upload Partner List'}
              </span>
            </button>

            <button
              type="button"
              onClick={onLeaderLogout}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-rose-500/40 hover:text-rose-300 whitespace-nowrap"
            >
              <LogOut className="h-4 w-4" />
              <span>{isHi ? 'लॉगआउट' : 'Logout'}</span>
            </button>
          </div>
        </div>

        {/* Team Members Selector Board */}
        <div className="border-t border-slate-800/80 pt-3.5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <label
                htmlFor="team-member-select"
                className="flex items-center gap-2 text-xs font-semibold text-slate-300"
              >
                <Users className="h-3.5 w-3.5 text-emerald-400" />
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
                className="min-h-[36px] rounded-lg border border-amber-400/50 bg-slate-950 px-3 py-1.5 text-xs font-bold text-amber-300 focus:border-amber-400 focus:outline-none"
              >
                {memberTabs.map((member) => {
                  const memberProspectCount = prospects.filter(
                    (p) =>
                      p.leader === activeLeader &&
                      (p.member || p.leader) === member &&
                      p.name.trim()
                  ).length;
                  return (
                    <option key={member} value={member}>
                      {member} ({memberProspectCount})
                    </option>
                  );
                })}
              </select>
              {selectedMember !== activeLeader && onDeleteTeamMember && (
                <button
                  type="button"
                  onClick={() => onDeleteTeamMember(selectedMember)}
                  title={isHi ? `${selectedMember} को हटाएं` : `Remove ${selectedMember}`}
                  aria-label={`Remove team member ${selectedMember}`}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-slate-400 transition-colors hover:border-rose-500/40 hover:text-rose-300"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <span className="font-mono text-xs font-semibold text-emerald-400 tabular-nums">
              {isHi ? 'चयनित:' : 'Selected:'} {selectedMember}
            </span>
          </div>
        </div>
      </div>

      {/* 2. Partner Name List (100 People: SN | NAME | CONNECTUP | INFO | N | P) */}
      <form
        onSubmit={(e) => e.preventDefault()}
        className="rounded-xl border border-slate-800 bg-slate-900 p-2.5 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-base font-bold text-slate-100">
              {isHi
                ? 'Partner Name Add (100 Name List)'
                : 'Partner Name Add (100 Name List)'}
            </h3>
            <span className="font-mono text-xs font-semibold text-amber-400 tabular-nums">
              · {selectedMember} ({leaderProspects.length} / 100)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">

            <button
              type="button"
              onClick={() => setShowBulkBox((v) => !v)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <span>
                {isHi ? '100 नाम एक साथ पेस्ट करें' : 'Bulk Paste 100 Names'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenPartnerImport}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-500/20 whitespace-nowrap shrink-0"
            >
              <UploadCloud className="h-3.5 w-3.5" />
              <span>
                {isHi
                  ? 'Name List अपलोड (Sheet / CSV)'
                  : 'Upload Name List (Sheet / CSV)'}
              </span>
            </button>

            <button
              type="button"
              disabled={isSyncing}
              onClick={onUploadToGoogleSheet}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isSyncing ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-3.5 w-3.5" />
              )}
              <span>
                {!canSyncSheets
                  ? isHi
                    ? 'Google Sheet पर अपलोड करें'
                    : 'Upload Name List to Sheet'
                  : hasSpreadsheet
                    ? isHi
                      ? 'Name List Sheet में अपलोड करें'
                      : 'Upload Name List to Sheet'
                    : isHi
                      ? 'नई Google Sheet में अपलोड करें'
                      : 'Upload to New Google Sheet'}
              </span>
            </button>
          </div>
        </div>

        {showBulkBox && (
          <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-300">
                {isHi
                  ? `${selectedMember} की Name List में जोड़ने के लिए 100 तक नाम पेस्ट करें (हर लाइन में 1 नाम):`
                  : `Paste up to 100 names for ${selectedMember}'s Name List (1 per line):`}
              </label>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {
                  bulkText
                    .split(/\r?\n/)
                    .map((l) => l.trim())
                    .filter(Boolean).length
                }{' '}
                / 100
              </span>
            </div>
            <textarea
              rows={4}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={
                isHi
                  ? 'उदाहरण:\nRamesh Kumar\nSuresh Sharma'
                  : 'Example:\nRamesh Kumar\nSuresh Sharma'
              }
              className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 p-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
            <div className="mt-2.5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBulkBox(false)}
                className="min-h-[36px] rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                {isHi ? 'बंद करें' : 'Close'}
              </button>
              <button
                type="button"
                onClick={handleBulkPasteSubmit}
                className="min-h-[36px] rounded-md bg-sky-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-sky-500"
              >
                {isHi ? 'Name List में जोड़ें' : 'Add All to Name List'}
              </button>
            </div>
          </div>
        )}

        <div className="mt-3 max-h-[520px] overflow-y-auto overflow-x-hidden rounded-lg border border-slate-800 bg-slate-950 sm:mt-4 sm:overflow-x-auto">
          <table className="w-full table-fixed border-collapse text-[11px] sm:table-auto sm:text-sm">
            <thead className="sticky top-0 z-10 bg-slate-950">
              <tr className="border-b border-slate-800 text-[10px] font-semibold uppercase tracking-wide text-amber-400 sm:text-xs sm:tracking-wider">
                <th className="w-[8%] px-0.5 py-2 text-center sm:w-12 sm:px-3 sm:py-2.5">
                  SN
                </th>
                <th className="w-[27%] px-1 py-2 text-left sm:w-auto sm:px-3 sm:py-2.5">
                  NAME
                </th>
                <th className="w-[23%] px-1 py-2 text-left sm:w-40 sm:px-3 sm:py-2.5">
                  CONNECTUP
                </th>
                <th className="w-[21%] px-1 py-2 text-left sm:w-auto sm:px-3 sm:py-2.5">
                  REMARK
                </th>
                <th className="w-[8%] px-0.5 py-2 text-center sm:w-28 sm:px-2 sm:py-2.5">
                  <div>NORMAL</div>
                  <div className="text-[10px] font-medium normal-case tracking-normal text-amber-300/80">
                    Connect Up
                  </div>
                </th>
                <th className="w-[8%] px-0.5 py-2 text-center sm:w-28 sm:px-2 sm:py-2.5">
                  <div>P. (INFO)</div>
                  <div className="hidden text-[10px] font-medium normal-case tracking-normal text-emerald-400/90 sm:block">
                    Positive Info
                  </div>
                </th>
                <th className="w-[5%] px-0.5 py-2 text-center sm:w-14 sm:px-2 sm:py-2.5">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {listSlots.map(({ sn, prospect: p }) => {
                const hasContent = Boolean(
                  p && (p.name.trim() || p.note.trim())
                );
                const isDone = p?.zone === 'Done';
                return (
                  <tr
                    key={p ? p.id : `slot-${sn}`}
                    className="transition-colors hover:bg-slate-900/60"
                  >
                    <td className="px-0.5 py-1.5 text-center font-mono text-[10px] font-bold text-slate-400 tabular-nums sm:px-3 sm:py-2 sm:text-xs">
                      {sn}
                    </td>
                    <td className="px-1 py-1.5 sm:px-3 sm:py-2">
                      <input
                        type="text"
                        value={p?.name || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (p) {
                            onUpdateProspectDetails(p.id, { name: val });
                          } else {
                            onUpsertSlotProspect(sn, { name: val });
                          }
                        }}
                        placeholder={isHi ? `नाम ${sn}` : `Name ${sn}`}
                        aria-label={`Partner Name ${sn}`}
                        className="min-h-[32px] w-full rounded border border-slate-800 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-100 placeholder:text-slate-600 focus:border-sky-400 focus:outline-none sm:min-h-[36px] sm:rounded-md sm:px-2.5 sm:text-sm"
                      />
                    </td>
                    <td className="px-1 py-1.5 sm:px-3 sm:py-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (p) {
                            onUpdateConnectup(p.id, 'Done');
                          } else {
                            onUpsertSlotProspect(sn, {
                              zone: 'Done',
                              connectupAt: formatLocalDateTime(),
                            });
                          }
                        }}
                        aria-label={`Mark Complete Plan Done ${sn}`}
                        className={`inline-flex min-h-[28px] w-full items-center justify-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold transition-colors sm:min-h-[32px] sm:rounded-md sm:px-2.5 sm:text-xs ${
                          isDone
                            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                            : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-emerald-500/40 hover:text-emerald-300'
                        }`}
                      >
                        <Check className="h-3 w-3 shrink-0" />
                        <span>Done</span>
                      </button>
                      {isDone && (
                        <div className="mt-0.5 font-mono text-[9px] leading-tight text-slate-400 tabular-nums sm:text-[11px] sm:whitespace-nowrap">
                          {p?.connectupAt || p?.updatedAt}
                        </div>
                      )}
                    </td>
                    <td className="px-1 py-1.5 sm:px-3 sm:py-2">
                      <input
                        type="text"
                        value={p?.note || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (p) {
                            onUpdateProspectDetails(p.id, { note: val });
                          } else {
                            onUpsertSlotProspect(sn, { note: val });
                          }
                        }}
                        placeholder={isHi ? 'रिमार्क...' : 'Remark...'}
                        aria-label={`Remark ${sn}`}
                        className="min-h-[32px] w-full rounded border border-slate-800 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-100 placeholder:text-slate-600 focus:border-sky-400 focus:outline-none sm:min-h-[36px] sm:rounded-md sm:px-2.5 sm:text-sm"
                      />
                    </td>
                    <td className="px-0.5 py-1.5 text-center sm:px-2 sm:py-2">
                      <label
                        title="(NC) Plan Complete"
                        className="inline-flex cursor-pointer items-center justify-center gap-0.5 text-[10px] font-bold text-amber-300 sm:gap-1 sm:text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(p?.note)}
                          onChange={() => {
                            if (p) {
                              openNoteDialog(p);
                            } else {
                              onUpsertSlotProspect(sn, { note: 'Normal Info' });
                            }
                          }}
                          aria-label={`(NC) Plan Complete ${sn}`}
                          className="h-3.5 w-3.5 cursor-pointer accent-amber-400 sm:h-4 sm:w-4"
                        />
                        <span className="hidden sm:inline">NC</span>
                      </label>
                    </td>
                    <td className="px-0.5 py-1.5 text-center sm:px-2 sm:py-2">
                      <label
                        title={`(PC) Positive Info -> ${NEXT_STAGE_MAP['Name List'] || 'Info'}`}
                        className="inline-flex cursor-pointer items-center justify-center gap-0.5 text-[10px] font-bold text-emerald-400 sm:gap-1 sm:text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={false}
                          disabled={!hasContent}
                          onChange={(e) => {
                            if (e.target.checked && p) {
                              onPromotePositive(p.id);
                            }
                          }}
                          aria-label={`(PC) Plan Complete ${sn}`}
                          className="h-3.5 w-3.5 cursor-pointer accent-emerald-500 disabled:cursor-not-allowed disabled:opacity-40 sm:h-4 sm:w-4"
                        />
                        <span className="hidden sm:inline">PC</span>
                      </label>
                    </td>
                    <td className="px-0.5 py-1.5 text-center sm:px-2 sm:py-2">
                      {p ? (
                        <button
                          type="button"
                          onClick={() => onDeleteProspect(p.id)}
                          aria-label={`Clear row ${sn}`}
                          className="inline-flex h-6 w-5 items-center justify-center rounded text-slate-500 transition-colors hover:text-rose-400 sm:h-8 sm:w-8 sm:border sm:border-slate-800 sm:bg-slate-900 sm:text-slate-400 sm:hover:border-rose-500/40"
                        >
                          <Trash2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                        </button>
                      ) : (
                        <span className="font-mono text-[10px] text-slate-700 sm:text-xs">
                          —
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </form>



      {/* 3. 6-Stage Boxes (2 rows of 3 boxes) + Name List Selector */}
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSetStageFilter('ALL')}
              className={`min-h-[40px] rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                currentStage === 'ALL'
                  ? 'border-sky-400 bg-sky-600 text-white'
                  : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
              }`}
            >
              {isHi ? 'सभी देखें' : 'All'} ({leaderProspects.length})
            </button>
          </div>
        </div>

        {/* 2x3 Grid of the 6 Stage Boxes matching the sketch */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {SIX_STAGE_BOXES.map((boxStage, idx) => {
            const isSelected = currentStage === boxStage;
            const cnt = countForStage(boxStage);
            return (
              <button
                key={boxStage}
                type="button"
                onClick={() => {
                  if (boxStage === 'Training') {
                    if (onOpenTraining) {
                      onOpenTraining();
                    } else {
                      onSetStageFilter('Training');
                    }
                  } else {
                    onSetStageFilter(boxStage);
                  }
                }}
                className={`flex items-center justify-between rounded-lg border px-4 py-3 text-left transition-colors ${
                  isSelected
                    ? 'border-amber-400 bg-amber-500/15 text-amber-300'
                    : 'border-slate-800 bg-slate-950 text-slate-200 hover:border-slate-700 hover:bg-slate-800/70'
                }`}
              >
                <span className="text-sm font-bold whitespace-nowrap flex items-center gap-1.5">
                  <span>
                    {idx + 1}. {boxStage === 'Plan Line' ? 'Plan Lineup' : boxStage === 'Signup' ? 'Signup / Followup' : boxStage}
                  </span>
                  {boxStage === 'Training' && (
                    <ExternalLink className="h-3.5 w-3.5 text-rose-400 inline shrink-0" />
                  )}
                </span>
                <span
                  className={`font-mono text-base font-extrabold tabular-nums ${
                    isSelected ? 'text-amber-400' : 'text-slate-400'
                  }`}
                >
                  {cnt}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Stage Table: Name | Connection | Next Stage ([N] / [P]) */}
      <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-800 bg-slate-950/70 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              {currentStage === 'Training'
                ? isHi
                  ? 'ट्रेनिंग सेंटर (Training Center)'
                  : 'Training Center'
                : currentStage === 'ALL'
                  ? isHi
                    ? 'सभी पार्टनर नाम सूची (All Stages)'
                    : 'All Partner Names'
                  : currentStage === 'Plan Line'
                    ? 'Plan Lineup'
                    : currentStage === 'Signup'
                      ? 'Signup / Followup'
                      : currentStage}{' '}
              <span className="font-mono text-xs font-normal text-slate-400 tabular-nums">
                ({visibleProspects.length})
              </span>
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              {currentStage === 'Training'
                ? isHi
                  ? 'ट्रेनिंग में पहुंचे पार्टनर्स का पूरा डेटा ट्रेनिंग पेज पर प्रबंधित होता है।'
                  : 'Partners who reached Training are managed on the Training Page.'
                : currentStage !== 'ALL'
                  ? isHi
                    ? `[N] Normal Info यहीं रहेगा · [P] Positive Info दबाने पर नाम ${NEXT_STAGE_MAP[currentStage] === 'Plan Line' ? 'Plan Lineup' : NEXT_STAGE_MAP[currentStage] === 'Signup' ? 'Signup / Followup' : NEXT_STAGE_MAP[currentStage]} में चला जाएगा`
                    : `[N] Normal Info stays here · [P] Positive Info moves the name to ${NEXT_STAGE_MAP[currentStage] === 'Plan Line' ? 'Plan Lineup' : NEXT_STAGE_MAP[currentStage] === 'Signup' ? 'Signup / Followup' : NEXT_STAGE_MAP[currentStage]}`
                  : isHi
                    ? '[N] Normal Info नोट सेव करता है · [P] Positive Info अगले चरण में भेजता है'
                    : '[N] Normal Info saves note · [P] Positive Info advances stage'}
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label={
                isHi ? 'नाम से फ़िल्टर करें' : 'Filter prospects by name'
              }
              placeholder={
                isHi ? 'नाम से खोजें...' : 'Filter by name...'
              }
              className="min-h-[40px] w-full rounded-lg border border-slate-700 bg-slate-950 pl-9 pr-8 py-1.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear filter"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {currentStage === 'Training' ? (
          <div className="p-8 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-400 ring-1 ring-rose-500/20">
              <GraduationCap className="h-7 w-7" />
            </div>
            <div className="max-w-md mx-auto space-y-1.5">
              <h4 className="text-base font-bold text-slate-100">
                {isHi ? 'ट्रेनिंग सेंटर पेज' : 'Training Center Portal'}
              </h4>
              <p className="text-xs text-slate-400 leading-relaxed">
                {isHi
                  ? 'ट्रेनिंग पर पहुंचने वाले सभी पार्टनर्स सीधे ट्रेनिंग पेज में जुड़ चुके हैं। यहां अलग से डाटा टेबल दिखाने की आवश्यकता नहीं है, नीचे क्लिक करके सीधे ट्रेनिंग पेज पर जाएं।'
                  : 'All partners reaching the Training stage are automatically enrolled in the Training Center. Click below to open their training page directly.'}
              </p>
            </div>
            <div>
              <button
                type="button"
                onClick={() => onOpenTraining?.()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-600 px-6 py-2.5 text-sm font-bold text-white shadow-lg transition-all hover:bg-rose-500 active:scale-95 cursor-pointer"
              >
                <BookOpen className="h-4 w-4" />
                <span>{isHi ? 'ट्रेनिंग पेज खोलें (Open Training)' : 'Open Training Center'}</span>
                <ExternalLink className="h-4 w-4 ml-1" />
              </button>
            </div>
            {visibleProspects.length > 0 && (
              <div className="mt-6 border-t border-slate-800/80 pt-6 max-w-xl mx-auto">
                <p className="text-xs font-semibold text-slate-300 mb-3 text-left">
                  {isHi ? `ट्रेनिंग में पंजीकृत पार्टनर्स (${visibleProspects.length}):` : `Partners in Training (${visibleProspects.length}):`}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
                  {visibleProspects.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2.5"
                    >
                      <div>
                        <p className="text-xs font-bold text-slate-100">{p.name}</p>
                        <p className="text-[10px] text-slate-400 font-mono">{p.phone || p.updatedAt}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenTraining?.(p.name)}
                          className="inline-flex items-center gap-1 rounded bg-rose-500/15 border border-rose-500/30 px-2 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/25 transition-colors cursor-pointer"
                        >
                          <span>{isHi ? 'ट्रेनिंग देखें' : 'View'}</span>
                          <ExternalLink className="h-3 w-3" />
                        </button>
                        {onDeleteTrainee && (
                          <button
                            type="button"
                            onClick={() => onDeleteTrainee(p.name)}
                            title={isHi ? 'ट्रेनिंग पूरी - नाम हटाएं' : 'Remove from training'}
                            aria-label={`Remove ${p.name} from training`}
                            className="p-1 rounded text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : visibleProspects.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            {isHi
              ? `इस "${currentStage === 'ALL' ? 'सूची' : currentStage}" में अभी कोई नाम नहीं है।`
              : `No names currently in ${currentStage}.`}
          </div>
        ) : (
          <div className="overflow-x-hidden sm:overflow-x-auto">
            <table className="w-full table-fixed border-collapse text-[11px] sm:table-auto sm:text-sm">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950 text-[10px] font-semibold uppercase tracking-wide text-amber-400 sm:text-xs sm:tracking-wider">
                  <th className="w-[8%] px-0.5 py-2 text-center sm:w-12 sm:px-4 sm:py-3">
                    SN
                  </th>
                  <th className="w-[26%] px-1 py-2 text-left sm:w-auto sm:px-4 sm:py-3">
                    NAME
                  </th>
                  <th className="w-[22%] px-1 py-2 text-left sm:w-40 sm:px-4 sm:py-3">
                    {currentStage === 'ALL'
                      ? 'STAGE'
                      : (currentStage === 'Plan Line'
                          ? 'Plan Lineup'
                          : currentStage === 'Signup'
                            ? 'Signup / Followup'
                            : currentStage
                        ).toUpperCase()}
                  </th>
                  <th className="w-[20%] px-1 py-2 text-left sm:w-auto sm:px-4 sm:py-3">
                    {currentStage === 'ALL'
                      ? 'REMARK / STAGE'
                      : `REMARK (${actionColLabel})`}
                  </th>
                  {currentStage === 'Complete Plan' ? (
                    <>
                      <th className="w-[8%] px-0.5 py-2 text-center sm:w-28 sm:px-2 sm:py-3">
                        <div className="font-bold text-emerald-400">Sign Up</div>
                        <div className="hidden text-[10px] font-medium normal-case tracking-normal text-emerald-400/80 sm:block">
                          Move to Training
                        </div>
                      </th>
                      <th className="w-[8%] px-0.5 py-2 text-center sm:w-28 sm:px-2 sm:py-3">
                        <div className="font-bold text-sky-400">Follow Up</div>
                        <div className="hidden text-[10px] font-medium normal-case tracking-normal text-sky-400/80 sm:block">
                          Move to Follow Up
                        </div>
                      </th>
                    </>
                  ) : (
                    <>
                      <th className="w-[8%] px-0.5 py-2 text-center sm:w-28 sm:px-2 sm:py-3">
                        <div>NP</div>
                        <div className="hidden text-[10px] font-medium normal-case tracking-normal text-amber-300/80 sm:block">
                          NORMAL DETAIL
                        </div>
                      </th>
                      <th className="w-[8%] px-0.5 py-2 text-center sm:w-28 sm:px-2 sm:py-3">
                        <div>PL</div>
                        <div className="hidden text-[10px] font-medium normal-case tracking-normal text-emerald-400/90 sm:block">
                          POSITIVE LINEUP
                        </div>
                      </th>
                    </>
                  )}
                  <th className="w-[8%] px-0.5 py-2 text-center sm:w-20 sm:px-3 sm:py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {visibleProspects.map((p, index) => {
                  const stageIdx = FUNNEL_STAGES.indexOf(p.stage);
                  const nextStage =
                    stageIdx < FUNNEL_STAGES.length - 1
                      ? FUNNEL_STAGES[stageIdx + 1]
                      : null;
                  const isDone = p.zone === 'Done';

                  return (
                    <tr
                      key={p.id}
                      className="transition-colors hover:bg-slate-800/40"
                    >
                      <td className="px-0.5 py-2 text-center font-mono text-[10px] font-bold text-slate-400 tabular-nums sm:px-4 sm:py-3 sm:text-xs">
                        {index + 1}
                      </td>
                      <td className="px-1 py-2 sm:px-4 sm:py-3">
                        <input
                          type="text"
                          value={p.name}
                          onChange={(e) =>
                            onUpdateProspectDetails(p.id, {
                              name: e.target.value,
                            })
                          }
                          aria-label={`Name for row ${index + 1}`}
                          className="w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-[11px] font-bold text-slate-100 hover:border-slate-700 focus:border-sky-400 focus:bg-slate-950 focus:outline-none sm:px-1.5 sm:text-sm"
                        />
                      </td>
                      <td className="px-1 py-2 sm:px-4 sm:py-3">
                        <button
                          type="button"
                          onClick={() => onUpdateConnectup(p.id, 'Done')}
                          aria-label={`Mark ${currentStage === 'ALL' ? p.stage : currentStage === 'Plan Line' ? 'Plan Lineup' : currentStage === 'Signup' ? 'Signup / Followup' : currentStage} Done for ${p.name}`}
                          className={`inline-flex min-h-[26px] w-full items-center justify-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold transition-colors sm:min-h-[30px] sm:w-auto sm:rounded-md sm:px-2.5 sm:text-xs ${
                            isDone
                              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                              : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-emerald-500/40 hover:text-emerald-300'
                          }`}
                        >
                          <Check className="h-3 w-3 shrink-0" />
                          <span>Done</span>
                        </button>
                        {isDone && (
                          <div className="mt-0.5 font-mono text-[9px] leading-tight text-slate-400 tabular-nums sm:mt-1 sm:text-[11px] sm:whitespace-nowrap">
                            {p.connectupAt || p.updatedAt}
                          </div>
                        )}
                      </td>
                      <td className="px-1 py-2 sm:px-4 sm:py-3">
                        <button
                          type="button"
                          onClick={() => openNoteDialog(p)}
                          className="w-full break-words text-left text-[10px] leading-tight text-slate-300 hover:text-amber-300 sm:text-xs"
                        >
                          {currentStage === 'ALL' && (
                            <span className="mr-1 font-semibold text-amber-400 sm:mr-2">
                              {p.stage}
                            </span>
                          )}
                          <span>
                            {p.note ||
                              (isHi ? 'रिमार्क...' : 'Add remark...')}
                          </span>
                        </button>
                      </td>
                      {currentStage === 'Complete Plan' ? (
                        <>
                          <td className="px-0.5 py-2 text-center sm:px-2 sm:py-3">
                            <button
                              type="button"
                              onClick={() => onMoveProspectStage(p.id, 'Training')}
                              className="inline-flex min-h-[30px] items-center justify-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:bg-emerald-500 whitespace-nowrap cursor-pointer shadow"
                            >
                              <Check className="h-3.5 w-3.5" />
                              <span>Sign Up</span>
                            </button>
                          </td>
                          <td className="px-0.5 py-2 text-center sm:px-2 sm:py-3">
                            <button
                              type="button"
                              onClick={() => onMoveProspectStage(p.id, 'Follow Up')}
                              className="inline-flex min-h-[30px] items-center justify-center gap-1 rounded bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:bg-sky-500 whitespace-nowrap cursor-pointer shadow"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              <span>Follow Up</span>
                            </button>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-0.5 py-2 text-center sm:px-2 sm:py-3">
                            <label
                              title="Normal Detail"
                              className="inline-flex cursor-pointer items-center justify-center gap-0.5 text-[10px] font-bold text-amber-300 sm:gap-1 sm:text-xs"
                            >
                              <input
                                type="checkbox"
                                checked={Boolean(p.note)}
                                onChange={() => openNoteDialog(p)}
                                aria-label={`Normal Detail for ${p.name}`}
                                className="h-3.5 w-3.5 cursor-pointer accent-amber-400 sm:h-4 sm:w-4"
                              />
                              <span className="hidden sm:inline">NP</span>
                            </label>
                          </td>
                          <td className="px-0.5 py-2 text-center sm:px-2 sm:py-3">
                            {nextStage ? (
                              <label
                                title={`Positive Detail -> ${nextStage === 'Plan Line' ? 'Plan Lineup' : nextStage === 'Signup' ? 'Signup / Followup' : nextStage}`}
                                className="inline-flex cursor-pointer items-center justify-center gap-0.5 text-[10px] font-bold text-emerald-400 sm:gap-1 sm:text-xs"
                              >
                                <input
                                  type="checkbox"
                                  checked={false}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      onPromotePositive(p.id);
                                    }
                                  }}
                                  aria-label={`Positive Detail for ${p.name}`}
                                  className="h-3.5 w-3.5 cursor-pointer accent-emerald-500 sm:h-4 sm:w-4"
                                />
                                <span className="hidden sm:inline">PL</span>
                              </label>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onPromotePositive(p.id)}
                                aria-label={`Training for ${p.name}`}
                                className="inline-flex min-h-[24px] items-center justify-center gap-1 rounded bg-rose-600 p-1 text-[10px] font-bold text-white transition-colors hover:bg-rose-500 sm:min-h-[32px] sm:rounded-md sm:px-2.5 sm:py-1 sm:text-xs whitespace-nowrap"
                              >
                                <GraduationCap className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                                <span className="hidden sm:inline">Training</span>
                              </button>
                            )}
                          </td>
                        </>
                      )}
                      <td className="px-0.5 py-2 text-center sm:px-3 sm:py-3">
                        <div className="flex flex-col items-center justify-center gap-1 sm:inline-flex sm:flex-row sm:gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenGemini(p)}
                            title={
                              isHi
                                ? 'Gemini AI से फॉलो-अप स्क्रिप्ट लें'
                                : 'Get Gemini AI follow-up script'
                            }
                            aria-label={`Gemini AI script for ${p.name}`}
                            className="inline-flex h-5 w-5 items-center justify-center rounded border border-slate-800 bg-slate-950 text-sky-400 transition-colors hover:border-sky-500/40 hover:bg-sky-500/10 shrink-0 sm:h-8 sm:w-8 sm:rounded-md"
                          >
                            <Sparkles className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteProspect(p.id)}
                            aria-label={`Remove ${p.name}`}
                            className="inline-flex h-5 w-5 items-center justify-center rounded border border-slate-800 bg-slate-950 text-slate-400 transition-colors hover:border-rose-500/40 hover:text-rose-400 shrink-0 sm:h-8 sm:w-8 sm:rounded-md"
                          >
                            <Trash2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Date-Wise Daily Activity & Progress Log Section */}
      <div className="rounded-xl border border-emerald-500/30 bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-bold text-emerald-400">
              {isHi
                ? '📅 दिनांक-वार दैनिक गतिविधि और प्रगति रिपोर्ट (Date-Wise Daily Log)'
                : '📅 Date-Wise Daily Activity & Progress Log'}
            </h3>
            <p className="text-xs text-slate-400">
              {isHi
                ? 'हर दिन की तारीख चुनकर अपनी टीम की कॉल, इन्फो, प्लान और साइनअप की प्रगति दर्ज करें।'
                : 'Select any date to log or update daily team calls, info given, plans, and signups.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleDailyLogSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6 bg-slate-950 p-4 rounded-lg border border-slate-800">
          <div>
            <label className="block text-[11px] font-semibold text-slate-300 mb-1">
              {isHi ? 'तारीख (Date)' : 'Date'}
            </label>
            <input
              type="date"
              value={logDate}
              onChange={(e) => setLogDate(e.target.value)}
              required
              className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-300 mb-1">
              {isHi ? 'कॉल (Calls)' : 'Calls'}
            </label>
            <input
              type="number"
              min="0"
              value={logCalls}
              onChange={(e) => setLogCalls(e.target.value === '' ? '' : Number(e.target.value))}
              placeholder="0"
              className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-300 mb-1">
              {isHi ? 'इन्फो (Info)' : 'Info Given'}
            </label>
            <input
              type="number"
              min="0"
              value={logInfo}
              onChange={(e) => setLogInfo(e.target.value === '' ? '' : Number(e.target.value))}
              placeholder="0"
              className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-300 mb-1">
              {isHi ? 'डिटेल (Detail)' : 'Detail'}
            </label>
            <input
              type="number"
              min="0"
              value={logDetail}
              onChange={(e) => setLogDetail(e.target.value === '' ? '' : Number(e.target.value))}
              placeholder="0"
              className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-300 mb-1">
              {isHi ? 'प्लान / लाइनअप (Plans)' : 'Plans Shown'}
            </label>
            <input
              type="number"
              min="0"
              value={logPlans}
              onChange={(e) => setLogPlans(e.target.value === '' ? '' : Number(e.target.value))}
              placeholder="0"
              className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-300 mb-1">
              {isHi ? 'साइनअप / क्लोज़ (Signups)' : 'Signups'}
            </label>
            <input
              type="number"
              min="0"
              value={logSignups}
              onChange={(e) => setLogSignups(e.target.value === '' ? '' : Number(e.target.value))}
              placeholder="0"
              className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-6 flex flex-col sm:flex-row gap-2 items-center">
            <input
              type="text"
              value={logNote}
              onChange={(e) => setLogNote(e.target.value)}
              placeholder={isHi ? 'आज का विशेष विवरण / रिमार्क...' : 'Today specific remarks / notes...'}
              className="flex-1 rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-[36px] w-full sm:w-auto rounded bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white transition-colors hover:bg-emerald-500 whitespace-nowrap"
            >
              {isHi ? 'दैनिक डेटा सेव करें' : 'Save Daily Log'}
            </button>
          </div>
        </form>

        {leaderDailyLogs.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-300">
                {isHi ? 'पुराना दिनांक-वार रिकॉर्ड (Date-Wise History):' : 'Date-Wise History:'}
              </span>
              <div className="relative w-48">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={dailySearchDate}
                  onChange={(e) => setDailySearchDate(e.target.value)}
                  placeholder={isHi ? 'तारीख से खोजें (उदा. 2026)...' : 'Search by date...'}
                  className="w-full rounded border border-slate-700 bg-slate-950 pl-8 pr-3 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950">
              <table className="w-full border-collapse text-left text-xs text-slate-200">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-900 text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                    <th className="px-3 py-2">{isHi ? 'तारीख' : 'Date'}</th>
                    <th className="px-3 py-2 text-center">{isHi ? 'कॉल' : 'Calls'}</th>
                    <th className="px-3 py-2 text-center">{isHi ? 'इन्फो' : 'Info'}</th>
                    <th className="px-3 py-2 text-center font-bold text-amber-300">{isHi ? 'डिटेल' : 'Detail'}</th>
                    <th className="px-3 py-2 text-center">{isHi ? 'प्लान' : 'Plans'}</th>
                    <th className="px-3 py-2 text-center">{isHi ? 'साइनअप' : 'Signups'}</th>
                    <th className="px-3 py-2">{isHi ? 'रिमार्क / विवरण' : 'Remarks'}</th>
                    <th className="px-3 py-2 text-center">{isHi ? 'हटाएं' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {filteredDailyLogs
                    .sort((a, b) => b.date.localeCompare(a.date))
                    .map((log) => (
                      <tr key={log.id} className="hover:bg-slate-900/50">
                        <td className="px-3 py-2 font-mono font-semibold text-emerald-300 whitespace-nowrap">{log.date}</td>
                        <td className="px-3 py-2 text-center font-mono tabular-nums">{log.callsDone}</td>
                        <td className="px-3 py-2 text-center font-mono tabular-nums">{log.infoGiven}</td>
                        <td className="px-3 py-2 text-center font-mono tabular-nums text-amber-300 font-semibold">{log.detailGiven || 0}</td>
                        <td className="px-3 py-2 text-center font-mono tabular-nums">{log.plansShown}</td>
                        <td className="px-3 py-2 text-center font-mono tabular-nums font-bold text-amber-400">{log.signups}</td>
                        <td className="px-3 py-2 text-slate-300 max-w-xs truncate">{log.note || '—'}</td>
                        <td className="px-3 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => onDeleteDailyLog(log.id)}
                            aria-label={`Delete log for ${log.date}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-500 hover:text-rose-400"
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

      {/* Team Member Attendance Popup Modal */}
      {isAttendancePopupOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Team Present Attendance"
          onClick={() => setIsAttendancePopupOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-[300px] max-w-full overflow-hidden rounded-xl border border-emerald-500/40 bg-slate-950 shadow-2xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/90 px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <CalendarX2 className="h-4 w-4 text-emerald-400 shrink-0" />
                <span className="text-xs font-bold text-slate-100">
                  {isHi ? 'टीम मेंबर Present:' : 'Team Present:'}{' '}
                  <span className="font-mono text-emerald-400 tabular-nums">
                    {presentCount}/{memberTabs.length}
                  </span>
                  {absentCount > 0 && (
                    <span className="ml-1.5 font-mono text-[11px] text-rose-400 tabular-nums">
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
                  onChange={(e) => setMemberAttDate(e.target.value)}
                  aria-label="Attendance Date"
                  className="min-h-[30px] rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-xs font-bold text-slate-100 focus:border-sky-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleMarkAllAttPresent}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-300 transition-colors hover:bg-emerald-500/25 whitespace-nowrap"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  <span>Mark All Present</span>
                </button>
                <button
                  type="button"
                  disabled={attIsSaving}
                  onClick={() => void handleSaveLeaderAttendance()}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-md bg-sky-600 px-2.5 py-0.5 text-xs font-bold text-white transition-colors hover:bg-sky-500 disabled:opacity-50 whitespace-nowrap"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{attIsSaving ? 'Saving...' : 'Save Attendance'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsAttendancePopupOpen(false)}
                  aria-label="Close Team Present popup"
                  className="ml-1 inline-flex h-[30px] w-[30px] items-center justify-center rounded-md border border-slate-700 bg-slate-900 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="max-h-[60vh] overflow-auto">
              <table className="w-full border-collapse text-left text-xs text-slate-200">
                <thead className="sticky top-0 z-10 border-b border-slate-800 bg-slate-950">
                  <tr className="text-[11px] font-semibold text-slate-300">
                    <th className="w-8 px-1.5 py-1.5 text-center">#</th>
                    <th className="px-2 py-1.5">Member Name</th>
                    <th className="w-14 px-1.5 py-1.5 text-center text-rose-400">
                      Absent
                    </th>
                    <th className="w-14 px-1.5 py-1.5 text-center text-emerald-400">
                      Present
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {memberTabs.map((member, idx) => {
                    const status = attStatusMap[member];
                    const isPresent = status === 'Present';
                    const isAbsent = status === 'Absent';
                    return (
                      <tr
                        key={member}
                        className={`h-8 transition-colors hover:bg-slate-900/70 ${
                          isPresent
                            ? 'bg-emerald-950/15'
                            : isAbsent
                              ? 'bg-rose-950/15'
                              : ''
                        }`}
                      >
                        <td className="px-1.5 py-1 text-center font-mono text-[11px] text-slate-400 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-2 py-1 font-medium text-slate-100">
                          {member}
                        </td>
                        <td className="px-1.5 py-1 text-center">
                          <input
                            type="checkbox"
                            checked={isAbsent}
                            onChange={() => handleSetAttStatus(member, 'Absent')}
                            aria-label={`Mark ${member} Absent`}
                            className="h-4 w-4 cursor-pointer accent-rose-500 align-middle"
                          />
                        </td>
                        <td className="px-1.5 py-1 text-center">
                          <input
                            type="checkbox"
                            checked={isPresent}
                            onChange={() => handleSetAttStatus(member, 'Present')}
                            aria-label={`Mark ${member} Present`}
                            className="h-4 w-4 cursor-pointer accent-emerald-500 align-middle"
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
      )}

      {/* Follow-up Note Modal for [N] Normal */}
      {editingProspect && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleNoteSubmit}
            className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-6 text-slate-100 shadow-2xl"
          >
            <h3 className="text-lg font-bold text-slate-50">
              [N] Normal Info — {editingProspect.name} ({editingProspect.stage})
            </h3>
            <input
              type="text"
              autoFocus
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder={
                isHi
                  ? 'फॉलो-अप नोट लिखें (उदा. कल शाम कॉल करना है)...'
                  : 'Enter follow-up note...'
              }
              className="mt-4 min-h-[44px] w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
            />
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingProspect(null)}
                className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-700"
              >
                {isHi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="min-h-[40px] rounded-lg bg-amber-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-amber-400"
              >
                {isHi ? 'नोट सेव करें' : 'Save Note'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Team Member Modal (for Team Members Selector Board) */}
      {isAddTeamMemberOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-team-member-modal-title"
        >
          <form
            onSubmit={handleAddTeamMemberSubmit}
            className="w-full max-w-md rounded-xl border border-emerald-500/40 bg-slate-900 p-6 text-slate-100 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                  Leader: {activeLeader}
                </p>
                <h3
                  id="add-team-member-modal-title"
                  className="mt-1 text-lg font-bold text-slate-50"
                >
                  {isHi ? 'नया टीम सदस्य जोड़ें' : 'Add Team Member'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAddTeamMemberOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4">
              <label
                htmlFor="team-member-name"
                className="block text-xs font-semibold text-slate-300"
              >
                {isHi ? 'टीम सदस्य का नाम (Member Name) *' : 'Team Member Name *'}
              </label>
              <input
                id="team-member-name"
                type="text"
                required
                autoFocus
                value={teamMemberDraft}
                onChange={(e) => setTeamMemberDraft(e.target.value)}
                placeholder={isHi ? 'उदा. अमित शर्मा' : 'Enter member name...'}
                className="mt-1.5 min-h-[42px] w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsAddTeamMemberOpen(false)}
                className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-700"
              >
                {isHi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={!teamMemberDraft.trim()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
              >
                <UserPlus className="h-4 w-4" />
                <span>{isHi ? 'टीम में जोड़ें' : 'Add Team Member'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Partner Modal (for selected member's Name List) */}
      {isAddPartnerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-partner-modal-title"
        >
          <form
            onSubmit={handleAddPartnerSubmit}
            className="w-full max-w-md rounded-xl border border-emerald-500/40 bg-slate-900 p-6 text-slate-100 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                  {selectedMember} · Name List
                </p>
                <h3
                  id="add-partner-modal-title"
                  className="mt-1 text-lg font-bold text-slate-50"
                >
                  {isHi ? 'नया पार्टनर जोड़ें' : 'Add Partner to Name List'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAddPartnerOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="new-partner-name"
                  className="block text-xs font-semibold text-slate-300"
                >
                  {isHi ? 'पार्टनर का नाम (Name) *' : 'Partner Name *'}
                </label>
                <input
                  id="new-partner-name"
                  type="text"
                  required
                  autoFocus
                  value={newPartnerName}
                  onChange={(e) => setNewPartnerName(e.target.value)}
                  placeholder={isHi ? 'उदा. रमेश कुमार' : 'Enter full name...'}
                  className="mt-1.5 min-h-[42px] w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="new-partner-phone"
                  className="block text-xs font-semibold text-slate-300"
                >
                  {isHi ? 'फ़ोन नंबर (वैकल्पिक)' : 'Phone Number (Optional)'}
                </label>
                <input
                  id="new-partner-phone"
                  type="tel"
                  value={newPartnerPhone}
                  onChange={(e) => setNewPartnerPhone(e.target.value)}
                  placeholder={isHi ? 'उदा. 9876543210' : 'e.g. 9876543210'}
                  className="mt-1.5 min-h-[42px] w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="new-partner-stage"
                  className="block text-xs font-semibold text-slate-300"
                >
                  {isHi ? 'प्रारंभिक चरण (Initial Stage)' : 'Initial Stage'}
                </label>
                <select
                  id="new-partner-stage"
                  value={newPartnerStage}
                  onChange={(e) =>
                    setNewPartnerStage(e.target.value as FunnelStage)
                  }
                  className="mt-1.5 min-h-[42px] w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100 focus:border-emerald-400 focus:outline-none"
                >
                  {FUNNEL_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {formatStageDisplay(st)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsAddPartnerOpen(false)}
                className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-700"
              >
                {isHi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={!newPartnerName.trim()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
              >
                <UserPlus className="h-4 w-4" />
                <span>{isHi ? 'जोड़ें' : 'Add Partner'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
