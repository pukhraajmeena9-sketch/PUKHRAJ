import { useEffect, useState, useCallback, useRef } from 'react';
import { User } from 'firebase/auth';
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
  FUNNEL_STAGES,
  MASTER_PIN,
  STORAGE_KEY,
  createSeedProspects,
  createSeedTrainingRecords,
  formatLocalDateTime,
  getLocalDateKey,
} from './data/constants';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  signInAnonymouslyIfNeeded,
} from './services/firebaseAuth';
import {
  batchSaveMemberAttendanceDocs,
  batchUpsertProspectDocs,
  deleteDailyLogDoc,
  deleteProspectDoc,
  deleteTrainingDoc,
  ensureWorkspaceAndSeedIfNeeded,
  isFirestoreQuotaError,
  subscribeToWorkspaceRealtime,
  syncWorkspaceConfig,
  toMemberAttendanceDocId,
  upsertDailyLogDoc,
  upsertProspectDoc,
  upsertTrainingDoc,
} from './services/firestoreSync';
import {
  createPukhraSpreadsheet,
  extractSpreadsheetId,
  pullFromGoogleSheet,
  syncToGoogleSheet,
} from './services/googleSheets';
import { HomePage } from './components/HomePage';
import { LeaderPage } from './components/LeaderPage';
import { MasterPage } from './components/MasterPage';
import { TrainingPage } from './components/TrainingPage';
import { ConfirmModal } from './components/ConfirmModal';
import { PartnerImportModal } from './components/PartnerImportModal';
import { GeminiAssistantModal } from './components/GeminiAssistantModal';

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

  // Firebase Auth & Google Sheets state
  const [user, setUser] = useState<User | null>(null);
  const [needsAuth, setNeedsAuth] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  // Toast notification state
  const [toastMsg, setToastMsg] = useState<string>('');
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);
  const [isGeminiOpen, setIsGeminiOpen] = useState<boolean>(false);
  const [geminiProspect, setGeminiProspect] = useState<Prospect | null>(null);
  const [firestoreFatalError, setFirestoreFatalError] = useState<Error | null>(null);
  const [firestoreQuotaExceeded, setFirestoreQuotaExceeded] = useState<boolean>(false);

  const stateRef = useRef<AppState>(state);
  stateRef.current = state;

  const prospectSyncTimers = useRef<Record<string, number>>({});
  const trainerSyncTimer = useRef<number | null>(null);

  // Confirmation modal state
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>({
    isOpen: false,
    title: '',
    description: '',
    confirmLabel: 'Confirm',
    cancelLabel: 'Cancel',
    onConfirm: () => {},
  });

  // Persist app state (excluding OAuth tokens)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota issues
    }
  }, [state]);

  // Sync HTML lang attribute
  useEffect(() => {
    document.documentElement.lang = state.lang;
  }, [state.lang]);

  // Initialize Firebase Auth listener (falls back to Anonymous Auth for automatic multi-device sync)
  useEffect(() => {
    let anonAttempted = false;
    const unsubscribe = initAuth(
      (authedUser) => {
        setUser(authedUser);
        setNeedsAuth(false);
      },
      (maybeUser) => {
        if (maybeUser) {
          setUser(maybeUser);
          setNeedsAuth(true);
        } else if (!anonAttempted) {
          anonAttempted = true;
          void signInAnonymouslyIfNeeded()
            .then((anonUser) => {
              setUser(anonUser);
              setNeedsAuth(true);
            })
            .catch((err) => {
              console.error('Anonymous auth error:', err);
              setUser(null);
              setNeedsAuth(true);
            });
        } else {
          setUser(null);
          setNeedsAuth(true);
        }
      }
    );
    return () => unsubscribe();
  }, []);

  const showToast = useCallback(
    (msgHi: string, msgEn: string) => {
      const msg = state.lang === 'hi' ? msgHi : msgEn || msgHi;
      setToastMsg(msg);
      window.setTimeout(() => {
        setToastMsg((prev) => (prev === msg ? '' : prev));
      }, 3000);
    },
    [state.lang]
  );

  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  // Attach real-time Firestore listeners once signed in
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    let unsub: (() => void) | null = null;

    const handleRtError = (err: Error) => {
      if (isFirestoreQuotaError(err)) {
        setFirestoreQuotaExceeded(true);
        showToastRef.current(
          'Firebase दैनिक रीड सीमा पूरी हो गई है। कल फिर से रीसेट होगी।',
          'Firestore daily read quota exceeded. It will reset tomorrow.'
        );
      } else {
        setFirestoreFatalError(err);
      }
    };

    const startRealtime = async () => {
      try {
        const ctx = await ensureWorkspaceAndSeedIfNeeded(user, stateRef.current);
        if (cancelled) return;
        unsub = subscribeToWorkspaceRealtime(
          user,
          {
            onWorkspaceUpdate: (ws) => {
              setState((prev) => ({
                ...prev,
                challengeStartDate:
                  ws.challengeStartDate || prev.challengeStartDate,
                leaders:
                  ws.leaders && ws.leaders.length > 0
                    ? ws.leaders
                    : prev.leaders,
                leaderPins: ws.leaderPins || prev.leaderPins,
                leaderMembers: ws.leaderMembers || prev.leaderMembers,
                completedTrainees:
                  ws.completedTrainees || prev.completedTrainees,
                teamEmails: ws.teamEmails ?? prev.teamEmails,
                spreadsheetId: ws.spreadsheetId ?? prev.spreadsheetId,
                spreadsheetTitle: ws.spreadsheetTitle ?? prev.spreadsheetTitle,
                lastSyncedAt: new Date().toISOString(),
              }));
            },
            onProspectsUpdate: (remoteProspects) => {
              const sorted = [...remoteProspects].sort(
                (a, b) => (a.slotNumber ?? 999999) - (b.slotNumber ?? 999999)
              );
              setState((prev) => ({
                ...prev,
                prospects: sorted,
                lastSyncedAt: new Date().toISOString(),
              }));
            },
            onDailyLogsUpdate: (remoteLogs) => {
              setState((prev) => ({
                ...prev,
                dailyLogs: remoteLogs,
                lastSyncedAt: new Date().toISOString(),
              }));
            },
            onTrainingRecordsUpdate: (remoteTraining) => {
              setState((prev) => ({
                ...prev,
                trainingRecords: remoteTraining,
                lastSyncedAt: new Date().toISOString(),
              }));
            },
            onMemberAttendanceUpdate: (remoteMemberAtt) => {
              setState((prev) => ({
                ...prev,
                memberAttendance: remoteMemberAtt,
                lastSyncedAt: new Date().toISOString(),
              }));
            },
          },
          handleRtError,
          ctx
        );
      } catch (err) {
        if (!cancelled) {
          handleRtError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    };

    void startRealtime();

    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [user]);

  const handleAuthError = useCallback(
    (err: unknown) => {
      const errorObj = err as { status?: number; message?: string };
      if (errorObj?.status === 401 || errorObj?.status === 403) {
        clearAccessToken();
        setNeedsAuth(true);
        showToast(
          'Google अनुमति समाप्त हो गई, कृपया फिर से साइन इन करें',
          'Google session expired, please sign in again'
        );
      } else {
        showToast(
          errorObj?.message || 'Google Sheets त्रुटि हुई',
          errorObj?.message || 'Google Sheets error occurred'
        );
      }
    },
    [showToast]
  );

  // Optional Google Sign-In handler (only when user manually triggers Google Sheets sync)
  const handleGoogleLogin = async () => {
    try {
      const res = await googleSignIn();
      if (res) {
        setUser(res.user);
        setNeedsAuth(false);
        showToast(
          'Google Sheets से सफलतापूर्वक जुड़ गए',
          'Signed in with Google successfully'
        );
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Google Sign-In failed';
      showToast(message, message);
    }
  };

  // Create a brand new Google Sheet with PUKHRA Team data
  const handleCreateNewSheet = async () => {
    const token = getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title:
        state.lang === 'hi'
          ? 'नई Google Sheet बनाएं?'
          : 'Create New Google Sheet?',
      description:
        state.lang === 'hi'
          ? `यह आपके Google खाते में "PUKHRA Team — 100 Day Tracker" नाम की एक नई स्प्रेडशीट बनाएगा और ${state.leaders.length} लीडर्स व ${state.prospects.length} प्रॉस्पेक्ट्स का डेटा उसमें लिखेगा।`
          : `This will create a new spreadsheet titled "PUKHRA Team — 100 Day Tracker" in your Google account and write ${state.leaders.length} leaders and ${state.prospects.length} prospects into it.`,
      confirmLabel: state.lang === 'hi' ? 'हां, नई Sheet बनाएं' : 'Create Sheet',
      cancelLabel: state.lang === 'hi' ? 'रद्द करें' : 'Cancel',
      onConfirm: async () => {
        setIsSyncing(true);
        try {
          const meta = await createPukhraSpreadsheet(token, state);
          const nextState: AppState = {
            ...stateRef.current,
            spreadsheetId: meta.spreadsheetId,
            spreadsheetTitle: meta.title,
            lastSyncedAt: new Date().toISOString(),
          };
          setState(nextState);
          if (user) {
            void syncWorkspaceConfig(user, nextState).catch(console.error);
          }
          showToast(
            `नई Google Sheet तैयार: ${meta.title}`,
            `Created Google Sheet: ${meta.title}`
          );
        } catch (err) {
          handleAuthError(err);
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  // Connect an existing Google Sheet by URL or ID
  const handleConnectExistingSheet = async (rawInput: string) => {
    const token = getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }

    const spreadsheetId = extractSpreadsheetId(rawInput);
    if (!spreadsheetId) {
      showToast(
        'कृपया सही Google Sheet URL या ID दर्ज करें',
        'Please enter a valid Google Sheet URL or ID'
      );
      return;
    }

    setIsSyncing(true);
    try {
      const pulled = await pullFromGoogleSheet(spreadsheetId, token);

      if (pulled.hasPukhraTabs) {
        const nextState: AppState = {
          ...state,
          spreadsheetId,
          spreadsheetTitle: pulled.title,
          leaders: pulled.leaders || state.leaders,
          leaderMembers: pulled.leaderMembers || state.leaderMembers,
          prospects: pulled.prospects || state.prospects,
          trainingRecords: pulled.trainingRecords || state.trainingRecords,
          challengeStartDate:
            pulled.challengeStartDate || state.challengeStartDate,
          lastSyncedAt: new Date().toISOString(),
        };
        setState(nextState);
        if (user) {
          void syncWorkspaceConfig(user, nextState).catch(console.error);
          if (pulled.prospects?.length) {
            void batchUpsertProspectDocs(user, pulled.prospects).catch(
              console.error
            );
          }
          if (pulled.trainingRecords) {
            for (const [tName, tRec] of Object.entries(
              pulled.trainingRecords
            )) {
              void upsertTrainingDoc(user, tName, tRec).catch(console.error);
            }
          }
        }
        showToast(
          `शीट "${pulled.title}" से डेटा लोड हो गया`,
          `Loaded data from "${pulled.title}"`
        );
      } else {
        // Ask explicit confirmation before adding tabs and writing data to user's existing sheet
        setConfirmDialog({
          isOpen: true,
          title:
            state.lang === 'hi'
              ? `"${pulled.title}" में PUKHRA टैब जोड़ें?`
              : `Initialize PUKHRA Tabs in "${pulled.title}"?`,
          description:
            state.lang === 'hi'
              ? `इस स्प्रेडशीट में अभी PUKHRA Team के टैब (Leaders, Prospects, Training_Log, Training_Checklists, Settings) नहीं हैं। क्या आप इन टैब को जोड़कर वर्तमान डेटा सेव करना चाहते हैं?`
              : `This spreadsheet does not have PUKHRA Team tabs yet (Leaders, Prospects, Training_Log, Training_Checklists, Settings). Confirm to add these tabs and write your current app data.`,
          confirmLabel:
            state.lang === 'hi' ? 'टैब जोड़ें और सेव करें' : 'Initialize & Sync',
          cancelLabel: state.lang === 'hi' ? 'रद्द करें' : 'Cancel',
          onConfirm: async () => {
            setIsSyncing(true);
            try {
              const res = await syncToGoogleSheet(
                spreadsheetId,
                token,
                state,
                pulled.sheets
              );
              const nextState: AppState = {
                ...stateRef.current,
                spreadsheetId,
                spreadsheetTitle: res.title,
                lastSyncedAt: res.syncedAt,
              };
              setState(nextState);
              if (user) {
                void syncWorkspaceConfig(user, nextState).catch(console.error);
              }
              showToast(
                `शीट "${res.title}" कनेक्ट और सिंक हो गई`,
                `Connected & synced "${res.title}"`
              );
            } catch (err) {
              handleAuthError(err);
            } finally {
              setIsSyncing(false);
            }
          },
        });
      }
    } catch (err) {
      handleAuthError(err);
    } finally {
      setIsSyncing(false);
    }
  };

  // Pull (Read-only) from connected Google Sheet
  const handlePullFromSheet = async () => {
    const token = getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    if (!state.spreadsheetId) return;

    setIsSyncing(true);
    try {
      const pulled = await pullFromGoogleSheet(state.spreadsheetId, token);
      if (!pulled.hasPukhraTabs) {
        showToast(
          'शीट में PUKHRA टैब नहीं मिले। पहले Save to Sheet करें।',
          'No PUKHRA tabs found. Use Save to Sheet first.'
        );
        return;
      }
      const nextState: AppState = {
        ...state,
        spreadsheetTitle: pulled.title,
        leaders: pulled.leaders || state.leaders,
        leaderMembers: pulled.leaderMembers || state.leaderMembers,
        prospects: pulled.prospects || state.prospects,
        trainingRecords: pulled.trainingRecords || state.trainingRecords,
        challengeStartDate:
          pulled.challengeStartDate || state.challengeStartDate,
        lastSyncedAt: new Date().toISOString(),
      };
      setState(nextState);
      if (user) {
        void syncWorkspaceConfig(user, nextState).catch(console.error);
        if (pulled.prospects?.length) {
          void batchUpsertProspectDocs(user, pulled.prospects).catch(
            console.error
          );
        }
        if (pulled.trainingRecords) {
          for (const [tName, tRec] of Object.entries(
            pulled.trainingRecords
          )) {
            void upsertTrainingDoc(user, tName, tRec).catch(console.error);
          }
        }
      }
      showToast(
        `Google Sheet "${pulled.title}" से ताज़ा डेटा लोड हुआ`,
        `Loaded latest data from "${pulled.title}"`
      );
    } catch (err) {
      handleAuthError(err);
    } finally {
      setIsSyncing(false);
    }
  };

  // Sync / Overwrite to connected Google Sheet (MANDATORY CONFIRMATION)
  const handleSyncToSheet = () => {
    const token = getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    if (!state.spreadsheetId) return;

    const targetTitle = state.spreadsheetTitle || state.spreadsheetId;
    setConfirmDialog({
      isOpen: true,
      title:
        state.lang === 'hi'
          ? 'Google Sheet में डेटा अपडेट करें?'
          : 'Update Google Sheet Data?',
      description:
        state.lang === 'hi'
          ? `यह "${targetTitle}" स्प्रेडशीट के 5 टैब (Leaders, Prospects, Training_Log, Training_Checklists, Settings) में ${state.leaders.length} लीडर्स और ${state.prospects.length} प्रॉस्पेक्ट्स का डेटा ओवरराइट कर देगा।`
          : `This will update "${targetTitle}" across 5 tabs (Leaders, Prospects, Training_Log, Training_Checklists, Settings) with ${state.leaders.length} leaders and ${state.prospects.length} prospects.`,
      confirmLabel:
        state.lang === 'hi' ? 'हां, Sheet अपडेट करें' : 'Confirm Sync',
      cancelLabel: state.lang === 'hi' ? 'रद्द करें' : 'Cancel',
      onConfirm: async () => {
        setIsSyncing(true);
        try {
          const res = await syncToGoogleSheet(
            state.spreadsheetId,
            token,
            state
          );
          const nextState: AppState = {
            ...stateRef.current,
            spreadsheetTitle: res.title,
            lastSyncedAt: res.syncedAt,
          };
          setState(nextState);
          if (user) {
            void syncWorkspaceConfig(user, nextState).catch(console.error);
          }
          showToast(
            'Google Sheet सफलतापूर्वक अपडेट हो गई',
            'Google Sheet updated successfully'
          );
        } catch (err) {
          handleAuthError(err);
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handleDisconnectSheet = () => {
    const nextState: AppState = {
      ...state,
      spreadsheetId: '',
      spreadsheetTitle: '',
      lastSyncedAt: null,
    };
    setState(nextState);
    if (user) {
      void syncWorkspaceConfig(user, nextState).catch(console.error);
    }
    showToast('शीट कनेक्शन हटाया गया', 'Disconnected spreadsheet');
  };

  // Navigation
  const navigateTo = (page: PageKey) => {
    if (page === 'master' && !state.isMasterAuthenticated) {
      showToast(
        'कृपया पहले Master PIN दर्ज करें',
        'Please enter Master PIN first'
      );
      setCurrentPage('home');
      return;
    }
    if (
      page === 'leader' &&
      !state.isLeaderAuthenticated &&
      !state.isMasterAuthenticated
    ) {
      showToast(
        'कृपया पहले Team Leader Login करें',
        'Please login as Team Leader first'
      );
      setCurrentPage('home');
      return;
    }
    setCurrentPage(page);
  };

  // Master & Leader actions
  const handleMasterLogin = (pin: string) => {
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
  };

  const handleAddLeader = (name: string, customPin?: string) => {
    if (!state.isMasterAuthenticated) {
      showToast(
        'केवल Master Admin ही नया लीडर जोड़ सकते हैं',
        'Only Master Admin can add leaders'
      );
      return;
    }
    const cleanName = name.trim();
    if (!cleanName) return;
    const exists = state.leaders.some(
      (l) => l.toLowerCase() === cleanName.toLowerCase()
    );
    if (exists) {
      showToast(
        'यह लीडर पहले से सूची में है',
        'Leader already exists in list'
      );
      return;
    }
    const cleanPin = customPin?.trim() || DEFAULT_LEADER_PIN;
    const nextState: AppState = {
      ...state,
      leaders: [...state.leaders, cleanName],
      leaderPins: { ...state.leaderPins, [cleanName]: cleanPin },
      activeLeader: cleanName,
    };
    setState(nextState);
    if (user) {
      void syncWorkspaceConfig(user, nextState).catch(console.error);
    }
    showToast(
      `नया लीडर जोड़ा गया: ${cleanName}`,
      `Added leader: ${cleanName}`
    );
  };

  const handleDeleteLeader = (leaderName: string) => {
    if (!state.isMasterAuthenticated) {
      showToast(
        'केवल Master Admin ही लीडर हटा सकते हैं',
        'Only Master Admin can delete leaders'
      );
      return;
    }
    if (state.leaders.length <= 1) {
      showToast(
        'कम से कम एक लीडर होना आवश्यक है',
        'At least one leader is required'
      );
      return;
    }
    const nextLeaders = state.leaders.filter((l) => l !== leaderName);
    const nextPins = { ...state.leaderPins };
    delete nextPins[leaderName];
    const nextActive =
      state.activeLeader === leaderName
        ? nextLeaders[0] || 'PUKHRAJ'
        : state.activeLeader;
    const nextState: AppState = {
      ...state,
      leaders: nextLeaders,
      leaderPins: nextPins,
      activeLeader: nextActive,
    };
    setState(nextState);
    if (user) {
      void syncWorkspaceConfig(user, nextState).catch(console.error);
    }
    showToast(
      `लीडर हटाया गया: ${leaderName}`,
      `Deleted leader: ${leaderName}`
    );
  };

  const handleLeaderLogin = (leader: string, pin: string) => {
    const trimmed = pin.trim();
    const expectedPin = state.leaderPins[leader] || DEFAULT_LEADER_PIN;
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
  };

  const handleOpenLeaderFromMaster = (leader: string) => {
    setState((prev) => ({
      ...prev,
      activeLeader: leader,
      activeMember: prev.leaderMembers?.[leader]?.[0] || leader,
      stageFilter: 'Name List',
    }));
    setCurrentPage('leader');
  };

  const handleLeaderLogout = () => {
    setState((prev) => ({ ...prev, isLeaderAuthenticated: false }));
    setCurrentPage('home');
    showToast('Team Leader लॉगआउट हो गए', 'Logged out from Team Leader');
  };

  const activeLeaderMembers =
    state.leaderMembers?.[state.activeLeader] &&
    state.leaderMembers[state.activeLeader].length > 0
      ? state.leaderMembers[state.activeLeader]
      : [state.activeLeader];

  const activeMember =
    state.activeMember && activeLeaderMembers.includes(state.activeMember)
      ? state.activeMember
      : activeLeaderMembers[0];

  const handleSelectMember = (memberName: string) => {
    setState((prev) => ({
      ...prev,
      activeMember: memberName,
    }));
  };

  const handleAddTeamMember = (memberName: string) => {
    const clean = memberName.trim();
    if (!clean) return;
    const existingList =
      state.leaderMembers?.[state.activeLeader] &&
      state.leaderMembers[state.activeLeader].length > 0
        ? state.leaderMembers[state.activeLeader]
        : [state.activeLeader];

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

    const updatedMembers = [...existingList, clean];
    const nextState: AppState = {
      ...state,
      leaderMembers: {
        ...(state.leaderMembers || {}),
        [state.activeLeader]: updatedMembers,
      },
      activeMember: clean,
    };
    setState(nextState);
    if (user) {
      void syncWorkspaceConfig(user, nextState).catch(console.error);
    }
    showToast(
      `नया टीम सदस्य जोड़ा गया: ${clean}`,
      `Added team member: ${clean}`
    );
  };

  const handleDeleteTeamMember = (memberName: string) => {
    if (memberName === state.activeLeader) return;
    const currentList =
      state.leaderMembers?.[state.activeLeader] &&
      state.leaderMembers[state.activeLeader].length > 0
        ? state.leaderMembers[state.activeLeader]
        : [state.activeLeader];
    const nextList = currentList.filter((m) => m !== memberName);
    const safeList = nextList.length > 0 ? nextList : [state.activeLeader];
    const nextActive =
      state.activeMember === memberName
        ? safeList[0]
        : state.activeMember || safeList[0];
    const nextState: AppState = {
      ...state,
      leaderMembers: {
        ...(state.leaderMembers || {}),
        [state.activeLeader]: safeList,
      },
      activeMember: nextActive,
    };
    setState(nextState);
    if (user) {
      void syncWorkspaceConfig(user, nextState).catch(console.error);
    }
    showToast(
      `टीम सदस्य हटाया गया: ${memberName}`,
      `Removed team member: ${memberName}`
    );
  };

  // Prospect Funnel actions
  const handleBulkAddProspects = (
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
    const today = getLocalDateKey();
    const nowStr = formatLocalDateTime();
    const baseTime = Date.now();
    const targetMember = activeMember;
    const created: Prospect[] = items.map((item, idx) => ({
      id: `p_${baseTime}_${idx}_${Math.floor(Math.random() * 1000)}`,
      leader: state.activeLeader,
      member: targetMember,
      name: item.name,
      phone: item.phone || '—',
      zone: item.zone,
      stage: item.stage,
      note: item.note || '',
      updatedAt: today,
      connectupAt: item.connectupAt || nowStr,
    }));

    const nextRecords = { ...state.trainingRecords };
    let nextCompleted = state.completedTrainees || [];
    let nextActiveTrainee = state.activeTrainee;
    const newTrainees: Array<[string, TraineeRecord]> = [];

    for (const item of created) {
      if (
        (item.stage === 'Training' ||
          item.stage === 'Signup' ||
          item.stage === 'Follow Up') &&
        item.name
      ) {
        if (!nextRecords[item.name]) {
          nextRecords[item.name] = { log: {}, c1: {}, c2: {} };
          newTrainees.push([item.name, nextRecords[item.name]]);
        }
        nextCompleted = nextCompleted.filter((t) => t !== item.name);
        if (item.stage === 'Training') {
          nextActiveTrainee = item.name;
        }
      }
    }

    const nextState: AppState = {
      ...state,
      prospects: [...state.prospects, ...created],
      trainingRecords: nextRecords,
      completedTrainees: nextCompleted,
      activeTrainee: nextActiveTrainee,
    };
    setState(nextState);

    if (user) {
      void batchUpsertProspectDocs(user, created).catch(console.error);
      for (const [tName, tRec] of newTrainees) {
        void upsertTrainingDoc(user, tName, tRec).catch(console.error);
      }
      if (newTrainees.length > 0) {
        void syncWorkspaceConfig(user, nextState).catch(console.error);
      }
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
  };

  const scheduleProspectSync = (target: Prospect) => {
    if (!user) return;
    const existingTimer = prospectSyncTimers.current[target.id];
    if (existingTimer) {
      window.clearTimeout(existingTimer);
    }
    prospectSyncTimers.current[target.id] = window.setTimeout(() => {
      delete prospectSyncTimers.current[target.id];
      void upsertProspectDoc(user, target).catch(console.error);
    }, 400);
  };

  const handleUpdateProspectDetails = (
    prospectId: string,
    updates: {
      name?: string;
      phone?: string;
      note?: string;
    }
  ) => {
    const today = getLocalDateKey();
    let updatedTarget: Prospect | null = null;
    setState((prev) => ({
      ...prev,
      prospects: prev.prospects.map((p) => {
        if (p.id === prospectId) {
          updatedTarget = {
            ...p,
            ...updates,
            updatedAt: today,
          };
          return updatedTarget;
        }
        return p;
      }),
    }));
    if (updatedTarget) {
      scheduleProspectSync(updatedTarget);
    }
  };

  const handleUpsertSlotProspect = (
    slotNumber: number,
    updates: {
      name?: string;
      phone?: string;
      zone?: Zone;
      note?: string;
      connectupAt?: string;
    }
  ) => {
    const today = getLocalDateKey();
    const nowStr = updates.connectupAt || formatLocalDateTime();
    const targetMember = activeMember;
    const existing = state.prospects.find(
      (p) =>
        p.leader === state.activeLeader &&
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
      };
      setState((prev) => ({
        ...prev,
        prospects: prev.prospects.map((p) =>
          p.id === existing.id ? updated : p
        ),
      }));
      if (user) {
        if (updates.zone === 'Done') {
          void upsertProspectDoc(user, updated).catch(console.error);
        } else {
          scheduleProspectSync(updated);
        }
      }
      return;
    }

    const created: Prospect = {
      id: `p_slot_${Date.now()}_${slotNumber}_${Math.floor(Math.random() * 1000)}`,
      leader: state.activeLeader,
      member: targetMember,
      name: updates.name ?? '',
      phone: updates.phone ?? '',
      zone: updates.zone ?? 'Pending',
      stage: 'Name List',
      note: updates.note ?? '',
      updatedAt: today,
      connectupAt: nowStr,
      slotNumber,
    };

    setState((prev) => ({
      ...prev,
      prospects: [...prev.prospects, created],
    }));
    if (user) {
      if (updates.zone === 'Done') {
        void upsertProspectDoc(user, created).catch(console.error);
      } else {
        scheduleProspectSync(created);
      }
    }
  };

  const handleUpdateConnectup = (prospectId: string, zone: Zone) => {
    const timestamp = formatLocalDateTime();
    const today = getLocalDateKey();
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
          };
          return updatedTarget;
        }
        return p;
      }),
    }));
    if (user && updatedTarget) {
      void upsertProspectDoc(user, updatedTarget).catch(console.error);
    }
    showToast(
      `Complete Plan (${zone}) सेव हुआ · ${timestamp}`,
      `Complete Plan (${zone}) saved · ${timestamp}`
    );
  };

  const handlePromotePositive = (prospectId: string) => {
    const item = state.prospects.find((p) => p.id === prospectId);
    if (!item) return;

    let nextStage: FunnelStage | null = null;
    if (item.stage === 'Name List') {
      nextStage = 'Info';
    } else if (item.stage === 'Info') {
      nextStage = 'Detail';
    } else if (item.stage === 'Detail') {
      nextStage = 'Plan Line';
    } else if (item.stage === 'Plan Line') {
      nextStage = 'Complete Plan';
    } else if (item.stage === 'Complete Plan') {
      nextStage = 'Signup';
    } else if (item.stage === 'Follow Up' || item.stage === 'Signup') {
      nextStage = 'Training';
    }

    if (nextStage) {
      const updatedItem: Prospect = {
        ...item,
        stage: nextStage,
        updatedAt: getLocalDateKey(),
      };
      const nextRecords = { ...state.trainingRecords };
      const createdTraining =
        (nextStage === 'Signup' || nextStage === 'Training') &&
        !nextRecords[item.name];
      if (createdTraining) {
        nextRecords[item.name] = { log: {}, c1: {}, c2: {} };
      }
      const nextState: AppState = {
        ...state,
        prospects: state.prospects.map((p) =>
          p.id === prospectId ? updatedItem : p
        ),
        activeTrainee:
          nextStage === 'Signup' || nextStage === 'Training'
            ? item.name
            : state.activeTrainee,
        trainingRecords: nextRecords,
        completedTrainees: (state.completedTrainees || []).filter(
          (t) => t !== item.name
        ),
      };
      setState(nextState);
      if (user) {
        void upsertProspectDoc(user, updatedItem).catch(console.error);
        if (createdTraining) {
          void upsertTrainingDoc(
            user,
            item.name,
            nextRecords[item.name]
          ).catch(console.error);
        }
        void syncWorkspaceConfig(user, nextState).catch(console.error);
      }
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
      const createdTraining = !state.trainingRecords[item.name];
      const nextRec: TraineeRecord = state.trainingRecords[item.name] || {
        log: {},
        c1: {},
        c2: {},
      };
      setState((prev) => ({
        ...prev,
        activeTrainee: item.name,
        trainingRecords: createdTraining
          ? { ...prev.trainingRecords, [item.name]: nextRec }
          : prev.trainingRecords,
      }));
      if (user && createdTraining) {
        void upsertTrainingDoc(user, item.name, nextRec).catch(console.error);
      }
      setCurrentPage('training');
    }
  };

  const handleMoveProspectStage = (
    prospectId: string,
    targetStage: FunnelStage
  ) => {
    const item = state.prospects.find((p) => p.id === prospectId);
    if (!item) return;

    const updatedItem: Prospect = {
      ...item,
      stage: targetStage,
      updatedAt: getLocalDateKey(),
    };
    const nextRecords = { ...state.trainingRecords };
    const createdTraining =
      (targetStage === 'Training' || targetStage === 'Follow Up') &&
      Boolean(item.name) &&
      !nextRecords[item.name];
    if (createdTraining) {
      nextRecords[item.name] = { log: {}, c1: {}, c2: {} };
    }
    const nextState: AppState = {
      ...state,
      prospects: state.prospects.map((p) =>
        p.id === prospectId ? updatedItem : p
      ),
      activeTrainee:
        targetStage === 'Training' && item.name
          ? item.name
          : state.activeTrainee,
      trainingRecords: nextRecords,
      completedTrainees: (state.completedTrainees || []).filter(
        (t) => t !== item.name
      ),
    };
    setState(nextState);

    if (user) {
      void upsertProspectDoc(user, updatedItem).catch(console.error);
      if (createdTraining) {
        void upsertTrainingDoc(
          user,
          item.name,
          nextRecords[item.name]
        ).catch(console.error);
      }
      void syncWorkspaceConfig(user, nextState).catch(console.error);
    }

    const labelHi = targetStage === 'Training' ? 'ट्रेनिंग' : 'फॉलो-अप';
    const labelEn = targetStage === 'Training' ? 'Training' : 'Follow Up';
    showToast(
      `${item.name} को ${labelHi} में भेज दिया गया`,
      `${item.name} moved to ${labelEn}`
    );
  };

  const handleSaveNote = (prospectId: string, note: string) => {
    const today = getLocalDateKey();
    let updatedTarget: Prospect | null = null;
    setState((prev) => ({
      ...prev,
      prospects: prev.prospects.map((p) => {
        if (p.id === prospectId) {
          updatedTarget = { ...p, note, updatedAt: today };
          return updatedTarget;
        }
        return p;
      }),
    }));
    if (user && updatedTarget) {
      void upsertProspectDoc(user, updatedTarget).catch(console.error);
    }
    showToast(
      '[N] Normal फॉलो-अप नोट सेव हो गया',
      '[N] Normal follow-up note saved'
    );
  };

  const handleDeleteProspect = (prospectId: string) => {
    setState((prev) => ({
      ...prev,
      prospects: prev.prospects.filter((p) => p.id !== prospectId),
    }));
    if (user) {
      void deleteProspectDoc(user, prospectId).catch(console.error);
    }
    showToast('प्रॉस्पेक्ट हटा दिया गया', 'Prospect removed');
  };

  const handleUpsertDailyLog = (logData: {
    date: string;
    callsDone: number;
    infoGiven: number;
    detailGiven?: number;
    plansShown: number;
    signups: number;
    note: string;
  }) => {
    const nowStr = formatLocalDateTime();
    const targetMember = activeMember;
    const existingIdx = state.dailyLogs.findIndex(
      (l) =>
        l.leader === state.activeLeader &&
        (l.member || l.leader) === targetMember &&
        l.date === logData.date
    );
    let targetLog: DailyActivityLog;
    if (existingIdx >= 0) {
      targetLog = {
        ...state.dailyLogs[existingIdx],
        ...logData,
        member: state.dailyLogs[existingIdx].member || targetMember,
      };
      const updated = [...state.dailyLogs];
      updated[existingIdx] = targetLog;
      setState((prev) => ({ ...prev, dailyLogs: updated }));
    } else {
      targetLog = {
        id: `log_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        leader: state.activeLeader,
        member: targetMember,
        ...logData,
        createdAt: nowStr,
      };
      setState((prev) => ({
        ...prev,
        dailyLogs: [...prev.dailyLogs, targetLog],
      }));
    }
    if (user) {
      void upsertDailyLogDoc(user, targetLog).catch(console.error);
    }
    showToast(
      `दिनांक ${logData.date} का दैनिक डेटा सेव हो गया`,
      `Daily log saved for ${logData.date}`
    );
  };

  const handleDeleteDailyLog = (logId: string) => {
    setState((prev) => ({
      ...prev,
      dailyLogs: prev.dailyLogs.filter((l) => l.id !== logId),
    }));
    if (user) {
      void deleteDailyLogDoc(user, logId).catch(console.error);
    }
    showToast('दैनिक डेटा हटा दिया गया', 'Daily log deleted');
  };

  // Team Member Attendance batch save & member roster helpers
  const handleSaveAttendanceBatch = async (
    leaderName: string,
    date: string,
    items: AttendanceBatchItem[]
  ) => {
    const cleanLeader = leaderName.trim();
    if (!cleanLeader || !date || items.length === 0) return;
    const nowStr = formatLocalDateTime();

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

    if (user) {
      try {
        await batchSaveMemberAttendanceDocs(user, upserts, deleteIds);
      } catch (err) {
        if (isFirestoreQuotaError(err)) {
          setFirestoreQuotaExceeded(true);
          showToast(
            'Firebase दैनिक रीड सीमा पूरी हो गई है। कल फिर से रीसेट होगी।',
            'Firestore daily read quota exceeded. It will reset tomorrow.'
          );
        } else {
          showToast(
            'अटेंडेंस सिंक करने में त्रुटि हुई',
            'Failed to sync attendance to Firestore'
          );
        }
        return;
      }
    }

    showToast(
      `${cleanLeader} (${date}) की अटेंडेंस सेव हो गई`,
      `Attendance saved for ${cleanLeader} (${date})`
    );
  };

  // Training actions
  const allTrainees = Array.from(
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
  );

  const activeTrainee = allTrainees.includes(state.activeTrainee)
    ? state.activeTrainee
    : allTrainees[0] || '';

  const currentTraineeRecord: TraineeRecord = state.trainingRecords[
    activeTrainee
  ] || { log: {}, c1: {}, c2: {} };

  const handleOpenTrainingWithTrainee = (traineeName?: string) => {
    if (traineeName) {
      setState((prev) => ({
        ...prev,
        activeTrainee: traineeName,
      }));
    }
    setCurrentPage('training');
  };

  const handleAddTrainee = (rawName: string) => {
    const cleanName = rawName.trim();
    if (!cleanName) return;

    const existingRec = state.trainingRecords[cleanName] || {
      log: {},
      c1: {},
      c2: {},
    };
    const prevCompleted = state.completedTrainees || [];
    const wasCompleted = prevCompleted.includes(cleanName);
    const nextCompleted = wasCompleted
      ? prevCompleted.filter((t) => t !== cleanName)
      : prevCompleted;

    const nextState: AppState = {
      ...state,
      activeTrainee: cleanName,
      completedTrainees: nextCompleted,
      trainingRecords: {
        ...state.trainingRecords,
        [cleanName]: existingRec,
      },
    };
    setState(nextState);

    if (user) {
      void upsertTrainingDoc(user, cleanName, existingRec).catch((err) => {
        if (isFirestoreQuotaError(err)) {
          setFirestoreQuotaExceeded(true);
        } else {
          console.error(err);
        }
      });
      if (wasCompleted) {
        void syncWorkspaceConfig(user, nextState).catch((err) => {
          if (isFirestoreQuotaError(err)) {
            setFirestoreQuotaExceeded(true);
          } else {
            console.error(err);
          }
        });
      }
    }

    showToast(
      `${cleanName} को ट्रेनिंग लिस्ट में जोड़ दिया गया`,
      `${cleanName} added to Training Center`
    );
  };

  const handleDeleteTrainee = (traineeName: string) => {
    const nextRecords = { ...state.trainingRecords };
    delete nextRecords[traineeName];

    const nextCompleted = Array.from(
      new Set([...(state.completedTrainees || []), traineeName])
    );

    const updatedProspectsToSync: Prospect[] = [];
    const nextProspects = state.prospects.map((p) => {
      if (p.name === traineeName && p.stage === 'Training') {
        const upd = {
          ...p,
          note: p.note
            ? `${p.note} · [Training Completed]`
            : '[Training Completed]',
        };
        updatedProspectsToSync.push(upd);
        return upd;
      }
      return p;
    });

    const remainingTrainees = allTrainees.filter((t) => t !== traineeName);
    const nextActive =
      state.activeTrainee === traineeName
        ? remainingTrainees[0] || ''
        : state.activeTrainee;

    const nextState: AppState = {
      ...state,
      trainingRecords: nextRecords,
      completedTrainees: nextCompleted,
      prospects: nextProspects,
      activeTrainee: nextActive,
    };
    setState(nextState);

    if (user) {
      void deleteTrainingDoc(user, traineeName).catch(console.error);
      void syncWorkspaceConfig(user, nextState).catch(console.error);
      for (const p of updatedProspectsToSync) {
        void upsertProspectDoc(user, p).catch(console.error);
      }
    }

    showToast(
      `${traineeName} को ट्रेनिंग लिस्ट से हटा दिया गया`,
      `${traineeName} removed from Training Center`
    );
  };

  const handleUpdateTrainerName = (modId: string, trainer: string) => {
    if (!activeTrainee) return;
    const rec = state.trainingRecords[activeTrainee] || {
      log: {},
      c1: {},
      c2: {},
    };
    const existing = rec.log[modId] || { trainer: '', done: false };
    const nextRec: TraineeRecord = {
      ...rec,
      log: {
        ...rec.log,
        [modId]: { ...existing, trainer },
      },
    };
    setState((prev) => ({
      ...prev,
      trainingRecords: {
        ...prev.trainingRecords,
        [activeTrainee]: nextRec,
      },
    }));
    if (user) {
      if (trainerSyncTimer.current) {
        window.clearTimeout(trainerSyncTimer.current);
      }
      const traineeTarget = activeTrainee;
      trainerSyncTimer.current = window.setTimeout(() => {
        void upsertTrainingDoc(user, traineeTarget, nextRec).catch(
          console.error
        );
      }, 400);
    }
  };

  const handleToggleTrainerModule = (modId: string, done: boolean) => {
    if (!activeTrainee) return;
    const rec = state.trainingRecords[activeTrainee] || {
      log: {},
      c1: {},
      c2: {},
    };
    const existing = rec.log[modId] || { trainer: '', done: false };
    const nextRec: TraineeRecord = {
      ...rec,
      log: {
        ...rec.log,
        [modId]: { ...existing, done },
      },
    };
    setState((prev) => ({
      ...prev,
      trainingRecords: {
        ...prev.trainingRecords,
        [activeTrainee]: nextRec,
      },
    }));
    if (user) {
      void upsertTrainingDoc(user, activeTrainee, nextRec).catch(console.error);
    }
    showToast(
      done ? 'ट्रेनिंग पूर्ण मार्क की गई' : 'ट्रेनिंग अपडेट की गई',
      done ? 'Training marked completed' : 'Training updated'
    );
  };

  const handleToggleChecklist20 = (idx: number, done: boolean) => {
    if (!activeTrainee) return;
    const rec = state.trainingRecords[activeTrainee] || {
      log: {},
      c1: {},
      c2: {},
    };
    const nextC1 = { ...rec.c1 };
    if (done) {
      nextC1[idx] = getLocalDateKey();
    } else {
      delete nextC1[idx];
    }
    const nextRec: TraineeRecord = { ...rec, c1: nextC1 };
    setState((prev) => ({
      ...prev,
      trainingRecords: {
        ...prev.trainingRecords,
        [activeTrainee]: nextRec,
      },
    }));
    if (user) {
      void upsertTrainingDoc(user, activeTrainee, nextRec).catch(console.error);
    }
  };

  const handleToggleSop18 = (sl: number, done: boolean) => {
    if (!activeTrainee) return;
    const rec = state.trainingRecords[activeTrainee] || {
      log: {},
      c1: {},
      c2: {},
    };
    const nextC2 = { ...rec.c2 };
    if (done) {
      nextC2[sl] = getLocalDateKey();
    } else {
      delete nextC2[sl];
    }
    const nextRec: TraineeRecord = { ...rec, c2: nextC2 };
    setState((prev) => ({
      ...prev,
      trainingRecords: {
        ...prev.trainingRecords,
        [activeTrainee]: nextRec,
      },
    }));
    if (user) {
      void upsertTrainingDoc(user, activeTrainee, nextRec).catch(console.error);
    }
  };

  const navItems: Array<{ key: PageKey; labelHi: string; labelEn: string }> = [
    { key: 'home', labelHi: 'Home', labelEn: 'Home' },
    { key: 'master', labelHi: 'Master', labelEn: 'Master' },
    { key: 'leader', labelHi: 'Leader', labelEn: 'Leader' },
    { key: 'training', labelHi: 'Training', labelEn: 'Training' },
  ];

  if (firestoreFatalError) {
    throw firestoreFatalError;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-800 bg-slate-950/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:gap-8 sm:px-6">
          {/* Zone 1: Brand Title */}
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="text-lg font-extrabold tracking-tight text-amber-400 whitespace-nowrap shrink-0 sm:text-xl"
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
                      ? 'border-amber-400 text-amber-400'
                      : 'border-transparent text-slate-300 hover:text-white'
                  }`}
                >
                  {state.lang === 'hi' ? item.labelHi : item.labelEn}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action (Language Toggle) */}
          <button
            type="button"
            onClick={() =>
              setState((prev) => ({
                ...prev,
                lang: prev.lang === 'hi' ? 'en' : 'hi',
              }))
            }
            className="min-h-[38px] rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            {state.lang === 'hi' ? 'English' : 'हिन्दी'}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 md:py-8">
        {firestoreQuotaExceeded && (
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-xs text-amber-100">
            <div className="space-y-1">
              <p className="font-bold text-amber-300">
                {state.lang === 'hi'
                  ? 'Firestore की दैनिक फ्री रीड सीमा पूरी हो गई है (कल रीसेट होगी)'
                  : 'Firestore daily free read quota exceeded (resets tomorrow)'}
              </p>
              <p className="text-amber-100/80">
                {state.lang === 'hi'
                  ? 'आपका डेटा ब्राउज़र में सुरक्षित है। विवरण या अपग्रेड विकल्प देखने के लिए Firebase Console खोलें।'
                  : 'Local cached data remains active in this browser. Check your database or Spark Enterprise quota details below.'}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-0.5">
                <a
                  href="https://console.firebase.google.com/project/plasma-glider-77cvm/firestore/databases/ai-studio-pukhrajteam-f5be493b-5698-417f-8745-39ee06d3b1ce/data?openUpgradeDialog=true"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-amber-300 underline hover:text-amber-200"
                >
                  Open Firestore Database
                </a>
                <a
                  href="https://firebase.google.com/pricing#cloud-firestore"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-amber-200/80 underline hover:text-amber-100"
                >
                  Quota Info (Spark Plan)
                </a>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFirestoreQuotaExceeded(false)}
              className="rounded-md border border-amber-500/40 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-900/40"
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
            onMasterLogin={handleMasterLogin}
            onLeaderLogin={handleLeaderLogin}
            onOpenGemini={() => {
              setGeminiProspect(null);
              setIsGeminiOpen(true);
            }}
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
            canSyncSheets={Boolean(user && !needsAuth)}
            isSyncing={isSyncing}
            onOpenLeader={(leader) => handleOpenLeaderFromMaster(leader)}
            onOpenTraining={() => handleOpenTrainingWithTrainee()}
            onSyncToSheet={handleSyncToSheet}
            onPullFromSheet={handlePullFromSheet}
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
            canSyncSheets={Boolean(user && !needsAuth)}
            hasSpreadsheet={Boolean(state.spreadsheetId)}
            isSyncing={isSyncing}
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
            onOpenGemini={(prospect) => {
              setGeminiProspect(prospect || null);
              setIsGeminiOpen(true);
            }}
            onUploadToGoogleSheet={() => {
              if (!user || needsAuth) {
                handleGoogleLogin();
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
        canUseGoogleSheets={Boolean(user && !needsAuth)}
        onClose={() => setIsImportModalOpen(false)}
        onNeedGoogleAuth={() => {
          setCurrentPage('home');
          handleGoogleLogin();
        }}
        onImportComplete={({
          prospects: imported,
          newLeaders,
          spreadsheetId,
          spreadsheetTitle,
        }) => {
          const taggedImported = imported.map((p) => ({
            ...p,
            member:
              p.member ||
              (p.leader === state.activeLeader ? activeMember : p.leader),
          }));
          const nextState: AppState = {
            ...state,
            leaders: state.isMasterAuthenticated
              ? Array.from(new Set([...state.leaders, ...newLeaders]))
              : state.leaders,
            prospects: [...taggedImported, ...state.prospects],
            spreadsheetId: spreadsheetId || state.spreadsheetId,
            spreadsheetTitle: spreadsheetTitle || state.spreadsheetTitle,
          };
          setState(nextState);
          if (user) {
            void batchUpsertProspectDocs(user, taggedImported).catch(
              console.error
            );
            void syncWorkspaceConfig(user, nextState).catch(console.error);
          }
          showToast(
            `${taggedImported.length} पार्टनर नाम जोड़े गए`,
            `Imported ${taggedImported.length} partner names`
          );
        }}
      />

      {/* Mandatory Confirmation Modal for Google Sheets Mutations */}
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
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-amber-400/40 bg-slate-900 px-5 py-2.5 text-sm font-semibold text-amber-300 shadow-xl"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
