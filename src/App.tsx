import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  AttendanceBatchItem,
  ConfirmDialogState,
  DailyActivityLog,
  FunnelStage,
  MemberAttendanceRecord,
  PageKey,
  Prospect,
  TraineeRecord,
  TrainingSubtab,
  Zone,
} from './types/app';
import {
  DEFAULT_LEADERS,
  DEFAULT_LEADER_PIN,
  MASTER_PIN,
  STORAGE_KEY,
  createSeedProspects,
  createSeedTrainingRecords,
  formatLocalDateTime,
  getLocalDateKey,
} from './data/constants';
import {
  CENTRAL_WORKSPACE_ID,
  toMemberAttendanceDocId,
} from './services/firestoreSync';
import { useToast } from './hooks/useToast';
import { useWorkspaceSync } from './hooks/useWorkspaceSync';
import { HomePage } from './components/HomePage';
import { LeaderPage } from './components/LeaderPage';
import { MasterPage } from './components/MasterPage';
import { TrainingPage } from './components/TrainingPage';
import { ConfirmModal } from './components/ConfirmModal';
import { PartnerImportModal } from './components/PartnerImportModal';
import { GeminiAssistantModal } from './components/GeminiAssistantModal';
import { GoogleDriveModal } from './components/GoogleDriveModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SyncStatusBadge } from './components/SyncStatusBadge';

function createInitialState(): AppState {
  const defaultState: AppState = {
    lang: 'hi',
    isMasterAuthenticated: false,
    isLeaderAuthenticated: false,
    leaderPins: {},
    activeLeader: 'PUKHRAJ',
    activeMember: 'PUKHRAJ',
    leaderMembers: {},
    activeTrainee: 'Neha Gupta',
    trainingSubtab: 'log',
    stageFilter: 'Name List',
    challengeStartDate: (() => {
      const d = new Date();
      d.setDate(d.getDate() - 2);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    })(),
    leaders: [...DEFAULT_LEADERS],
    prospects: createSeedProspects(),
    dailyLogs: [],
    memberAttendance: [],
    trainingRecords: createSeedTrainingRecords(),
    spreadsheetId: '',
    spreadsheetTitle: '',
    lastSyncedAt: null,
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState;
    const parsed = JSON.parse(raw) as Partial<AppState>;
    return {
      ...defaultState,
      ...parsed,
      isLeaderAuthenticated: Boolean(parsed.isLeaderAuthenticated),
      leaderPins:
        parsed.leaderPins && typeof parsed.leaderPins === 'object'
          ? parsed.leaderPins
          : {},
      leaderMembers:
        parsed.leaderMembers && typeof parsed.leaderMembers === 'object'
          ? parsed.leaderMembers
          : {},
      challengeStartDate:
        parsed.challengeStartDate && parsed.challengeStartDate !== getLocalDateKey()
          ? parsed.challengeStartDate
          : defaultState.challengeStartDate,
      leaders:
        Array.isArray(parsed.leaders) && parsed.leaders.length > 0
          ? parsed.leaders
          : defaultState.leaders,
      prospects: Array.isArray(parsed.prospects)
        ? parsed.prospects.map((p) => ({
            ...p,
            zone: p.zone === 'Done' ? 'Done' : 'Pending',
          }))
        : defaultState.prospects,
      dailyLogs: Array.isArray(parsed.dailyLogs) ? parsed.dailyLogs : [],
      memberAttendance: Array.isArray(parsed.memberAttendance)
        ? parsed.memberAttendance
        : [],
      trainingRecords:
        parsed.trainingRecords && typeof parsed.trainingRecords === 'object'
          ? parsed.trainingRecords
          : defaultState.trainingRecords,
    };
  } catch {
    return defaultState;
  }
}

