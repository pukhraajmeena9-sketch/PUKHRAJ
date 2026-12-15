import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AttendanceBatchItem,
  DailyActivityLog,
  FunnelStage,
  Lang,
  MemberAttendanceRecord,
  Prospect,
  Zone,
} from '../types/app';
import { FUNNEL_STAGES, formatLocalDateTime, getLocalDateKey } from '../data/constants';
import { LeaderHeaderCard } from './leader/LeaderHeaderCard';
import { NameList100Table } from './leader/NameList100Table';
import { FunnelStagesGrid } from './leader/FunnelStagesGrid';
import { StageProspectsTable } from './leader/StageProspectsTable';
import { DailyActivityLogSection } from './leader/DailyActivityLogSection';
import { TeamAttendancePopup } from './leader/TeamAttendancePopup';
import {
  AddPartnerModal,
  AddTeamMemberModal,
  FollowUpNoteModal,
} from './leader/LeaderActionModals';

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
  onOpenDrive: () => void;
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

export const LeaderPage: React.FC<LeaderPageProps> = React.memo(
  ({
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
    onOpenDrive,
    dailyLogs,
    memberAttendance,
    onSaveAttendanceBatch,
    onUpsertDailyLog,
    onDeleteDailyLog,
    onOpenTraining,
    onDeleteTrainee,
    onMoveProspectStage,
  }) => {
    const selectedMember = activeMember || activeLeader;
    const memberTabs = useMemo(
      () =>
        teamMembers && teamMembers.length > 0 ? teamMembers : [activeLeader],
      [teamMembers, activeLeader]
    );

    const [isAddTeamMemberOpen, setIsAddTeamMemberOpen] = useState(false);
    const [teamMemberDraft, setTeamMemberDraft] = useState('');

    const [isAddPartnerOpen, setIsAddPartnerOpen] = useState(false);
    const [newPartnerName, setNewPartnerName] = useState('');
    const [newPartnerPhone, setNewPartnerPhone] = useState('');
    const [newPartnerStage, setNewPartnerStage] = useState<FunnelStage>(
      FUNNEL_STAGES[0]
    );

    // Team Member Attendance Present/Absent state
    const [isAttendancePopupOpen, setIsAttendancePopupOpen] = useState(false);
    const [memberAttDate, setMemberAttDate] = useState(getLocalDateKey());
    const [attStatusMap, setAttStatusMap] = useState<
      Record<string, 'Present' | 'Absent'>
    >({});
    const [attIsDirty, setAttIsDirty] = useState(false);
    const [attIsSaving, setAttIsSaving] = useState(false);

    const buildAttStatusMap = useCallback(() => {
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
    }, [memberTabs, memberAttendance, memberAttDate, activeLeader]);

    useEffect(() => {
      setAttStatusMap(buildAttStatusMap());
      setAttIsDirty(false);
    }, [activeLeader, memberAttDate]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
      if (!attIsDirty) {
        setAttStatusMap(buildAttStatusMap());
      }
    }, [buildAttStatusMap, attIsDirty]);

    const presentCount = useMemo(
      () => memberTabs.filter((m) => attStatusMap[m] === 'Present').length,
      [memberTabs, attStatusMap]
    );
    const absentCount = useMemo(
      () => memberTabs.filter((m) => attStatusMap[m] === 'Absent').length,
      [memberTabs, attStatusMap]
    );

    const handleSetAttStatus = useCallback(
      (memberName: string, status: 'Present' | 'Absent') => {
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
      },
      []
    );

    const handleMarkAllAttPresent = useCallback(() => {
      const next: Record<string, 'Present' | 'Absent'> = {};
      for (const m of memberTabs) {
        next[m] = 'Present';
      }
      setAttStatusMap(next);
      setAttIsDirty(true);
    }, [memberTabs]);

    const handleSaveLeaderAttendance = useCallback(async () => {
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
    }, [
      attIsSaving,
      memberTabs,
      attStatusMap,
      onSaveAttendanceBatch,
      activeLeader,
      memberAttDate,
    ]);

    // Note modal state for [N] Normal
    const [editingProspect, setEditingProspect] = useState<Prospect | null>(
      null
    );
    const [noteDraft, setNoteDraft] = useState('');

    const leaderProspects = useMemo(
      () =>
        prospects.filter(
          (p) =>
            p.leader === activeLeader &&
            (p.member || p.leader) === selectedMember
        ),
      [prospects, activeLeader, selectedMember]
    );

    const openNoteDialog = useCallback((p: Prospect) => {
      setEditingProspect(p);
      setNoteDraft(p.note || '');
    }, []);

    const handleNoteSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      if (!editingProspect) return;
      onSaveNote(editingProspect.id, noteDraft.trim());
      setEditingProspect(null);
    };

    const handleAddTeamMemberSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = teamMemberDraft.trim();
      if (!trimmed) return;
      onAddTeamMember(trimmed);
      setTeamMemberDraft('');
      setIsAddTeamMemberOpen(false);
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

    return (
      <div className="space-y-6">
        <LeaderHeaderCard
          lang={lang}
          activeLeader={activeLeader}
          memberTabs={memberTabs}
          selectedMember={selectedMember}
          prospects={prospects}
          presentCount={presentCount}
          memberAttDate={memberAttDate}
          onSelectMember={onSelectMember}
          onOpenAddTeamMember={() => {
            setTeamMemberDraft('');
            setIsAddTeamMemberOpen(true);
          }}
          onOpenAttendancePopup={() => setIsAttendancePopupOpen(true)}
          onOpenGemini={() => onOpenGemini()}
          onOpenDrive={onOpenDrive}
          onOpenPartnerImport={onOpenPartnerImport}
          onLeaderLogout={onLeaderLogout}
          onDeleteTeamMember={onDeleteTeamMember}
        />

        <NameList100Table
          lang={lang}
          selectedMember={selectedMember}
          leaderProspects={leaderProspects}
          canSyncSheets={canSyncSheets}
          hasSpreadsheet={hasSpreadsheet}
          isSyncing={isSyncing}
          onSetStageFilter={onSetStageFilter}
          onBulkAddProspects={onBulkAddProspects}
          onUpdateProspectDetails={onUpdateProspectDetails}
          onUpsertSlotProspect={onUpsertSlotProspect}
          onUpdateConnectup={onUpdateConnectup}
          onPromotePositive={onPromotePositive}
          onDeleteProspect={onDeleteProspect}
          onOpenNoteDialog={openNoteDialog}
          onOpenPartnerImport={onOpenPartnerImport}
          onUploadToGoogleSheet={onUploadToGoogleSheet}
        />

        <FunnelStagesGrid
          lang={lang}
          currentStage={stageFilter}
          leaderProspects={leaderProspects}
          onSetStageFilter={onSetStageFilter}
          onOpenTraining={onOpenTraining}
        />

        <StageProspectsTable
          lang={lang}
          currentStage={stageFilter}
          leaderProspects={leaderProspects}
          onUpdateProspectDetails={onUpdateProspectDetails}
          onUpdateConnectup={onUpdateConnectup}
          onPromotePositive={onPromotePositive}
          onMoveProspectStage={onMoveProspectStage}
          onOpenNoteDialog={openNoteDialog}
          onOpenGemini={onOpenGemini}
          onDeleteProspect={onDeleteProspect}
          onOpenTraining={onOpenTraining}
          onDeleteTrainee={onDeleteTrainee}
        />

        <DailyActivityLogSection
          lang={lang}
          activeLeader={activeLeader}
          selectedMember={selectedMember}
          dailyLogs={dailyLogs}
          onUpsertDailyLog={onUpsertDailyLog}
          onDeleteDailyLog={onDeleteDailyLog}
        />

        <TeamAttendancePopup
          isOpen={isAttendancePopupOpen}
          lang={lang}
          memberTabs={memberTabs}
          memberAttDate={memberAttDate}
          attStatusMap={attStatusMap}
          presentCount={presentCount}
          absentCount={absentCount}
          attIsSaving={attIsSaving}
          onChangeDate={setMemberAttDate}
          onToggleStatus={handleSetAttStatus}
          onMarkAllPresent={handleMarkAllAttPresent}
          onSaveAttendance={() => void handleSaveLeaderAttendance()}
          onClose={() => setIsAttendancePopupOpen(false)}
        />

        <FollowUpNoteModal
          lang={lang}
          prospect={editingProspect}
          noteDraft={noteDraft}
          onChangeNote={setNoteDraft}
          onSubmit={handleNoteSubmit}
          onClose={() => setEditingProspect(null)}
        />

        <AddTeamMemberModal
          lang={lang}
          isOpen={isAddTeamMemberOpen}
          activeLeader={activeLeader}
          draft={teamMemberDraft}
          onChangeDraft={setTeamMemberDraft}
          onSubmit={handleAddTeamMemberSubmit}
          onClose={() => setIsAddTeamMemberOpen(false)}
        />

        <AddPartnerModal
          lang={lang}
          isOpen={isAddPartnerOpen}
          selectedMember={selectedMember}
          name={newPartnerName}
          phone={newPartnerPhone}
          stage={newPartnerStage}
          onChangeName={setNewPartnerName}
          onChangePhone={setNewPartnerPhone}
          onChangeStage={setNewPartnerStage}
          onSubmit={handleAddPartnerSubmit}
          onClose={() => setIsAddPartnerOpen(false)}
        />
      </div>
    );
  }
);

LeaderPage.displayName = 'LeaderPage';
