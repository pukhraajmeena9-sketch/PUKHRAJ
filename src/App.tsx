import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  AttendanceBatchItem,
  ConfirmDialogState,
  DailyActivityLog,
  FunnelStage,
  Lang,
  MemberAttendanceRecord,
  PageKey,
  Prospect,
  SubMasterAccount,
  TraineeRecord,
  TrainingSubtab,
  Zone,
} from './types/app';
import {
  DEFAULT_LEADERS,
  DEFAULT_LEADER_PIN,
  MASTER_PIN,
  createEmptyTraineeRecord,
  createSeedProspects,
  createSeedTrainingRecords,
  formatLocalDateTime,
  formatLocalDateTimeWithSeconds,
  getLocalDateKey,
  getScopedStorageKey,
  getTrainerModuleTitle,
  isHistoricalTrainingModule,
  normalizeTraineeRecord,
  stripUnusedLegacySeedLeaders,
} from './data/constants';
import { toMemberAttendanceDocId } from './services/firestoreSync';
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

function loadWorkspaceState(
  workspaceId: string | null,
  preferredLang: Lang = 'hi'
): AppState {
  const defaultChallengeStartDate = (() => {
    const d = new Date();
    d.setDate(d.getDate() - 2);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  const defaultState: AppState = {
    lang: preferredLang,
    isMasterAuthenticated: false,
    isLeaderAuthenticated: false,
    leaderPins: {},
    activeLeader: '',
    activeMember: '',
    leaderMembers: {},
    activeTrainee: '',
    trainingSubtab: 'log',
    stageFilter: 'Name List',
    challengeStartDate: defaultChallengeStartDate,
    leaders: [...DEFAULT_LEADERS],
    prospects: workspaceId ? [] : createSeedProspects(),
    dailyLogs: [],
    memberAttendance: [],
    trainingRecords: createSeedTrainingRecords(),
    spreadsheetId: '',
    spreadsheetTitle: '',
    lastSyncedAt: null,
  };

  try {
    const raw = localStorage.getItem(getScopedStorageKey(workspaceId));
    if (!raw) return defaultState;
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const merged: AppState = {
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
      leaders: Array.isArray(parsed.leaders)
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
          ? Object.fromEntries(
              Object.entries(parsed.trainingRecords).map(([k, v]) => [
                k,
                normalizeTraineeRecord(v),
              ])
            )
          : defaultState.trainingRecords,
    };
    return stripUnusedLegacySeedLeaders(merged).cleaned;
  } catch {
    return defaultState;
  }
}

export default function App() {
  const [state, setState] = useState<AppState>(() => loadWorkspaceState(null));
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

  const activeScopeRef = useRef<string | null>(null);
  const stateRef = useRef<AppState>(state);
  stateRef.current = state;

  const { toastMsg, showToast } = useToast(state.lang);

  const handleWorkspaceScopeChange = useCallback(
    (nextWorkspaceId: string | null) => {
      if (activeScopeRef.current === nextWorkspaceId) return;
      activeScopeRef.current = nextWorkspaceId;
      const nextState = loadWorkspaceState(nextWorkspaceId, stateRef.current.lang);
      stateRef.current = nextState;
      setState(nextState);
      setCurrentPage('home');
    },
    []
  );

  const {
    user,
    workspaceCtx,
    emailApprovalStatus,
    emailApprovals,
    isMasterEmailAdmin,
    isEmailApproved,
    subMasters,
    activeChildMaster,
    isChildMasterMode,
    canUseDriveAndSheets,
    syncStatus,
    isLoggingIn,
    isSheetSyncing,
    firestoreQuotaExceeded,
    setFirestoreQuotaExceeded,
    handleFirebaseSignIn,
    handleGoogleLogin,
    handleGoogleLogout,
    handleAuthError,
    approveEmailAddress,
    rejectEmailAddress,
    deleteEmailApproval,
    registerChildMaster,
    toggleChildMasterStatus,
    removeChildMaster,
    switchToChildWorkspace,
    exitChildWorkspace,
    handleCreateNewSheet,
    handleConnectExistingSheet,
    handlePullFromSheet,
    handleSyncToSheet,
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
    onWorkspaceScopeChange: handleWorkspaceScopeChange,
    showToast,
    setConfirmDialog,
  });

  const pendingApprovalCount = useMemo(
    () => emailApprovals.filter((r) => r.status === 'pending').length,
    [emailApprovals]
  );

  // Persist app state locally scoped per workspaceId (OAuth tokens are never stored in state or localStorage)
  useEffect(() => {
    try {
      localStorage.setItem(
        getScopedStorageKey(activeScopeRef.current),
        JSON.stringify(state)
      );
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
      if (page === 'leader' && (!latest.activeLeader || latest.leaders.length === 0)) {
        showToast(
          'कृपया पहले Master Dashboard से लीडर जोड़ें',
          'Please add a leader from Master Dashboard first'
        );
        setCurrentPage(latest.isMasterAuthenticated ? 'master' : 'home');
        return;
      }
      setCurrentPage(page);
    },
    [showToast]
  );

  const handleMasterLogin = useCallback(
    async (pin: string, selectedChildMasterId?: string) => {
      const trimmedPin = pin.trim();
      if (activeChildMaster?.isEmailIsolated) {
        if (trimmedPin === activeChildMaster.childPin) {
          setState((prev) => ({ ...prev, isMasterAuthenticated: true }));
          setCurrentPage('master');
          showToast(
            `Child Master "${activeChildMaster.name}" पोर्टल खुल गया है`,
            `Child Master Portal Unlocked (${activeChildMaster.name})`
          );
        } else {
          showToast(
            'गलत Child Master PIN! कृपया सही PIN दर्ज करें',
            'Incorrect Child Master PIN! Please enter valid PIN'
          );
        }
        return;
      }

      if (selectedChildMasterId) {
        const targetSub = subMasters.find(
          (s) =>
            s.id === selectedChildMasterId &&
            s.status === 'active' &&
            !s.designatedEmail
        );
        if (!targetSub) {
          showToast(
            'चयनित Child Master उपलब्ध नहीं है',
            'Selected Child Master account is unavailable'
          );
          return;
        }
        if (trimmedPin !== targetSub.childPin) {
          showToast(
            'गलत Child Master PIN! कृपया सही PIN दर्ज करें',
            'Incorrect Child Master PIN! Please enter valid PIN'
          );
          return;
        }
        if (activeScopeRef.current !== targetSub.id) {
          const switched = await switchToChildWorkspace(targetSub);
          if (!switched) return;
        }
        setState((prev) => ({ ...prev, isMasterAuthenticated: true }));
        setCurrentPage('master');
        showToast(
          `Child Master "${targetSub.name}" पोर्टल खुल गया है`,
          `Child Master Portal Unlocked (${targetSub.name})`
        );
        return;
      }

      if (trimmedPin !== MASTER_PIN) {
        showToast(
          'गलत Master PIN! कृपया सही PIN दर्ज करें',
          'Incorrect Master PIN! Please enter valid PIN'
        );
        return;
      }

      if (isChildMasterMode && !activeChildMaster?.isEmailIsolated) {
        await exitChildWorkspace();
      }
      setState((prev) => ({ ...prev, isMasterAuthenticated: true }));
      setCurrentPage('master');
      showToast('Master Dashboard खुल गया है', 'Master Dashboard Unlocked');
    },
    [
      activeChildMaster,
      subMasters,
      isChildMasterMode,
      switchToChildWorkspace,
      exitChildWorkspace,
      showToast,
    ]
  );

  const handleOpenChildWorkspaceFromMaster = useCallback(
    async (child: SubMasterAccount) => {
      const switched = await switchToChildWorkspace(child);
      if (!switched) return;
      setState((prev) => ({ ...prev, isMasterAuthenticated: true }));
      setCurrentPage('master');
      showToast(
        `Child Workspace सक्रिय: ${child.name}`,
        `Switched to isolated Child Workspace: ${child.name}`
      );
    },
    [switchToChildWorkspace, showToast]
  );

  const handleExitChildMaster = useCallback(async () => {
    if (activeChildMaster?.isEmailIsolated) {
      setState((prev) => ({
        ...prev,
        isMasterAuthenticated: false,
        isLeaderAuthenticated: false,
      }));
      setCurrentPage('home');
      return;
    }
    await exitChildWorkspace();
    setState((prev) => ({
      ...prev,
      isMasterAuthenticated: false,
      isLeaderAuthenticated: false,
    }));
    setCurrentPage('home');
    showToast(
      'Parent Master स्पेस पर वापस आ गए',
      'Returned to Parent Master workspace'
    );
  }, [activeChildMaster, exitChildWorkspace, showToast]);

  const handleLockMaster = useCallback(() => {
    setState((prev) => ({ ...prev, isMasterAuthenticated: false }));
    setCurrentPage('home');
    showToast('Master Portal लॉक हो गया', 'Master Portal Locked');
  }, [showToast]);

  const handleDeleteChildMasterWithConfirm = useCallback(
    (childId: string) => {
      const target = subMasters.find((s) => s.id === childId);
      if (!target) return;
      const isHi = stateRef.current.lang === 'hi';
      setConfirmDialog({
        isOpen: true,
        title: isHi ? 'Child Master हटाएं?' : 'Remove Child Master?',
        description: isHi
          ? `क्या आप "${target.name}" का Child Master रजिस्ट्रेशन हटाना चाहते हैं? इससे वे इस अकाउंट को एक्सेस नहीं कर पाएंगे।`
          : `Remove Child Master registration for "${target.name}"? This immediately revokes their registry access.`,
        confirmLabel: isHi ? 'हाँ, हटाएं' : 'Yes, Remove',
        cancelLabel: isHi ? 'रद्द करें' : 'Cancel',
        onConfirm: () => {
          void removeChildMaster(childId);
        },
      });
    },
    [subMasters, removeChildMaster]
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
        activeMember: cleanName,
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
      const nextLeaders = latest.leaders.filter((l) => l !== leaderName);
      const nextPins = { ...latest.leaderPins };
      delete nextPins[leaderName];
      const nextLeaderMembers = { ...(latest.leaderMembers || {}) };
      delete nextLeaderMembers[leaderName];
      const nextActive =
        latest.activeLeader === leaderName
          ? nextLeaders[0] || ''
          : latest.activeLeader;
      const nextActiveMembers = nextActive
        ? nextLeaderMembers[nextActive] || [nextActive]
        : [];
      const nextActiveMember =
        nextActive && nextActiveMembers.includes(latest.activeMember || '')
          ? latest.activeMember
          : nextActiveMembers[0] || '';
      const nextState: AppState = {
        ...latest,
        leaders: nextLeaders,
        leaderPins: nextPins,
        leaderMembers: nextLeaderMembers,
        activeLeader: nextActive,
        activeMember: nextActiveMember,
        isLeaderAuthenticated: nextLeaders.length > 0 ? latest.isLeaderAuthenticated : false,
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

  const handleClearAllLeaders = useCallback(() => {
    const latest = stateRef.current;
    if (!latest.isMasterAuthenticated) {
      showToast(
        'केवल Master Admin ही लीडर हटा सकते हैं',
        'Only Master Admin can clear leaders'
      );
      return;
    }
    const isHi = latest.lang === 'hi';
    setConfirmDialog({
      isOpen: true,
      title: isHi ? 'सभी लीडर नाम हटाएं?' : 'Clear All Leader Names?',
      description: isHi
        ? 'यह लीडर सूची, लीडर PIN और टीम सदस्य सूची को साफ़ कर देगा। बाद में आप ऊपर से नए लीडर जोड़ सकते हैं।'
        : 'This will clear all leader names, leader PINs, and team member lists. You can add new leaders anytime.',
      confirmLabel: isHi ? 'हाँ, सभी हटाएं' : 'Yes, Clear All',
      cancelLabel: isHi ? 'रद्द करें' : 'Cancel',
      onConfirm: () => {
        const cur = stateRef.current;
        const nextState: AppState = {
          ...cur,
          leaders: [],
          leaderPins: {},
          leaderMembers: {},
          activeLeader: '',
          activeMember: '',
          isLeaderAuthenticated: false,
        };
        setState(nextState);
        void syncWorkspaceConfigNow(nextState);
        showToast(
          'सभी लीडर नाम साफ़ कर दिए गए',
          'All leader names cleared'
        );
      },
    });
  }, [showToast, syncWorkspaceConfigNow]);

  const handleLeaderLogin = useCallback(
    (leader: string, pin: string) => {
      if (!leader.trim()) return;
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
      state.activeLeader
        ? state.leaderMembers?.[state.activeLeader] &&
          state.leaderMembers[state.activeLeader].length > 0
          ? state.leaderMembers[state.activeLeader]
          : [state.activeLeader]
        : [],
    [state.leaderMembers, state.activeLeader]
  );

  const activeMember = useMemo(
    () =>
      state.activeMember && activeLeaderMembers.includes(state.activeMember)
        ? state.activeMember
        : activeLeaderMembers[0] || '',
    [state.activeMember, activeLeaderMembers]
  );

  const handleSelectMember = useCallback((memberName: string) => {
    setState((prev) => ({ ...prev, activeMember: memberName }));
  }, []);

  const handleAddTeamMember = useCallback(
    (memberName: string) => {
      const clean = memberName.trim();
      const latest = stateRef.current;
      if (!clean || !latest.activeLeader) return;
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
            nextRecords[item.name] = createEmptyTraineeRecord(baseTime);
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
          nextRecords[item.name] = createEmptyTraineeRecord(nowMs);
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
        const nextRec: TraineeRecord =
          latest.trainingRecords[item.name] ||
          createEmptyTraineeRecord(Date.now());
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
        nextRecords[item.name] = createEmptyTraineeRecord(nowMs);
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
      setState((prev) => ({
        ...prev,
        prospects: prev.prospects.filter((p) => p.id !== prospectId),
      }));
      void deleteProspectWithGuard(prospectId);
      showToast('प्रॉस्पेक्ट हटा दिया गया', 'Prospect removed');
    },
    [deleteProspectWithGuard, showToast]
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
      setState((prev) => ({
        ...prev,
        dailyLogs: prev.dailyLogs.filter((l) => l.id !== logId),
      }));
      void deleteDailyLogWithGuard(logId);
      showToast('दैनिक डेटा हटा दिया गया', 'Daily log deleted');
    },
    [deleteDailyLogWithGuard, showToast]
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
        } else {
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
    [saveMemberAttendanceNow, showToast]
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
      state.trainingRecords[activeTrainee]
        ? normalizeTraineeRecord(state.trainingRecords[activeTrainee])
        : createEmptyTraineeRecord(),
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

      const existingRec = latest.trainingRecords[cleanName]
        ? normalizeTraineeRecord(latest.trainingRecords[cleanName])
        : createEmptyTraineeRecord(Date.now());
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
      const rec = normalizeTraineeRecord(
        stateRef.current.trainingRecords[activeTrainee]
      );
      const nextTrainerNames = { ...(rec.trainerNames || {}), [modId]: trainer };
      let nextHistory = rec.trainingHistory || [];
      if (!isHistoricalTrainingModule(modId)) {
        const title = getTrainerModuleTitle(modId);
        nextHistory = nextHistory.map((h) =>
          h.trainingName === title || h.trainingName === modId
            ? { ...h, trainerName: trainer.trim() }
            : h
        );
      }
      const nextRec: TraineeRecord = {
        ...rec,
        trainerNames: nextTrainerNames,
        trainingHistory: nextHistory,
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

  const handleLogEsbiCompletion = useCallback(
    (modId: string) => {
      if (!activeTrainee) return;
      const rec = normalizeTraineeRecord(
        stateRef.current.trainingRecords[activeTrainee]
      );
      const trainingName = getTrainerModuleTitle(modId);
      const completedAt = formatLocalDateTimeWithSeconds();
      const date = getLocalDateKey();
      const trainerName = (rec.trainerNames?.[modId] || '').trim();
      const nextHistory = [
        ...(rec.trainingHistory || []),
        {
          trainingName,
          completedAt,
          date,
          ...(trainerName ? { trainerName } : {}),
        },
      ].slice(-200);
      const countForModule = nextHistory.filter(
        (h) => h.trainingName === trainingName || h.trainingName === modId
      ).length;
      const nextRec: TraineeRecord = {
        ...rec,
        trainingHistory: nextHistory,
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
        `${trainingName} पूर्ण लॉग हुआ (${countForModule}x) · ${completedAt}${trainerName ? ` · ट्रेनर: ${trainerName}` : ''}`,
        `${trainingName} logged (${countForModule}x) · ${completedAt}${trainerName ? ` · Trainer: ${trainerName}` : ''}`
      );
    },
    [activeTrainee, scheduleTrainingSync, showToast]
  );

  const handleUpdateTrainingHistoryEntry = useCallback(
    (historyIndex: number, updates: { trainerName: string; date: string }) => {
      if (!activeTrainee) return;
      const rec = normalizeTraineeRecord(
        stateRef.current.trainingRecords[activeTrainee]
      );
      const currentHistory = rec.trainingHistory || [];
      if (historyIndex < 0 || historyIndex >= currentHistory.length) return;
      const target = currentHistory[historyIndex];
      const cleanDate = updates.date.trim() || target.date || getLocalDateKey();
      const cleanTrainer = updates.trainerName.trim();
      const timeSuffix =
        target.completedAt && target.completedAt.length > 10
          ? target.completedAt.slice(10)
          : '';
      const nextCompletedAt =
        /^\d{4}-\d{2}-\d{2}$/.test(cleanDate) && target.completedAt
          ? `${cleanDate}${timeSuffix}`
          : cleanDate || target.completedAt;

      const nextHistory = currentHistory.map((item, idx) =>
        idx === historyIndex
          ? {
              ...item,
              date: cleanDate,
              completedAt: nextCompletedAt,
              trainerName: cleanTrainer,
            }
          : item
      );
      const nextRec: TraineeRecord = {
        ...rec,
        trainingHistory: nextHistory,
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
        `${target.trainingName} सत्र अपडेट हो गया`,
        `Updated ${target.trainingName} session`
      );
    },
    [activeTrainee, scheduleTrainingSync, showToast]
  );

  const handleRemoveTrainingHistoryEntry = useCallback(
    (historyIndex: number) => {
      if (!activeTrainee) return;
      const rec = normalizeTraineeRecord(
        stateRef.current.trainingRecords[activeTrainee]
      );
      const currentHistory = rec.trainingHistory || [];
      if (historyIndex < 0 || historyIndex >= currentHistory.length) return;
      const removed = currentHistory[historyIndex];
      const nextHistory = currentHistory.filter((_, idx) => idx !== historyIndex);
      const nextRec: TraineeRecord = {
        ...rec,
        trainingHistory: nextHistory,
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
        `${removed.trainingName} की एंट्री हटाई गई`,
        `Removed ${removed.trainingName} completion entry`
      );
    },
    [activeTrainee, scheduleTrainingSync, showToast]
  );

  const handleToggleSingleModule = useCallback(
    (modId: string, done: boolean) => {
      if (!activeTrainee) return;
      const rec = normalizeTraineeRecord(
        stateRef.current.trainingRecords[activeTrainee]
      );
      const trainingName = getTrainerModuleTitle(modId);
      const filteredHistory = (rec.trainingHistory || []).filter(
        (h) => h.trainingName !== trainingName && h.trainingName !== modId
      );
      const trainerName = (rec.trainerNames?.[modId] || '').trim();
      const nextHistory = done
        ? [
            ...filteredHistory,
            {
              trainingName,
              completedAt: formatLocalDateTimeWithSeconds(),
              date: getLocalDateKey(),
              ...(trainerName ? { trainerName } : {}),
            },
          ].slice(-200)
        : filteredHistory;
      const nextRec: TraineeRecord = {
        ...rec,
        trainingHistory: nextHistory,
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
      const rec = normalizeTraineeRecord(
        stateRef.current.trainingRecords[activeTrainee]
      );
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
      const rec = normalizeTraineeRecord(
        stateRef.current.trainingRecords[activeTrainee]
      );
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
        {isChildMasterMode && activeChildMaster && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-300 bg-indigo-50/90 px-4 py-2.5 text-xs text-indigo-950">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-md bg-indigo-700 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
                Child Master Mode
              </span>
              <span className="font-bold text-indigo-950">
                {activeChildMaster.name}
              </span>
              <span className="text-indigo-800">
                {state.lang === 'hi'
                  ? '· पूर्णतः अलग (Siloed) वर्कस्पेस — Parent डेटा से Zero Cross-Access'
                  : '· Isolated Siloed Workspace — Zero Cross-Access with Parent'}
              </span>
            </div>
            {!activeChildMaster.isEmailIsolated && (
              <button
                type="button"
                onClick={() => void handleExitChildMaster()}
                className="rounded-lg border border-indigo-300 bg-white px-3 py-1 text-[11px] font-semibold text-indigo-900 hover:bg-indigo-100"
              >
                {state.lang === 'hi'
                  ? 'Parent पर वापस जाएं'
                  : 'Exit Child Master'}
              </button>
            )}
          </div>
        )}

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

        {isVerifiedUser && !isEmailApproved && (
          <div
            className={`mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
              emailApprovalStatus === 'rejected'
                ? 'border-rose-300 bg-rose-50 text-rose-950'
                : 'border-amber-400 bg-amber-100/90 text-amber-950'
            }`}
          >
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold uppercase ${
                    emailApprovalStatus === 'rejected'
                      ? 'bg-rose-600 text-white'
                      : 'bg-amber-400 text-stone-950'
                  }`}
                >
                  {emailApprovalStatus === 'rejected'
                    ? state.lang === 'hi'
                      ? 'स्वीकृत नहीं'
                      : 'NOT APPROVED'
                    : state.lang === 'hi'
                      ? 'स्वीकृति लंबित'
                      : 'PENDING APPROVAL'}
                </span>
                <span className="font-bold">
                  {user?.email}
                </span>
              </div>
              <p className="text-stone-800">
                {emailApprovalStatus === 'rejected'
                  ? state.lang === 'hi'
                    ? 'इस ईमेल का क्लाउड एक्सेस Master Leader द्वारा अस्वीकृत/रद्द किया गया है। Firestore सिंक पूरी तरह बंद है।'
                    : 'Cloud access for this email is rejected/revoked by Master Leader. Firestore sync is strictly disabled.'
                  : state.lang === 'hi'
                    ? 'आपका Google लॉगिन Pending अवस्था में है। जब तक Master Leader इसे स्वीकृत नहीं करते, Firestore सिंक पूरी तरह बंद रहेगा।'
                    : 'Your Google account is in Pending state. Firestore sync remains strictly disabled until approved by the Master Leader.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleGoogleLogout()}
              className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-stone-800 hover:bg-amber-50 whitespace-nowrap"
            >
              {state.lang === 'hi' ? 'साइन आउट' : 'Sign Out'}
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
            emailApprovalStatus={emailApprovalStatus}
            isMasterEmailAdmin={isMasterEmailAdmin}
            pendingApprovalCount={pendingApprovalCount}
            workspaceId={workspaceCtx?.workspaceId || activeChildMaster?.id}
            isLoggingIn={isLoggingIn}
            subMasters={subMasters}
            activeChildMaster={activeChildMaster}
            onMasterLogin={(pin, selectedChildMasterId) =>
              void handleMasterLogin(pin, selectedChildMasterId)
            }
            onLeaderLogin={handleLeaderLogin}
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
            isChildMasterMode={isChildMasterMode}
            activeChildMasterName={activeChildMaster?.name || ''}
            isEmailIsolatedChild={Boolean(activeChildMaster?.isEmailIsolated)}
            subMasters={subMasters}
            isCloudSignedIn={isVerifiedUser}
            isMasterEmailAdmin={isMasterEmailAdmin}
            userEmail={user?.email}
            emailApprovals={emailApprovals}
            onApproveEmail={approveEmailAddress}
            onRejectEmail={rejectEmailAddress}
            onDeleteEmailApproval={(emailKey) =>
              void deleteEmailApproval(emailKey)
            }
            onSignInMasterGoogle={() => void handleFirebaseSignIn()}
            onOpenLeader={handleOpenLeaderFromMaster}
            onOpenTraining={() => handleOpenTrainingWithTrainee()}
            onOpenDrive={() => setIsDriveOpen(true)}
            onSyncToSheet={handleSyncToSheet}
            onPullFromSheet={() => void handlePullFromSheet()}
            onToast={showToast}
            onAddLeader={handleAddLeader}
            onDeleteLeader={handleDeleteLeader}
            onClearAllLeaders={handleClearAllLeaders}
            onRegisterChildMaster={registerChildMaster}
            onToggleChildMasterStatus={(childId) =>
              void toggleChildMasterStatus(childId)
            }
            onDeleteChildMaster={handleDeleteChildMasterWithConfirm}
            onSwitchToChildWorkspace={(child) =>
              void handleOpenChildWorkspaceFromMaster(child)
            }
            onExitChildWorkspace={() => void handleExitChildMaster()}
            onLockMaster={handleLockMaster}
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
            leaders={state.leaders}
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
            onLogEsbiCompletion={handleLogEsbiCompletion}
            onUpdateTrainingHistoryEntry={handleUpdateTrainingHistoryEntry}
            onRemoveTrainingHistoryEntry={handleRemoveTrainingHistoryEntry}
            onToggleSingleModule={handleToggleSingleModule}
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