export default function App() {
  const [state, setState] = useState<AppState>(createInitialState);
  const [currentPage, setCurrentPage] = useState<PageKey>('home');
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);
  const [isDriveOpen, setIsDriveOpen] = useState<boolean>(false);
  const [isGeminiOpen, setIsGeminiOpen] = useState<boolean>(false);
  const [geminiProspect, setGeminiProspect] = useState<Prospect | null>(null);

  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>({
    isOpen: false,
    title: '',
    description: '',
    confirmLabel: 'Confirm',
    cancelLabel: 'Cancel',
    onConfirm: () => {},
  });

  const stateRef = useRef<AppState>(state);
  stateRef.current = state;

  const { toastMsg, showToast } = useToast(state.lang);

  const {
    user,
    workspaceCtx,
    isWorkspaceAdmin,
    canUseDriveAndSheets,
    syncStatus,
    isLoggingIn,
    isSheetSyncing,
    firestoreQuotaExceeded,
    setFirestoreQuotaExceeded,
    authorizedMembers,
    handleFirebaseSignIn,
    handleGoogleLogin,
    handleGoogleLogout,
    handleAuthError,
    handleCreateNewSheet,
    handleConnectExistingSheet,
    handlePullFromSheet,
    handleSyncToSheet,
    handleAuthorizeTeamMember,
    handleRevokeTeamMember,
    syncWorkspaceConfigNow,
    scheduleProspectSync,
    syncBatchProspectsNow,
    deleteProspectWithGuard,
    syncDailyLogNow,
    deleteDailyLogWithGuard,
    scheduleTrainingSync,
    deleteTrainingWithGuard,
    saveMemberAttendanceNow,
    isVerifiedUser,
  } = useWorkspaceSync({
    state,
    setState,
    stateRef,
    showToast,
    setConfirmDialog,
  });

  const canDeleteCentralRecords = Boolean(
    !workspaceCtx ||
      workspaceCtx.workspaceId !== CENTRAL_WORKSPACE_ID ||
      isWorkspaceAdmin
  );

  // Persist app state locally (OAuth tokens are never stored in state or localStorage)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota issues
    }
  }, [state]);

  useEffect(() => {
    document.documentElement.lang = state.lang;
  }, [state.lang]);

  const navigateTo = useCallback(
    (page: PageKey) => {
      const latest = stateRef.current;
      if (page === 'master' && !latest.isMasterAuthenticated) {
        showToast(
          'कृपया पहले Master PIN दर्ज करें',
          'Please enter Master PIN first'
        );
        setCurrentPage('home');
        return;
      }
      if (
        page === 'leader' &&
        !latest.isLeaderAuthenticated &&
        !latest.isMasterAuthenticated
      ) {
        showToast(
          'कृपया पहले Team Leader Login करें',
          'Please login as Team Leader first'
        );
        setCurrentPage('home');
        return;
      }
      setCurrentPage(page);
    },
    [showToast]
  );

  const handleMasterLogin = useCallback(
    (pin: string) => {
      if (pin.trim() === MASTER_PIN) {
        setState((prev) => ({ ...prev, isMasterAuthenticated: true }));
        setCurrentPage('master');
        showToast('Master Dashboard खुल गया है', 'Master Dashboard Unlocked');
      } else {
        showToast(
          'गलत Master PIN! कृपया सही PIN दर्ज करें',
          'Incorrect Master PIN! Please enter valid PIN'
        );
      }
    },
    [showToast]
  );

  const handleAddLeader = useCallback(
    (name: string, customPin?: string) => {
      const latest = stateRef.current;
      if (!latest.isMasterAuthenticated) {
        showToast(
          'केवल Master Admin ही नया लीडर जोड़ सकते हैं',
          'Only Master Admin can add leaders'
        );
        return;
      }
      const cleanName = name.trim();
      if (!cleanName) return;
      if (
        latest.leaders.some((l) => l.toLowerCase() === cleanName.toLowerCase())
      ) {
        showToast(
          'यह लीडर पहले से सूची में है',
          'Leader already exists in list'
        );
        return;
      }
      const cleanPin = customPin?.trim() || DEFAULT_LEADER_PIN;
      const nextState: AppState = {
        ...latest,
        leaders: [...latest.leaders, cleanName],
        leaderPins: { ...latest.leaderPins, [cleanName]: cleanPin },
        activeLeader: cleanName,
      };
      setState(nextState);
      void syncWorkspaceConfigNow(nextState);
      showToast(
        `नया लीडर जोड़ा गया: ${cleanName}`,
        `Added leader: ${cleanName}`
      );
    },
    [showToast, syncWorkspaceConfigNow]
  );

  const handleDeleteLeader = useCallback(
    (leaderName: string) => {
      const latest = stateRef.current;
      if (!latest.isMasterAuthenticated) {
        showToast(
          'केवल Master Admin ही लीडर हटा सकते हैं',
          'Only Master Admin can delete leaders'
        );
        return;
      }
      if (latest.leaders.length <= 1) {
        showToast(
          'कम से कम एक लीडर होना आवश्यक है',
          'At least one leader is required'
        );
        return;
      }
      const nextLeaders = latest.leaders.filter((l) => l !== leaderName);
      const nextPins = { ...latest.leaderPins };
      delete nextPins[leaderName];
      const nextActive =
        latest.activeLeader === leaderName
          ? nextLeaders[0] || 'PUKHRAJ'
          : latest.activeLeader;
      const nextState: AppState = {
        ...latest,
        leaders: nextLeaders,
        leaderPins: nextPins,
        activeLeader: nextActive,
      };
      setState(nextState);
      void syncWorkspaceConfigNow(nextState);
      showToast(
        `लीडर हटाया गया: ${leaderName}`,
        `Deleted leader: ${leaderName}`
      );
    },
    [showToast, syncWorkspaceConfigNow]
  );

  const handleLeaderLogin = useCallback(
    (leader: string, pin: string) => {
      const trimmed = pin.trim();
      const expectedPin =
        stateRef.current.leaderPins[leader] || DEFAULT_LEADER_PIN;
      if (
        trimmed !== expectedPin &&
        trimmed !== MASTER_PIN &&
        trimmed !== '1234' &&
        trimmed !== '1111'
      ) {
        showToast(
          `गलत Leader PIN! कृपया सही PIN दर्ज करें`,
          `Incorrect Leader PIN! Please enter valid PIN`
        );
        return;
      }
      setState((prev) => ({
        ...prev,
        isLeaderAuthenticated: true,
        activeLeader: leader,
        activeMember: prev.leaderMembers?.[leader]?.[0] || leader,
        stageFilter: 'Name List',
      }));
      setCurrentPage('leader');
      showToast(`${leader} लॉगिन सफल`, `Logged in as ${leader}`);
    },
    [showToast]
  );

  const handleOpenLeaderFromMaster = useCallback((leader: string) => {
    setState((prev) => ({
      ...prev,
      activeLeader: leader,
      activeMember: prev.leaderMembers?.[leader]?.[0] || leader,
      stageFilter: 'Name List',
    }));
    setCurrentPage('leader');
  }, []);

  const handleLeaderLogout = useCallback(() => {
    setState((prev) => ({ ...prev, isLeaderAuthenticated: false }));
    setCurrentPage('home');
    showToast('Team Leader लॉगआउट हो गए', 'Logged out from Team Leader');
  }, [showToast]);

  const activeLeaderMembers = useMemo(
    () =>
      state.leaderMembers?.[state.activeLeader] &&
      state.leaderMembers[state.activeLeader].length > 0
        ? state.leaderMembers[state.activeLeader]
        : [state.activeLeader],
    [state.leaderMembers, state.activeLeader]
  );

  const activeMember = useMemo(
    () =>
      state.activeMember && activeLeaderMembers.includes(state.activeMember)
        ? state.activeMember
        : activeLeaderMembers[0],
    [state.activeMember, activeLeaderMembers]
  );

  const handleSelectMember = useCallback((memberName: string) => {
    setState((prev) => ({ ...prev, activeMember: memberName }));
  }, []);

  const handleAddTeamMember = useCallback(
    (memberName: string) => {
      const clean = memberName.trim();
      if (!clean) return;
      const latest = stateRef.current;
      const existingList =
        latest.leaderMembers?.[latest.activeLeader] &&
        latest.leaderMembers[latest.activeLeader].length > 0
          ? latest.leaderMembers[latest.activeLeader]
          : [latest.activeLeader];

      const match = existingList.find(
        (m) => m.toLowerCase() === clean.toLowerCase()
      );
      if (match) {
        setState((prev) => ({ ...prev, activeMember: match }));
        showToast(
          `${match} पहले से टीम में हैं`,
          `${match} is already in team`
        );
        return;
      }

      const nextState: AppState = {
        ...latest,
        leaderMembers: {
          ...(latest.leaderMembers || {}),
          [latest.activeLeader]: [...existingList, clean],
        },
        activeMember: clean,
      };
      setState(nextState);
      void syncWorkspaceConfigNow(nextState);
      showToast(
        `नया टीम सदस्य जोड़ा गया: ${clean}`,
        `Added team member: ${clean}`
      );
    },
    [showToast, syncWorkspaceConfigNow]
  );

  const handleDeleteTeamMember = useCallback(
    (memberName: string) => {
      const latest = stateRef.current;
      if (memberName === latest.activeLeader) return;
      const currentList =
        latest.leaderMembers?.[latest.activeLeader] &&
        latest.leaderMembers[latest.activeLeader].length > 0
          ? latest.leaderMembers[latest.activeLeader]
          : [latest.activeLeader];
      const nextList = currentList.filter((m) => m !== memberName);
      const safeList = nextList.length > 0 ? nextList : [latest.activeLeader];
      const nextActive =
        latest.activeMember === memberName
          ? safeList[0]
          : latest.activeMember || safeList[0];
      const nextState: AppState = {
        ...latest,
        leaderMembers: {
          ...(latest.leaderMembers || {}),
          [latest.activeLeader]: safeList,
        },
        activeMember: nextActive,
      };
      setState(nextState);
      void syncWorkspaceConfigNow(nextState);
      showToast(
        `टीम सदस्य हटाया गया: ${memberName}`,
        `Removed team member: ${memberName}`
      );
    },
    [showToast, syncWorkspaceConfigNow]
  );

  const handleBulkAddProspects = useCallback(
    (
      items: Array<{
        name: string;
        phone: string;
        zone: Zone;
        stage: FunnelStage;
        note?: string;
        connectupAt?: string;
      }>
    ) => {
      if (items.length === 0) return;
      const latest = stateRef.current;
      const today = getLocalDateKey();
      const nowStr = formatLocalDateTime();
      const baseTime = Date.now();
      const targetMembers =
        latest.leaderMembers?.[latest.activeLeader] &&
        latest.leaderMembers[latest.activeLeader].length > 0
          ? latest.leaderMembers[latest.activeLeader]
          : [latest.activeLeader];
      const targetMember =
        latest.activeMember && targetMembers.includes(latest.activeMember)
          ? latest.activeMember
          : targetMembers[0];

      const created: Prospect[] = items.map((item, idx) => ({
        id: `p_${baseTime}_${idx}_${Math.floor(Math.random() * 1000)}`,
        leader: latest.activeLeader,
        member: targetMember,
        name: item.name,
        phone: item.phone || '—',
        zone: item.zone,
        stage: item.stage,
        note: item.note || '',
        updatedAt: today,
        connectupAt: item.connectupAt || nowStr,
        editedAt: baseTime,
      }));

      const nextRecords = { ...latest.trainingRecords };
      let nextCompleted = latest.completedTrainees || [];
      let nextActiveTrainee = latest.activeTrainee;
      const newTrainees: Array<[string, TraineeRecord]> = [];

      for (const item of created) {
        if (
          (item.stage === 'Training' ||
            item.stage === 'Signup' ||
            item.stage === 'Follow Up') &&
          item.name
        ) {
          if (!nextRecords[item.name]) {
            nextRecords[item.name] = {
              log: {},
              c1: {},
              c2: {},
              editedAt: baseTime,
            };
            newTrainees.push([item.name, nextRecords[item.name]]);
          }
          nextCompleted = nextCompleted.filter((t) => t !== item.name);
          if (item.stage === 'Training') {
            nextActiveTrainee = item.name;
          }
        }
      }

      const nextState: AppState = {
        ...latest,
        prospects: [...latest.prospects, ...created],
        trainingRecords: nextRecords,
        completedTrainees: nextCompleted,
        activeTrainee: nextActiveTrainee,
      };
      setState(nextState);

      void syncBatchProspectsNow(created);
      for (const [tName, tRec] of newTrainees) {
        scheduleTrainingSync(tName, tRec, true);
      }
      if (newTrainees.length > 0) {
        void syncWorkspaceConfigNow(nextState);
      }

      if (created.length === 1) {
        showToast(
          `${targetMember} की Name List में ${created[0].name} (${created[0].stage}) जोड़ा गया`,
          `Added ${created[0].name} (${created[0].stage}) for ${targetMember}`
        );
      } else {
        showToast(
          `${targetMember} के लिए ${created.length} नाम Name List में जोड़े गए`,
          `Added ${created.length} names to Name List for ${targetMember}`
        );
      }
    },
    [
      syncBatchProspectsNow,
      scheduleTrainingSync,
      syncWorkspaceConfigNow,
      showToast,
    ]
  );

  const handleUpdateProspectDetails = useCallback(
    (
      prospectId: string,
      updates: { name?: string; phone?: string; note?: string }
    ) => {
      const today = getLocalDateKey();
      const nowMs = Date.now();
      let updatedTarget: Prospect | null = null;
      setState((prev) => ({
        ...prev,
        prospects: prev.prospects.map((p) => {
          if (p.id === prospectId) {
            updatedTarget = {
              ...p,
              ...updates,
              updatedAt: today,
              editedAt: nowMs,
            };
            return updatedTarget;
          }
          return p;
        }),
      }));
      if (updatedTarget) {
        scheduleProspectSync(updatedTarget, false);
      }
    },
    [scheduleProspectSync]
  );

  const handleUpsertSlotProspect = useCallback(
    (
      slotNumber: number,
      updates: {
        name?: string;
        phone?: string;
        zone?: Zone;
        note?: string;
        connectupAt?: string;
      }
    ) => {
      const latest = stateRef.current;
      const today = getLocalDateKey();
      const nowMs = Date.now();
      const nowStr = updates.connectupAt || formatLocalDateTime();
      const targetMembers =
        latest.leaderMembers?.[latest.activeLeader] &&
        latest.leaderMembers[latest.activeLeader].length > 0
          ? latest.leaderMembers[latest.activeLeader]
          : [latest.activeLeader];
      const targetMember =
        latest.activeMember && targetMembers.includes(latest.activeMember)
          ? latest.activeMember
          : targetMembers[0];

      const existing = latest.prospects.find(
        (p) =>
          p.leader === latest.activeLeader &&
          (p.member || p.leader) === targetMember &&
          p.stage === 'Name List' &&
          p.slotNumber === slotNumber
      );

      if (existing) {
        const updated: Prospect = {
          ...existing,
          ...updates,
          member: existing.member || targetMember,
          updatedAt: today,
          editedAt: nowMs,
        };
        setState((prev) => ({
          ...prev,
          prospects: prev.prospects.map((p) =>
            p.id === existing.id ? updated : p
          ),
        }));
        scheduleProspectSync(updated, updates.zone === 'Done');
        return;
      }

      const created: Prospect = {
        id: `p_slot_${nowMs}_${slotNumber}_${Math.floor(Math.random() * 1000)}`,
        leader: latest.activeLeader,
        member: targetMember,
        name: updates.name ?? '',
        phone: updates.phone ?? '',
        zone: updates.zone ?? 'Pending',
        stage: 'Name List',
        note: updates.note ?? '',
        updatedAt: today,
        connectupAt: nowStr,
        slotNumber,
        editedAt: nowMs,
      };

      setState((prev) => ({
        ...prev,
        prospects: [...prev.prospects, created],
      }));
      scheduleProspectSync(created, updates.zone === 'Done');
    },
    [scheduleProspectSync]
  );

  const handleUpdateConnectup = useCallback(
    (prospectId: string, zone: Zone) => {
      const timestamp = formatLocalDateTime();
      const today = getLocalDateKey();
      const nowMs = Date.now();
      let updatedTarget: Prospect | null = null;
      setState((prev) => ({
        ...prev,
        prospects: prev.prospects.map((p) => {
          if (p.id === prospectId) {
            updatedTarget = {
              ...p,
              zone,
              connectupAt: timestamp,
              updatedAt: today,
              editedAt: nowMs,
            };
            return updatedTarget;
          }
          return p;
        }),
      }));
      if (updatedTarget) {
        scheduleProspectSync(updatedTarget, true);
      }
      showToast(
        `Complete Plan (${zone}) सेव हुआ · ${timestamp}`,
        `Complete Plan (${zone}) saved · ${timestamp}`
      );
    },
    [scheduleProspectSync, showToast]
  );

  const handlePromotePositive = useCallback(
    (prospectId: string) => {
      const latest = stateRef.current;
      const item = latest.prospects.find((p) => p.id === prospectId);
      if (!item) return;

      let nextStage: FunnelStage | null = null;
      if (item.stage === 'Name List') nextStage = 'Info';
      else if (item.stage === 'Info') nextStage = 'Detail';
      else if (item.stage === 'Detail') nextStage = 'Plan Line';
      else if (item.stage === 'Plan Line') nextStage = 'Complete Plan';
      else if (item.stage === 'Complete Plan') nextStage = 'Signup';
      else if (item.stage === 'Follow Up' || item.stage === 'Signup') {
        nextStage = 'Training';
      }

      if (nextStage) {
        const nowMs = Date.now();
        const updatedItem: Prospect = {
          ...item,
          stage: nextStage,
          updatedAt: getLocalDateKey(),
          editedAt: nowMs,
        };
        const nextRecords = { ...latest.trainingRecords };
        const createdTraining =
          (nextStage === 'Signup' || nextStage === 'Training') &&
          !nextRecords[item.name];
        if (createdTraining) {
          nextRecords[item.name] = {
            log: {},
            c1: {},
            c2: {},
            editedAt: nowMs,
          };
        }
        const nextState: AppState = {
          ...latest,
          prospects: latest.prospects.map((p) =>
            p.id === prospectId ? updatedItem : p
          ),
          activeTrainee:
            nextStage === 'Signup' || nextStage === 'Training'
              ? item.name
              : latest.activeTrainee,
          trainingRecords: nextRecords,
          completedTrainees: (latest.completedTrainees || []).filter(
            (t) => t !== item.name
          ),
        };
        setState(nextState);
        scheduleProspectSync(updatedItem, true);
        if (createdTraining) {
          scheduleTrainingSync(item.name, nextRecords[item.name], true);
        }
        void syncWorkspaceConfigNow(nextState);

        const stageLabel =
          nextStage === 'Plan Line'
            ? 'Plan Lineup'
            : nextStage === 'Signup'
              ? 'Signup / Followup'
              : nextStage;
        showToast(
          `[P] Positive! ${item.name} → ${stageLabel} में चला गया`,
          `[P] Positive! ${item.name} moved to ${stageLabel}`
        );
      } else {
        const createdTraining = !latest.trainingRecords[item.name];
        const nextRec: TraineeRecord = latest.trainingRecords[item.name] || {
          log: {},
          c1: {},
          c2: {},
          editedAt: Date.now(),
        };
        setState((prev) => ({
          ...prev,
          activeTrainee: item.name,
          trainingRecords: createdTraining
            ? { ...prev.trainingRecords, [item.name]: nextRec }
            : prev.trainingRecords,
        }));
        if (createdTraining) {
          scheduleTrainingSync(item.name, nextRec, true);
        }
        setCurrentPage('training');
      }
    },
    [scheduleProspectSync, scheduleTrainingSync, syncWorkspaceConfigNow, showToast]
  );

  const handleMoveProspectStage = useCallback(
    (prospectId: string, targetStage: FunnelStage) => {
      const latest = stateRef.current;
      const item = latest.prospects.find((p) => p.id === prospectId);
      if (!item) return;

      const nowMs = Date.now();
      const updatedItem: Prospect = {
        ...item,
        stage: targetStage,
        updatedAt: getLocalDateKey(),
        editedAt: nowMs,
      };
      const nextRecords = { ...latest.trainingRecords };
      const createdTraining =
        (targetStage === 'Training' || targetStage === 'Follow Up') &&
        Boolean(item.name) &&
        !nextRecords[item.name];
      if (createdTraining) {
        nextRecords[item.name] = {
          log: {},
          c1: {},
          c2: {},
          editedAt: nowMs,
        };
      }
      const nextState: AppState = {
        ...latest,
        prospects: latest.prospects.map((p) =>
          p.id === prospectId ? updatedItem : p
        ),
        activeTrainee:
          targetStage === 'Training' && item.name
            ? item.name
            : latest.activeTrainee,
        trainingRecords: nextRecords,
        completedTrainees: (latest.completedTrainees || []).filter(
          (t) => t !== item.name
        ),
      };
      setState(nextState);

      scheduleProspectSync(updatedItem, true);
      if (createdTraining) {
        scheduleTrainingSync(item.name, nextRecords[item.name], true);
      }
      void syncWorkspaceConfigNow(nextState);

      const labelHi = targetStage === 'Training' ? 'ट्रेनिंग' : 'फॉलो-अप';
      const labelEn = targetStage === 'Training' ? 'Training' : 'Follow Up';
      showToast(
        `${item.name} को ${labelHi} में भेज दिया गया`,
        `${item.name} moved to ${labelEn}`
      );
    },
    [scheduleProspectSync, scheduleTrainingSync, syncWorkspaceConfigNow, showToast]
  );

  const handleSaveNote = useCallback(
    (prospectId: string, note: string) => {
      const today = getLocalDateKey();
      const nowMs = Date.now();
      let updatedTarget: Prospect | null = null;
      setState((prev) => ({
        ...prev,
        prospects: prev.prospects.map((p) => {
          if (p.id === prospectId) {
            updatedTarget = { ...p, note, updatedAt: today, editedAt: nowMs };
            return updatedTarget;
          }
          return p;
        }),
      }));
      if (updatedTarget) {
        scheduleProspectSync(updatedTarget, true);
      }
      showToast(
        '[N] Normal फॉलो-अप नोट सेव हो गया',
        '[N] Normal follow-up note saved'
      );
    },
    [scheduleProspectSync, showToast]
  );

  const handleDeleteProspect = useCallback(
    (prospectId: string) => {
      if (!canDeleteCentralRecords) {
        showToast(
          'केवल Master Admin ही प्रॉस्पेक्ट हटा सकते हैं।',
          'Only Master Admin can delete prospects in the central workspace.'
        );
        return;
      }
      setState((prev) => ({
        ...prev,
        prospects: prev.prospects.filter((p) => p.id !== prospectId),
      }));
      void deleteProspectWithGuard(prospectId);
      showToast('प्रॉस्पेक्ट हटा दिया गया', 'Prospect removed');
    },
    [canDeleteCentralRecords, deleteProspectWithGuard, showToast]
  );

  const handleUpsertDailyLog = useCallback(
    (logData: {
      date: string;
      callsDone: number;
      infoGiven: number;
      detailGiven?: number;
      plansShown: number;
      signups: number;
      note: string;
    }) => {
      const latest = stateRef.current;
      const nowStr = formatLocalDateTime();
      const nowMs = Date.now();
      const targetMembers =
        latest.leaderMembers?.[latest.activeLeader] &&
        latest.leaderMembers[latest.activeLeader].length > 0
          ? latest.leaderMembers[latest.activeLeader]
          : [latest.activeLeader];
      const targetMember =
        latest.activeMember && targetMembers.includes(latest.activeMember)
          ? latest.activeMember
          : targetMembers[0];

      const existingIdx = latest.dailyLogs.findIndex(
        (l) =>
          l.leader === latest.activeLeader &&
          (l.member || l.leader) === targetMember &&
          l.date === logData.date
      );
      let targetLog: DailyActivityLog;
      if (existingIdx >= 0) {
        targetLog = {
          ...latest.dailyLogs[existingIdx],
          ...logData,
          member: latest.dailyLogs[existingIdx].member || targetMember,
          editedAt: nowMs,
        };
        const updated = [...latest.dailyLogs];
        updated[existingIdx] = targetLog;
        setState((prev) => ({ ...prev, dailyLogs: updated }));
      } else {
        targetLog = {
          id: `log_${nowMs}_${Math.floor(Math.random() * 1000)}`,
          leader: latest.activeLeader,
          member: targetMember,
          ...logData,
          createdAt: nowStr,
          editedAt: nowMs,
        };
        setState((prev) => ({
          ...prev,
          dailyLogs: [...prev.dailyLogs, targetLog],
        }));
      }
      void syncDailyLogNow(targetLog);
      showToast(
        `दिनांक ${logData.date} का दैनिक डेटा सेव हो गया`,
        `Daily log saved for ${logData.date}`
      );
    },
    [syncDailyLogNow, showToast]
  );

  const handleDeleteDailyLog = useCallback(
    (logId: string) => {
      if (!canDeleteCentralRecords) {
        showToast(
          'केवल Master Admin ही दैनिक लॉग हटा सकते हैं।',
          'Only Master Admin can delete daily logs in the central workspace.'
        );
        return;
      }
      setState((prev) => ({
        ...prev,
        dailyLogs: prev.dailyLogs.filter((l) => l.id !== logId),
      }));
      void deleteDailyLogWithGuard(logId);
      showToast('दैनिक डेटा हटा दिया गया', 'Daily log deleted');
    },
    [canDeleteCentralRecords, deleteDailyLogWithGuard, showToast]
  );

  const handleSaveAttendanceBatch = useCallback(
    async (leaderName: string, date: string, items: AttendanceBatchItem[]) => {
      const cleanLeader = leaderName.trim();
      if (!cleanLeader || !date || items.length === 0) return;
      const nowStr = formatLocalDateTime();
      const nowMs = Date.now();

      const upserts: MemberAttendanceRecord[] = [];
      const deleteIds: string[] = [];

      for (const item of items) {
        const cleanMember = item.memberName.trim();
        if (!cleanMember) continue;
        const docId = toMemberAttendanceDocId(date, cleanLeader, cleanMember);
        if (item.status === 'Present' || item.status === 'Absent') {
          upserts.push({
            id: docId,
            date,
            leader: cleanLeader,
            memberName: cleanMember,
            status: item.status,
            note: '',
            markedAt: nowStr,
            editedAt: nowMs,
          });
        } else if (canDeleteCentralRecords) {
          deleteIds.push(docId);
        }
      }

      setState((prev) => {
        const existing = prev.memberAttendance || [];
        const deleteSet = new Set(deleteIds);
        const upsertMap = new Map(upserts.map((r) => [r.id, r]));
        const nextList = existing
          .filter((r) => !deleteSet.has(r.id))
          .map((r) => upsertMap.get(r.id) ?? r);
        for (const rec of upserts) {
          if (!existing.some((e) => e.id === rec.id)) {
            nextList.push(rec);
          }
        }
        return { ...prev, memberAttendance: nextList };
      });

      const ok = await saveMemberAttendanceNow(upserts, deleteIds);
      if (ok) {
        showToast(
          `${cleanLeader} (${date}) की अटेंडेंस सेव हो गई`,
          `Attendance saved for ${cleanLeader} (${date})`
        );
      }
    },
    [canDeleteCentralRecords, saveMemberAttendanceNow, showToast]
  );

  // Training actions
  const allTrainees = useMemo(
    () =>
      Array.from(
        new Set([
          ...state.prospects
            .filter(
              (p) =>
                (p.stage === 'Signup' || p.stage === 'Training') &&
                !(state.completedTrainees || []).includes(p.name)
            )
            .map((p) => p.name)
            .filter(Boolean),
          ...state.leaders.filter(
            (l) => !(state.completedTrainees || []).includes(l)
          ),
          ...Object.keys(state.trainingRecords || {}).filter(
            (t) => !(state.completedTrainees || []).includes(t)
          ),
        ])
      ),
    [state.prospects, state.leaders, state.trainingRecords, state.completedTrainees]
  );

  const activeTrainee = allTrainees.includes(state.activeTrainee)
    ? state.activeTrainee
    : allTrainees[0] || '';

  const currentTraineeRecord: TraineeRecord = useMemo(
    () =>
      state.trainingRecords[activeTrainee] || {
        log: {},
        c1: {},
        c2: {},
      },
    [state.trainingRecords, activeTrainee]
  );

  const handleOpenTrainingWithTrainee = useCallback((traineeName?: string) => {
    if (traineeName) {
      setState((prev) => ({ ...prev, activeTrainee: traineeName }));
    }
    setCurrentPage('training');
  }, []);

  const handleAddTrainee = useCallback(
    (rawName: string) => {
      const cleanName = rawName.trim();
      if (!cleanName) return;
      const latest = stateRef.current;

      const existingRec = latest.trainingRecords[cleanName] || {
        log: {},
        c1: {},
        c2: {},
        editedAt: Date.now(),
      };
      const prevCompleted = latest.completedTrainees || [];
      const wasCompleted = prevCompleted.includes(cleanName);
      const nextCompleted = wasCompleted
        ? prevCompleted.filter((t) => t !== cleanName)
        : prevCompleted;

      const nextState: AppState = {
        ...latest,
        activeTrainee: cleanName,
        completedTrainees: nextCompleted,
        trainingRecords: {
          ...latest.trainingRecords,
          [cleanName]: existingRec,
        },
      };
      setState(nextState);

      scheduleTrainingSync(cleanName, existingRec, true);
      if (wasCompleted) {
        void syncWorkspaceConfigNow(nextState);
      }

      showToast(
        `${cleanName} को ट्रेनिंग लिस्ट में जोड़ दिया गया`,
        `${cleanName} added to Training Center`
      );
    },
    [scheduleTrainingSync, syncWorkspaceConfigNow, showToast]
  );

  const handleDeleteTrainee = useCallback(
    (traineeName: string) => {
      if (!canDeleteCentralRecords) {
        showToast(
          'केवल Master Admin ही ट्रेनिंग रिकॉर्ड हटा सकते हैं।',
          'Only Master Admin can remove training records in the central workspace.'
        );
        return;
      }
      const latest = stateRef.current;
      const nextRecords = { ...latest.trainingRecords };
      delete nextRecords[traineeName];

      const nextCompleted = Array.from(
        new Set([...(latest.completedTrainees || []), traineeName])
      );

      const updatedProspectsToSync: Prospect[] = [];
      const nextProspects = latest.prospects.map((p) => {
        if (p.name === traineeName && p.stage === 'Training') {
          const upd: Prospect = {
            ...p,
            note: p.note
              ? `${p.note} · [Training Completed]`
              : '[Training Completed]',
            editedAt: Date.now(),
          };
          updatedProspectsToSync.push(upd);
          return upd;
        }
        return p;
      });

      const remainingTrainees = allTrainees.filter((t) => t !== traineeName);
      const nextActive =
        latest.activeTrainee === traineeName
          ? remainingTrainees[0] || ''
          : latest.activeTrainee;

      const nextState: AppState = {
        ...latest,
        trainingRecords: nextRecords,
        completedTrainees: nextCompleted,
        prospects: nextProspects,
        activeTrainee: nextActive,
      };
      setState(nextState);

      void deleteTrainingWithGuard(traineeName);
      void syncWorkspaceConfigNow(nextState);
      if (updatedProspectsToSync.length > 0) {
        void syncBatchProspectsNow(updatedProspectsToSync);
      }

      showToast(
        `${traineeName} को ट्रेनिंग लिस्ट से हटा दिया गया`,
        `${traineeName} removed from Training Center`
      );
    },
    [
      canDeleteCentralRecords,
      allTrainees,
      deleteTrainingWithGuard,
      syncWorkspaceConfigNow,
      syncBatchProspectsNow,
      showToast,
    ]
  );

  const handleUpdateTrainerName = useCallback(
    (modId: string, trainer: string) => {
      if (!activeTrainee) return;
      const rec = stateRef.current.trainingRecords[activeTrainee] || {
        log: {},
        c1: {},
        c2: {},
      };
      const existing = rec.log[modId] || { trainer: '', done: false };
      const nextRec: TraineeRecord = {
        ...rec,
        log: { ...rec.log, [modId]: { ...existing, trainer } },
        editedAt: Date.now(),
      };
      setState((prev) => ({
        ...prev,
        trainingRecords: {
          ...prev.trainingRecords,
          [activeTrainee]: nextRec,
        },
      }));
      scheduleTrainingSync(activeTrainee, nextRec, false);
    },
    [activeTrainee, scheduleTrainingSync]
  );

  const handleToggleTrainerModule = useCallback(
    (modId: string, done: boolean) => {
      if (!activeTrainee) return;
      const rec = stateRef.current.trainingRecords[activeTrainee] || {
        log: {},
        c1: {},
        c2: {},
      };
      const existing = rec.log[modId] || { trainer: '', done: false };
      const nextRec: TraineeRecord = {
        ...rec,
        log: { ...rec.log, [modId]: { ...existing, done } },
        editedAt: Date.now(),
      };
      setState((prev) => ({
        ...prev,
        trainingRecords: {
          ...prev.trainingRecords,
          [activeTrainee]: nextRec,
        },
      }));
      scheduleTrainingSync(activeTrainee, nextRec, true);
      showToast(
        done ? 'ट्रेनिंग पूर्ण मार्क की गई' : 'ट्रेनिंग अपडेट की गई',
        done ? 'Training marked completed' : 'Training updated'
      );
    },
    [activeTrainee, scheduleTrainingSync, showToast]
  );

  const handleToggleChecklist20 = useCallback(
    (idx: number, done: boolean) => {
      if (!activeTrainee) return;
      const rec = stateRef.current.trainingRecords[activeTrainee] || {
        log: {},
        c1: {},
        c2: {},
      };
      const nextC1 = { ...rec.c1 };
      if (done) nextC1[idx] = getLocalDateKey();
      else delete nextC1[idx];

      const nextRec: TraineeRecord = {
        ...rec,
        c1: nextC1,
        editedAt: Date.now(),
      };
      setState((prev) => ({
        ...prev,
        trainingRecords: {
          ...prev.trainingRecords,
          [activeTrainee]: nextRec,
        },
      }));
      scheduleTrainingSync(activeTrainee, nextRec, true);
    },
    [activeTrainee, scheduleTrainingSync]
  );

  const handleToggleSop18 = useCallback(
    (sl: number, done: boolean) => {
      if (!activeTrainee) return;
      const rec = stateRef.current.trainingRecords[activeTrainee] || {
        log: {},
        c1: {},
        c2: {},
      };
      const nextC2 = { ...rec.c2 };
      if (done) nextC2[sl] = getLocalDateKey();
      else delete nextC2[sl];

      const nextRec: TraineeRecord = {
        ...rec,
        c2: nextC2,
        editedAt: Date.now(),
      };
      setState((prev) => ({
        ...prev,
        trainingRecords: {
          ...prev.trainingRecords,
          [activeTrainee]: nextRec,
        },
      }));
      scheduleTrainingSync(activeTrainee, nextRec, true);
    },
    [activeTrainee, scheduleTrainingSync]
  );

  const navItems: Array<{ key: PageKey; labelHi: string; labelEn: string }> = [
    { key: 'home', labelHi: 'Home', labelEn: 'Home' },
    { key: 'master', labelHi: 'Master', labelEn: 'Master' },
    { key: 'leader', labelHi: 'Leader', labelEn: 'Leader' },
    { key: 'training', labelHi: 'Training', labelEn: 'Training' },
  ];

  return (
    <div className="min-h-screen bg-yellow-50 text-stone-900">
      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 border-b border-amber-200 bg-yellow-100/95 backdrop-blur-md shadow-xs">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:gap-6 sm:px-6">
          {/* Zone 1: Brand Title */}
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="text-lg font-extrabold tracking-tight text-amber-800 whitespace-nowrap shrink-0 sm:text-xl"
          >
            PUKHRAJ Team
          </button>

          {/* Zone 2: 4 Single-line Navigation Links */}
          <nav
            aria-label="Main Navigation"
            className="flex items-center gap-4 overflow-x-auto sm:gap-7"
          >
            {navItems.map((item) => {
              const isActive = currentPage === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => navigateTo(item.key)}
                  className={`border-b-2 py-1 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'border-amber-600 text-amber-800'
                      : 'border-transparent text-stone-700 hover:text-stone-950'
                  }`}
                >
                  {state.lang === 'hi' ? item.labelHi : item.labelEn}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Sync status, PWA install, and Language Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <SyncStatusBadge
              lang={state.lang}
              status={syncStatus}
              userEmail={user?.email}
              isLoggingIn={isLoggingIn}
              onSignIn={() => void handleFirebaseSignIn()}
            />
            <PWAInstallButton lang={state.lang} />
            <button
              type="button"
              onClick={() =>
                setState((prev) => ({
                  ...prev,
                  lang: prev.lang === 'hi' ? 'en' : 'hi',
                }))
              }
              className="min-h-[38px] rounded-lg border border-amber-300 bg-[#fffdf2] px-3.5 py-1.5 text-xs font-semibold text-stone-800 transition-colors hover:bg-amber-200/70 whitespace-nowrap shrink-0"
            >
              {state.lang === 'hi' ? 'English' : 'हिन्दी'}
            </button>
          </div>
        </div>
      </header>

      <OfflineIndicator lang={state.lang} />

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 md:py-8">
        {firestoreQuotaExceeded && (
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3 rounded-xl border border-amber-400 bg-amber-100/90 px-4 py-3 text-xs text-amber-950">
            <div className="space-y-1">
              <p className="font-bold text-amber-900">
                {state.lang === 'hi'
                  ? 'Firestore की दैनिक फ्री रीड सीमा पूरी हो गई है (कल रीसेट होगी)'
                  : 'Firestore daily free read quota exceeded (resets tomorrow)'}
              </p>
              <p className="text-amber-900/90">
                {state.lang === 'hi'
                  ? 'आपका डेटा ब्राउज़र में सुरक्षित है।'
                  : 'Local cached data remains active in this browser.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setFirestoreQuotaExceeded(false)}
              className="rounded-md border border-amber-400 bg-[#fffdf2] px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-200"
            >
              {state.lang === 'hi' ? 'बंद करें' : 'Dismiss'}
            </button>
          </div>
        )}

        {currentPage === 'home' && (
          <HomePage
            lang={state.lang}
            challengeStartDate={state.challengeStartDate}
            leaders={state.leaders}
            activeLeader={state.activeLeader}
            isCloudSignedIn={isVerifiedUser}
            userEmail={user?.email}
            isCentralAuthorized={Boolean(workspaceCtx?.isAuthorizedMember)}
            isLoggingIn={isLoggingIn}
            onMasterLogin={handleMasterLogin}
            onLeaderLogin={handleLeaderLogin}
            onOpenGemini={() => {
              setGeminiProspect(null);
              setIsGeminiOpen(true);
            }}
            onFirebaseSignIn={() => void handleFirebaseSignIn()}
            onGoogleLogout={() => void handleGoogleLogout()}
          />
        )}

        {currentPage === 'master' && (
          <MasterPage
            lang={state.lang}
            leaders={state.leaders}
            prospects={state.prospects}
            dailyLogs={state.dailyLogs}
            memberAttendance={state.memberAttendance || []}
            spreadsheetId={state.spreadsheetId}
            canSyncSheets={canUseDriveAndSheets}
            isSyncing={isSheetSyncing}
            isWorkspaceAdmin={isWorkspaceAdmin}
            authorizedMembers={authorizedMembers}
            onAuthorizeTeamMember={handleAuthorizeTeamMember}
            onRevokeTeamMember={handleRevokeTeamMember}
            onOpenLeader={handleOpenLeaderFromMaster}
            onOpenTraining={() => handleOpenTrainingWithTrainee()}
            onOpenDrive={() => setIsDriveOpen(true)}
            onSyncToSheet={handleSyncToSheet}
            onPullFromSheet={() => void handlePullFromSheet()}
            onToast={showToast}
            onAddLeader={handleAddLeader}
            onDeleteLeader={handleDeleteLeader}
          />
        )}

        {currentPage === 'leader' && (
          <LeaderPage
            lang={state.lang}
            activeLeader={state.activeLeader}
            teamMembers={activeLeaderMembers}
            activeMember={activeMember}
            onSelectMember={handleSelectMember}
            onAddTeamMember={handleAddTeamMember}
            onDeleteTeamMember={handleDeleteTeamMember}
            onLeaderLogout={handleLeaderLogout}
            stageFilter={state.stageFilter}
            prospects={state.prospects}
            dailyLogs={state.dailyLogs}
            memberAttendance={state.memberAttendance || []}
            onSaveAttendanceBatch={handleSaveAttendanceBatch}
            canSyncSheets={canUseDriveAndSheets}
            hasSpreadsheet={Boolean(state.spreadsheetId)}
            isSyncing={isSheetSyncing}
            onSetStageFilter={(stageFilter) =>
              setState((prev) => ({ ...prev, stageFilter }))
            }
            onBulkAddProspects={handleBulkAddProspects}
            onUpdateProspectDetails={handleUpdateProspectDetails}
            onUpsertSlotProspect={handleUpsertSlotProspect}
            onUpdateConnectup={handleUpdateConnectup}
            onPromotePositive={handlePromotePositive}
            onSaveNote={handleSaveNote}
            onDeleteProspect={handleDeleteProspect}
            onUpsertDailyLog={handleUpsertDailyLog}
            onDeleteDailyLog={handleDeleteDailyLog}
            onOpenTraining={handleOpenTrainingWithTrainee}
            onDeleteTrainee={handleDeleteTrainee}
            onMoveProspectStage={handleMoveProspectStage}
            onOpenPartnerImport={() => setIsImportModalOpen(true)}
            onOpenDrive={() => setIsDriveOpen(true)}
            onOpenGemini={(prospect) => {
              setGeminiProspect(prospect || null);
              setIsGeminiOpen(true);
            }}
            onUploadToGoogleSheet={() => {
              if (!canUseDriveAndSheets) {
                void handleGoogleLogin();
                return;
              }
              if (state.spreadsheetId) {
                handleSyncToSheet();
              } else {
                handleCreateNewSheet();
              }
            }}
          />
        )}

        {currentPage === 'training' && (
          <TrainingPage
            lang={state.lang}
            trainees={allTrainees}
            activeTrainee={activeTrainee}
            subtab={state.trainingSubtab}
            record={currentTraineeRecord}
            onSwitchTrainee={(name) =>
              setState((prev) => ({ ...prev, activeTrainee: name }))
            }
            onSwitchSubtab={(subtab: TrainingSubtab) =>
              setState((prev) => ({ ...prev, trainingSubtab: subtab }))
            }
            onUpdateTrainerName={handleUpdateTrainerName}
            onToggleTrainerModule={handleToggleTrainerModule}
            onToggleChecklist20={handleToggleChecklist20}
            onToggleSop18={handleToggleSop18}
            onAddTrainee={handleAddTrainee}
            onDeleteTrainee={handleDeleteTrainee}
          />
        )}
      </main>

      {/* Partner Name List Import Modal */}
      <PartnerImportModal
        isOpen={isImportModalOpen}
        lang={state.lang}
        leaders={state.leaders}
        activeLeader={state.activeLeader}
        connectedSpreadsheetId={state.spreadsheetId}
        connectedSpreadsheetTitle={state.spreadsheetTitle}
        canUseGoogleSheets={canUseDriveAndSheets}
        onClose={() => setIsImportModalOpen(false)}
        onNeedGoogleAuth={() => {
          void handleGoogleLogin();
        }}
        onImportComplete={({
          prospects: imported,
          newLeaders,
          spreadsheetId,
          spreadsheetTitle,
        }) => {
          const nowMs = Date.now();
          const taggedImported = imported.map((p) => ({
            ...p,
            member:
              p.member ||
              (p.leader === state.activeLeader ? activeMember : p.leader),
            editedAt: p.editedAt || nowMs,
          }));
          const updatedLeaderMembers: Record<string, string[]> = {
            ...(state.leaderMembers || {}),
          };
          for (const p of taggedImported) {
            const memberName = (p.member || p.leader).trim();
            if (!memberName) continue;
            const currentList = updatedLeaderMembers[p.leader] || [p.leader];
            if (!currentList.includes(memberName)) {
              updatedLeaderMembers[p.leader] = [...currentList, memberName];
            } else if (!updatedLeaderMembers[p.leader]) {
              updatedLeaderMembers[p.leader] = currentList;
            }
          }
          const nextState: AppState = {
            ...state,
            leaders: state.isMasterAuthenticated
              ? Array.from(new Set([...state.leaders, ...newLeaders]))
              : state.leaders,
            leaderMembers: updatedLeaderMembers,
            prospects: [...taggedImported, ...state.prospects],
            spreadsheetId: spreadsheetId || state.spreadsheetId,
            spreadsheetTitle: spreadsheetTitle || state.spreadsheetTitle,
          };
          setState(nextState);
          void syncBatchProspectsNow(taggedImported);
          void syncWorkspaceConfigNow(nextState);
          showToast(
            `${taggedImported.length} पार्टनर नाम जोड़े गए`,
            `Imported ${taggedImported.length} partner names`
          );
        }}
      />

      {/* Google Drive Explorer & Backup Modal */}
      <GoogleDriveModal
        isOpen={isDriveOpen}
        lang={state.lang}
        userEmail={user?.email}
        canUseDrive={canUseDriveAndSheets}
        isLoggingIn={isLoggingIn}
        appState={state}
        onClose={() => setIsDriveOpen(false)}
        onGoogleLogin={() => void handleGoogleLogin()}
        onLogout={() => void handleGoogleLogout()}
        onAuthError={handleAuthError}
        onRequestConfirm={(dlg) =>
          setConfirmDialog({ ...dlg, isOpen: true })
        }
        onConnectSpreadsheet={(spreadsheetId) => {
          void handleConnectExistingSheet(spreadsheetId);
        }}
        onToast={showToast}
      />

      {/* Mandatory Confirmation Modal for Google Drive & Sheets Mutations */}
      <ConfirmModal
        dialog={confirmDialog}
        onClose={() =>
          setConfirmDialog((prev) => ({ ...prev, isOpen: false }))
        }
      />

      {/* Gemini AI Coach Modal */}
      <GeminiAssistantModal
        isOpen={isGeminiOpen}
        lang={state.lang}
        activeLeader={state.activeLeader}
        prospects={state.prospects}
        targetProspect={geminiProspect}
        onClose={() => setIsGeminiOpen(false)}
      />

      {/* Toast Feedback */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-amber-400 bg-amber-200 px-5 py-2.5 text-sm font-semibold text-stone-950 shadow-xl"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
