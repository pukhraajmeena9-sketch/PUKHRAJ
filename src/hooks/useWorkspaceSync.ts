import { useCallback, useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AppState,
  AuthorizedMemberEntry,
  ConfirmDialogState,
  DailyActivityLog,
  MemberAttendanceRecord,
  Prospect,
  SyncStatus,
  TraineeRecord,
} from '../types/app';
import {
  clearAccessToken,
  firebaseGoogleSignIn,
  getAccessToken,
  googleSignIn,
  initAuth,
  isVerifiedGoogleUser,
  logout,
} from '../services/firebaseAuth';
import {
  authorizeTeamMember,
  batchSaveMemberAttendanceDocs,
  batchUpsertProspectDocs,
  deleteDailyLogDoc,
  deleteProspectDoc,
  deleteTrainingDoc,
  ensureWorkspaceAndSeedIfNeeded,
  isAdminDeleteOnlyError,
  isBootstrappedAdminUser,
  isFirestoreOfflineError,
  isFirestorePermissionError,
  isFirestoreQuotaError,
  resetFirestoreSyncCaches,
  revokeTeamMember,
  subscribeToAuthorizedMembers,
  subscribeToWorkspaceRealtime,
  syncWorkspaceConfig,
  upsertDailyLogDoc,
  upsertProspectDoc,
  upsertTrainingDoc,
  WorkspaceContext,
} from '../services/firestoreSync';
import {
  createPukhraSpreadsheet,
  extractSpreadsheetId,
  pullFromGoogleSheet,
  syncToGoogleSheet,
} from '../services/googleSheets';
import { mergeSheetPullIntoState } from '../utils/syncMerge';
import { useOnlineStatus } from './useOnlineStatus';

interface UseWorkspaceSyncOptions {
  state: AppState;
  setState: React.Dispatch<React.SetStateAction<AppState>>;
  stateRef: React.MutableRefObject<AppState>;
  showToast: (msgHi: string, msgEn: string) => void;
  setConfirmDialog: React.Dispatch<React.SetStateAction<ConfirmDialogState>>;
}

export function useWorkspaceSync({
  state,
  setState,
  stateRef,
  showToast,
  setConfirmDialog,
}: UseWorkspaceSyncOptions) {
  const isOnline = useOnlineStatus();
  const [user, setUser] = useState<User | null>(null);
  const [hasWorkspaceToken, setHasWorkspaceToken] = useState<boolean>(false);
  const [workspaceCtx, setWorkspaceCtx] = useState<WorkspaceContext | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('auth_required');
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);
  const [isSheetSyncing, setIsSheetSyncing] = useState<boolean>(false);
  const [firestoreQuotaExceeded, setFirestoreQuotaExceeded] =
    useState<boolean>(false);
  const [authorizedMembers, setAuthorizedMembers] = useState<
    AuthorizedMemberEntry[]
  >([]);

  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  const pendingProspectMapRef = useRef<Map<string, Prospect>>(new Map());
  const pendingProspectTimersRef = useRef<Record<string, number>>({});
  const pendingTrainingMapRef = useRef<Map<string, TraineeRecord>>(new Map());
  const pendingTrainingTimerRef = useRef<number | null>(null);
  const pendingWorkspaceConfigTimerRef = useRef<number | null>(null);
  const inFlightOpsRef = useRef<number>(0);

  const beginSyncOp = useCallback(() => {
    inFlightOpsRef.current += 1;
    setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
  }, []);

  const endSyncOp = useCallback((failed = false) => {
    inFlightOpsRef.current = Math.max(0, inFlightOpsRef.current - 1);
    if (!navigator.onLine) {
      setSyncStatus('offline');
    } else if (failed) {
      setSyncStatus('error');
    } else if (inFlightOpsRef.current === 0) {
      setSyncStatus('synced');
    }
  }, []);

  const handleFirestoreMutationError = useCallback((err: unknown) => {
    if (isAdminDeleteOnlyError(err)) {
      showToastRef.current(
        'केवल Master Admin ही रिकॉर्ड डिलीट कर सकते हैं।',
        'Only the Master Admin can delete records in the central workspace.'
      );
      return;
    }
    if (isFirestoreQuotaError(err)) {
      setFirestoreQuotaExceeded(true);
      setSyncStatus('error');
      showToastRef.current(
        'Firebase दैनिक रीड सीमा पूरी हो गई है। कल फिर से रीसेट होगी।',
        'Firestore daily read quota exceeded. It will reset tomorrow.'
      );
      return;
    }
    if (isFirestoreOfflineError(err)) {
      setSyncStatus('offline');
      return;
    }
    if (isFirestorePermissionError(err)) {
      setSyncStatus('error');
      showToastRef.current(
        'डेटाबेस अनुमति नहीं है — कृपया Admin से अपनी ईमेल जोड़ने को कहें।',
        'Database access restricted — ask Master Admin to authorize your email.'
      );
      return;
    }
    setSyncStatus('error');
    console.error('Firestore operation failed:', err);
  }, []);

  // Auth listener: Verified Google email users only (no anonymous sign-in fallback)
  useEffect(() => {
    const unsubscribe = initAuth((authedUser, token) => {
      if (isVerifiedGoogleUser(authedUser)) {
        setUser(authedUser);
        setHasWorkspaceToken(Boolean(token));
        setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
      } else {
        resetFirestoreSyncCaches();
        setUser(null);
        setWorkspaceCtx(null);
        setHasWorkspaceToken(false);
        setAuthorizedMembers([]);
        setSyncStatus(navigator.onLine ? 'auth_required' : 'offline');
      }
    });
    return () => unsubscribe();
  }, []);

  // Update offline/online sync indicator cleanly
  useEffect(() => {
    if (!isOnline) {
      setSyncStatus('offline');
    } else if (!user) {
      setSyncStatus('auth_required');
    } else if (inFlightOpsRef.current === 0) {
      setSyncStatus('synced');
    }
  }, [isOnline, user]);

  // Attach real-time Firestore listeners for verified Google users
  useEffect(() => {
    if (!user || !isVerifiedGoogleUser(user)) return;

    let cancelled = false;
    let unsubWorkspace: (() => void) | null = null;
    let unsubMembers: (() => void) | null = null;

    const startRealtime = async () => {
      try {
        setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
        const ctx = await ensureWorkspaceAndSeedIfNeeded(user, stateRef.current);
        if (cancelled) return;
        setWorkspaceCtx(ctx);

        if (isBootstrappedAdminUser(user)) {
          unsubMembers = subscribeToAuthorizedMembers(
            user,
            (members) => {
              if (!cancelled) setAuthorizedMembers(members);
            },
            (err) => {
              if (!cancelled) handleFirestoreMutationError(err);
            }
          );
        } else {
          setAuthorizedMembers([]);
        }

        unsubWorkspace = subscribeToWorkspaceRealtime(
          user,
          {
            onWorkspaceUpdate: (ws) => {
              setSyncStatus(navigator.onLine ? 'synced' : 'offline');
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
              setSyncStatus(navigator.onLine ? 'synced' : 'offline');
              const pendingMap = pendingProspectMapRef.current;
              const mergedList = remoteProspects.map((rp) => {
                const pending = pendingMap.get(rp.id);
                if (pending && (pending.editedAt ?? 0) >= (rp.editedAt ?? 0)) {
                  return pending;
                }
                return rp;
              });
              for (const [id, pending] of pendingMap.entries()) {
                if (!mergedList.some((item) => item.id === id)) {
                  mergedList.push(pending);
                }
              }
              mergedList.sort(
                (a, b) => (a.slotNumber ?? 999999) - (b.slotNumber ?? 999999)
              );
              setState((prev) => ({
                ...prev,
                prospects: mergedList,
                lastSyncedAt: new Date().toISOString(),
              }));
            },
            onDailyLogsUpdate: (remoteLogs) => {
              setSyncStatus(navigator.onLine ? 'synced' : 'offline');
              setState((prev) => ({
                ...prev,
                dailyLogs: remoteLogs,
                lastSyncedAt: new Date().toISOString(),
              }));
            },
            onTrainingRecordsUpdate: (remoteTraining) => {
              setSyncStatus(navigator.onLine ? 'synced' : 'offline');
              const pendingTraining = pendingTrainingMapRef.current;
              const nextTraining = { ...remoteTraining };
              for (const [tName, tRec] of pendingTraining.entries()) {
                const remoteRec = nextTraining[tName];
                if (
                  !remoteRec ||
                  (tRec.editedAt ?? 0) >= (remoteRec.editedAt ?? 0)
                ) {
                  nextTraining[tName] = tRec;
                }
              }
              setState((prev) => ({
                ...prev,
                trainingRecords: nextTraining,
                lastSyncedAt: new Date().toISOString(),
              }));
            },
            onMemberAttendanceUpdate: (remoteMemberAtt) => {
              setSyncStatus(navigator.onLine ? 'synced' : 'offline');
              setState((prev) => ({
                ...prev,
                memberAttendance: remoteMemberAtt,
                lastSyncedAt: new Date().toISOString(),
              }));
            },
          },
          (err) => {
            if (!cancelled) handleFirestoreMutationError(err);
          },
          ctx
        );
      } catch (err) {
        if (!cancelled) {
          handleFirestoreMutationError(err);
        }
      }
    };

    void startRealtime();

    return () => {
      cancelled = true;
      unsubWorkspace?.();
      unsubMembers?.();
    };
  }, [user, setState, stateRef, handleFirestoreMutationError]);

  const flushPendingWrites = useCallback(async () => {
    if (!user || !isVerifiedGoogleUser(user)) return;

    const pendingProspects = Array.from(pendingProspectMapRef.current.values());
    if (pendingProspects.length > 0) {
      pendingProspectMapRef.current.clear();
      Object.values(pendingProspectTimersRef.current).forEach((t) =>
        window.clearTimeout(t)
      );
      pendingProspectTimersRef.current = {};
      beginSyncOp();
      try {
        await batchUpsertProspectDocs(user, pendingProspects);
        endSyncOp(false);
      } catch (err) {
        endSyncOp(true);
        handleFirestoreMutationError(err);
      }
    }

    const pendingTrainees = Array.from(pendingTrainingMapRef.current.entries());
    if (pendingTrainees.length > 0) {
      pendingTrainingMapRef.current.clear();
      if (pendingTrainingTimerRef.current !== null) {
        window.clearTimeout(pendingTrainingTimerRef.current);
        pendingTrainingTimerRef.current = null;
      }
      beginSyncOp();
      try {
        for (const [tName, tRec] of pendingTrainees) {
          await upsertTrainingDoc(user, tName, tRec);
        }
        endSyncOp(false);
      } catch (err) {
        endSyncOp(true);
        handleFirestoreMutationError(err);
      }
    }

    if (pendingWorkspaceConfigTimerRef.current !== null) {
      window.clearTimeout(pendingWorkspaceConfigTimerRef.current);
      pendingWorkspaceConfigTimerRef.current = null;
      beginSyncOp();
      try {
        await syncWorkspaceConfig(user, stateRef.current);
        endSyncOp(false);
      } catch (err) {
        endSyncOp(true);
        handleFirestoreMutationError(err);
      }
    }
  }, [user, stateRef, beginSyncOp, endSyncOp, handleFirestoreMutationError]);

  // Flush any debounced writes when app goes to background on mobile or desktop
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void flushPendingWrites();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [flushPendingWrites]);

  // Debounced / tracked Firestore write helpers
  const syncWorkspaceConfigNow = useCallback(
    async (nextState: AppState) => {
      if (!user) return;
      beginSyncOp();
      try {
        await syncWorkspaceConfig(user, nextState);
        endSyncOp(false);
      } catch (err) {
        endSyncOp(true);
        handleFirestoreMutationError(err);
      }
    },
    [user, beginSyncOp, endSyncOp, handleFirestoreMutationError]
  );

  const scheduleProspectSync = useCallback(
    (target: Prospect, immediate = false) => {
      if (!user) return;
      const stamped: Prospect = { ...target, editedAt: Date.now() };
      const existingTimer = pendingProspectTimersRef.current[stamped.id];
      if (existingTimer) {
        window.clearTimeout(existingTimer);
        delete pendingProspectTimersRef.current[stamped.id];
      }

      if (immediate) {
        pendingProspectMapRef.current.delete(stamped.id);
        beginSyncOp();
        void upsertProspectDoc(user, stamped)
          .then(() => endSyncOp(false))
          .catch((err) => {
            endSyncOp(true);
            handleFirestoreMutationError(err);
          });
        return;
      }

      pendingProspectMapRef.current.set(stamped.id, stamped);
      pendingProspectTimersRef.current[stamped.id] = window.setTimeout(() => {
        delete pendingProspectTimersRef.current[stamped.id];
        const latest = pendingProspectMapRef.current.get(stamped.id) || stamped;
        pendingProspectMapRef.current.delete(stamped.id);
        beginSyncOp();
        void upsertProspectDoc(user, latest)
          .then(() => endSyncOp(false))
          .catch((err) => {
            endSyncOp(true);
            handleFirestoreMutationError(err);
          });
      }, 1000);
    },
    [user, beginSyncOp, endSyncOp, handleFirestoreMutationError]
  );

  const syncBatchProspectsNow = useCallback(
    async (prospects: Prospect[]) => {
      if (!user || prospects.length === 0) return;
      beginSyncOp();
      try {
        await batchUpsertProspectDocs(user, prospects);
        endSyncOp(false);
      } catch (err) {
        endSyncOp(true);
        handleFirestoreMutationError(err);
      }
    },
    [user, beginSyncOp, endSyncOp, handleFirestoreMutationError]
  );

  const deleteProspectWithGuard = useCallback(
    async (prospectId: string) => {
      if (!user) return;
      pendingProspectMapRef.current.delete(prospectId);
      const timer = pendingProspectTimersRef.current[prospectId];
      if (timer) {
        window.clearTimeout(timer);
        delete pendingProspectTimersRef.current[prospectId];
      }
      beginSyncOp();
      try {
        await deleteProspectDoc(user, prospectId);
        endSyncOp(false);
      } catch (err) {
        endSyncOp(true);
        handleFirestoreMutationError(err);
      }
    },
    [user, beginSyncOp, endSyncOp, handleFirestoreMutationError]
  );

  const syncDailyLogNow = useCallback(
    async (log: DailyActivityLog) => {
      if (!user) return;
      beginSyncOp();
      try {
        await upsertDailyLogDoc(user, log);
        endSyncOp(false);
      } catch (err) {
        endSyncOp(true);
        handleFirestoreMutationError(err);
      }
    },
    [user, beginSyncOp, endSyncOp, handleFirestoreMutationError]
  );

  const deleteDailyLogWithGuard = useCallback(
    async (logId: string) => {
      if (!user) return;
      beginSyncOp();
      try {
        await deleteDailyLogDoc(user, logId);
        endSyncOp(false);
      } catch (err) {
        endSyncOp(true);
        handleFirestoreMutationError(err);
      }
    },
    [user, beginSyncOp, endSyncOp, handleFirestoreMutationError]
  );

  const scheduleTrainingSync = useCallback(
    (traineeName: string, rec: TraineeRecord, immediate = false) => {
      if (!user) return;
      const stamped: TraineeRecord = { ...rec, editedAt: Date.now() };
      if (immediate) {
        pendingTrainingMapRef.current.delete(traineeName);
        beginSyncOp();
        void upsertTrainingDoc(user, traineeName, stamped)
          .then(() => endSyncOp(false))
          .catch((err) => {
            endSyncOp(true);
            handleFirestoreMutationError(err);
          });
        return;
      }
      pendingTrainingMapRef.current.set(traineeName, stamped);
      if (pendingTrainingTimerRef.current !== null) {
        window.clearTimeout(pendingTrainingTimerRef.current);
      }
      pendingTrainingTimerRef.current = window.setTimeout(() => {
        pendingTrainingTimerRef.current = null;
        const latest =
          pendingTrainingMapRef.current.get(traineeName) || stamped;
        pendingTrainingMapRef.current.delete(traineeName);
        beginSyncOp();
        void upsertTrainingDoc(user, traineeName, latest)
          .then(() => endSyncOp(false))
          .catch((err) => {
            endSyncOp(true);
            handleFirestoreMutationError(err);
          });
      }, 1000);
    },
    [user, beginSyncOp, endSyncOp, handleFirestoreMutationError]
  );

  const deleteTrainingWithGuard = useCallback(
    async (traineeName: string) => {
      if (!user) return;
      pendingTrainingMapRef.current.delete(traineeName);
      beginSyncOp();
      try {
        await deleteTrainingDoc(user, traineeName);
        endSyncOp(false);
      } catch (err) {
        endSyncOp(true);
        handleFirestoreMutationError(err);
      }
    },
    [user, beginSyncOp, endSyncOp, handleFirestoreMutationError]
  );

  const saveMemberAttendanceNow = useCallback(
    async (upserts: MemberAttendanceRecord[], deleteIds: string[]) => {
      if (!user) return true;
      beginSyncOp();
      try {
        await batchSaveMemberAttendanceDocs(user, upserts, deleteIds);
        endSyncOp(false);
        return true;
      } catch (err) {
        endSyncOp(true);
        handleFirestoreMutationError(err);
        return false;
      }
    },
    [user, beginSyncOp, endSyncOp, handleFirestoreMutationError]
  );

  const handleAuthorizeTeamMember = useCallback(
    async (email: string, label?: string) => {
      if (!user || !isBootstrappedAdminUser(user)) {
        showToastRef.current(
          'केवल Master Admin ही टीम ईमेल जोड़ सकते हैं।',
          'Only Master Admin can authorize team emails.'
        );
        return false;
      }
      beginSyncOp();
      try {
        await authorizeTeamMember(user, email, label);
        endSyncOp(false);
        showToastRef.current(
          `${email.trim().toLowerCase()} को टीम एक्सेस मिल गया`,
          `Authorized ${email.trim().toLowerCase()}`
        );
        return true;
      } catch (err) {
        endSyncOp(true);
        const msg =
          err instanceof Error ? err.message : 'Failed to authorize team email';
        showToastRef.current(msg, msg);
        return false;
      }
    },
    [user, beginSyncOp, endSyncOp]
  );

  const handleRevokeTeamMember = useCallback(
    async (email: string) => {
      if (!user || !isBootstrappedAdminUser(user)) {
        return false;
      }
      beginSyncOp();
      try {
        await revokeTeamMember(user, email);
        endSyncOp(false);
        showToastRef.current(
          `${email} का एक्सेस हटा दिया गया`,
          `Revoked access for ${email}`
        );
        return true;
      } catch (err) {
        endSyncOp(true);
        handleFirestoreMutationError(err);
        return false;
      }
    },
    [user, beginSyncOp, endSyncOp, handleFirestoreMutationError]
  );

  const handleFirebaseSignIn = useCallback(async () => {
    setIsLoggingIn(true);
    try {
      const authed = await firebaseGoogleSignIn();
      if (authed) {
        setUser(authed);
        setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
        showToastRef.current(
          `${authed.email} से साइन इन सफल`,
          `Signed in as ${authed.email}`
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Google Sign-In failed';
      showToastRef.current(msg, msg);
    } finally {
      setIsLoggingIn(false);
    }
  }, []);

  const handleGoogleLogin = useCallback(async () => {
    setIsLoggingIn(true);
    try {
      const res = await googleSignIn();
      if (res) {
        setUser(res.user);
        setHasWorkspaceToken(Boolean(res.accessToken));
        setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
        showToastRef.current(
          'Google Drive व Sheets से सफलतापूर्वक जुड़ गए',
          'Signed in with Google Drive & Sheets successfully'
        );
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Google Sign-In failed';
      showToastRef.current(message, message);
    } finally {
      setIsLoggingIn(false);
    }
  }, []);

  const handleGoogleLogout = useCallback(async () => {
    try {
      await flushPendingWrites();
      await logout();
      resetFirestoreSyncCaches();
      setUser(null);
      setWorkspaceCtx(null);
      setHasWorkspaceToken(false);
      setAuthorizedMembers([]);
      setSyncStatus('auth_required');
      showToastRef.current('Google से साइन आउट हो गए', 'Signed out of Google');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Google Sign-Out failed';
      showToastRef.current(message, message);
    }
  }, [flushPendingWrites]);

  const handleAuthError = useCallback((err: unknown) => {
    const errorObj = err as { status?: number; message?: string };
    if (errorObj?.status === 401 || errorObj?.status === 403) {
      clearAccessToken();
      setHasWorkspaceToken(false);
      showToastRef.current(
        'Google अनुमति समाप्त हो गई, कृपया फिर से साइन इन करें',
        'Google Drive/Sheets session expired, please sign in again'
      );
    } else {
      showToastRef.current(
        errorObj?.message || 'Google Sheets त्रुटि हुई',
        errorObj?.message || 'Google Sheets error occurred'
      );
    }
  }, []);

  // Create a brand new Google Sheet with PUKHRAJ Team data
  const handleCreateNewSheet = useCallback(() => {
    const token = getAccessToken();
    if (!token) {
      void handleGoogleLogin();
      return;
    }

    const snapshot = stateRef.current;
    setConfirmDialog({
      isOpen: true,
      title:
        snapshot.lang === 'hi'
          ? 'नई Google Sheet बनाएं?'
          : 'Create New Google Sheet?',
      description:
        snapshot.lang === 'hi'
          ? `यह आपके Google खाते में "PUKHRAJ TEAM" नाम की एक नई स्प्रेडशीट बनाएगा और ${snapshot.leaders.length} लीडर्स व ${snapshot.prospects.length} प्रॉस्पेक्ट्स का डेटा उसमें लिखेगा।`
          : `This will create a new spreadsheet titled "PUKHRAJ TEAM" in your Google account and write ${snapshot.leaders.length} leaders and ${snapshot.prospects.length} prospects into it.`,
      confirmLabel:
        snapshot.lang === 'hi' ? 'हां, नई Sheet बनाएं' : 'Create Sheet',
      cancelLabel: snapshot.lang === 'hi' ? 'रद्द करें' : 'Cancel',
      onConfirm: async () => {
        setIsSheetSyncing(true);
        try {
          const latest = stateRef.current;
          const meta = await createPukhraSpreadsheet(token, latest);
          const nextState: AppState = {
            ...stateRef.current,
            spreadsheetId: meta.spreadsheetId,
            spreadsheetTitle: meta.title,
            lastSyncedAt: new Date().toISOString(),
          };
          setState(nextState);
          await syncWorkspaceConfigNow(nextState);
          showToastRef.current(
            `नई Google Sheet तैयार: ${meta.title}`,
            `Created Google Sheet: ${meta.title}`
          );
        } catch (err) {
          handleAuthError(err);
        } finally {
          setIsSheetSyncing(false);
        }
      },
    });
  }, [stateRef, setState, setConfirmDialog, handleGoogleLogin, syncWorkspaceConfigNow, handleAuthError]);

  // Connect existing spreadsheet with timestamp-safe conflict merge
  const handleConnectExistingSheet = useCallback(
    async (rawInput: string) => {
      const token = getAccessToken();
      if (!token) {
        void handleGoogleLogin();
        return;
      }

      const spreadsheetId = extractSpreadsheetId(rawInput);
      if (!spreadsheetId) {
        showToastRef.current(
          'कृपया सही Google Sheet URL या ID दर्ज करें',
          'Please enter a valid Google Sheet URL or ID'
        );
        return;
      }

      setIsSheetSyncing(true);
      try {
        const pulled = await pullFromGoogleSheet(spreadsheetId, token);

        if (pulled.hasPukhraTabs) {
          const mergeRes = mergeSheetPullIntoState(stateRef.current, {
            ...pulled,
            spreadsheetId,
          });
          setState(mergeRes.nextState);
          await syncWorkspaceConfigNow(mergeRes.nextState);
          if (mergeRes.changedProspects.length > 0) {
            await syncBatchProspectsNow(mergeRes.changedProspects);
          }
          if (mergeRes.changedDailyLogs.length > 0) {
            await Promise.all(
              mergeRes.changedDailyLogs.map((log) => syncDailyLogNow(log))
            );
          }
          if (mergeRes.changedAttendance.length > 0) {
            await saveMemberAttendanceNow(mergeRes.changedAttendance, []);
          }
          if (pulled.trainingRecords) {
            for (const [tName] of Object.entries(pulled.trainingRecords)) {
              const mergedRec = mergeRes.nextState.trainingRecords[tName];
              if (mergedRec) {
                scheduleTrainingSync(tName, mergedRec, true);
              }
            }
          }
          const preservedNoteHi =
            mergeRes.keptLocalCount > 0
              ? ` (${mergeRes.keptLocalCount} नए स्थानीय बदलाव सुरक्षित रखे गए)`
              : '';
          const preservedNoteEn =
            mergeRes.keptLocalCount > 0
              ? ` (${mergeRes.keptLocalCount} newer local edits preserved)`
              : '';
          showToastRef.current(
            `शीट "${pulled.title}" से डेटा मर्ज हो गया${preservedNoteHi}`,
            `Merged data from "${pulled.title}"${preservedNoteEn}`
          );
        } else {
          const snapshot = stateRef.current;
          setConfirmDialog({
            isOpen: true,
            title:
              snapshot.lang === 'hi'
                ? `"${pulled.title}" में PUKHRA टैब जोड़ें?`
                : `Initialize PUKHRA Tabs in "${pulled.title}"?`,
            description:
              snapshot.lang === 'hi'
                ? `इस स्प्रेडशीट में अभी PUKHRA Team के टैब नहीं हैं। क्या आप इन टैब को जोड़कर वर्तमान डेटा सेव करना चाहते हैं?`
                : `This spreadsheet does not have PUKHRA Team tabs yet. Confirm to add these tabs and write your current app data.`,
            confirmLabel:
              snapshot.lang === 'hi'
                ? 'टैब जोड़ें और सेव करें'
                : 'Initialize & Sync',
            cancelLabel: snapshot.lang === 'hi' ? 'रद्द करें' : 'Cancel',
            onConfirm: async () => {
              setIsSheetSyncing(true);
              try {
                const res = await syncToGoogleSheet(
                  spreadsheetId,
                  token,
                  stateRef.current,
                  pulled.sheets
                );
                const nextState: AppState = {
                  ...stateRef.current,
                  spreadsheetId,
                  spreadsheetTitle: res.title,
                  lastSyncedAt: res.syncedAt,
                };
                setState(nextState);
                await syncWorkspaceConfigNow(nextState);
                showToastRef.current(
                  `शीट "${res.title}" कनेक्ट और सिंक हो गई`,
                  `Connected & synced "${res.title}"`
                );
              } catch (err) {
                handleAuthError(err);
              } finally {
                setIsSheetSyncing(false);
              }
            },
          });
        }
      } catch (err) {
        handleAuthError(err);
      } finally {
        setIsSheetSyncing(false);
      }
    },
    [
      stateRef,
      setState,
      setConfirmDialog,
      handleGoogleLogin,
      syncWorkspaceConfigNow,
      syncBatchProspectsNow,
      syncDailyLogNow,
      saveMemberAttendanceNow,
      scheduleTrainingSync,
      handleAuthError,
    ]
  );

  // Pull from connected Google Sheet safely using timestamp merge
  const handlePullFromSheet = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      void handleGoogleLogin();
      return;
    }
    const targetSheetId = stateRef.current.spreadsheetId;
    if (!targetSheetId) return;

    setIsSheetSyncing(true);
    try {
      const pulled = await pullFromGoogleSheet(targetSheetId, token);
      if (!pulled.hasPukhraTabs) {
        showToastRef.current(
          'शीट में PUKHRA टैब नहीं मिले। पहले Save to Sheet करें।',
          'No PUKHRA tabs found. Use Save to Sheet first.'
        );
        return;
      }
      const mergeRes = mergeSheetPullIntoState(stateRef.current, pulled);
      setState(mergeRes.nextState);
      await syncWorkspaceConfigNow(mergeRes.nextState);
      if (mergeRes.changedProspects.length > 0) {
        await syncBatchProspectsNow(mergeRes.changedProspects);
      }
      if (mergeRes.changedDailyLogs.length > 0) {
        await Promise.all(
          mergeRes.changedDailyLogs.map((log) => syncDailyLogNow(log))
        );
      }
      if (mergeRes.changedAttendance.length > 0) {
        await saveMemberAttendanceNow(mergeRes.changedAttendance, []);
      }
      if (pulled.trainingRecords) {
        for (const [tName] of Object.entries(pulled.trainingRecords)) {
          const mergedRec = mergeRes.nextState.trainingRecords[tName];
          if (mergedRec) {
            scheduleTrainingSync(tName, mergedRec, true);
          }
        }
      }
      const preservedNoteHi =
        mergeRes.keptLocalCount > 0
          ? ` (${mergeRes.keptLocalCount} नए स्थानीय बदलाव सुरक्षित)`
          : '';
      const preservedNoteEn =
        mergeRes.keptLocalCount > 0
          ? ` (${mergeRes.keptLocalCount} newer local edits preserved)`
          : '';
      showToastRef.current(
        `Google Sheet "${pulled.title}" से ताज़ा डेटा मर्ज हुआ${preservedNoteHi}`,
        `Merged latest data from "${pulled.title}"${preservedNoteEn}`
      );
    } catch (err) {
      handleAuthError(err);
    } finally {
      setIsSheetSyncing(false);
    }
  }, [
    stateRef,
    setState,
    handleGoogleLogin,
    syncWorkspaceConfigNow,
    syncBatchProspectsNow,
    syncDailyLogNow,
    saveMemberAttendanceNow,
    scheduleTrainingSync,
    handleAuthError,
  ]);

  const handleSyncToSheet = useCallback(() => {
    const token = getAccessToken();
    if (!token) {
      void handleGoogleLogin();
      return;
    }
    const snapshot = stateRef.current;
    if (!snapshot.spreadsheetId) return;

    const targetTitle = snapshot.spreadsheetTitle || snapshot.spreadsheetId;
    setConfirmDialog({
      isOpen: true,
      title:
        snapshot.lang === 'hi'
          ? 'Google Sheet में डेटा अपडेट करें?'
          : 'Update Google Sheet Data?',
      description:
        snapshot.lang === 'hi'
          ? `यह "${targetTitle}" स्प्रेडशीट में ${snapshot.leaders.length} लीडर्स और ${snapshot.prospects.length} प्रॉस्पेक्ट्स का ताज़ा डेटा अपडेट कर देगा।`
          : `This will update "${targetTitle}" with ${snapshot.leaders.length} leaders and ${snapshot.prospects.length} prospects.`,
      confirmLabel:
        snapshot.lang === 'hi' ? 'हां, Sheet अपडेट करें' : 'Confirm Sync',
      cancelLabel: snapshot.lang === 'hi' ? 'रद्द करें' : 'Cancel',
      onConfirm: async () => {
        setIsSheetSyncing(true);
        try {
          const latest = stateRef.current;
          const res = await syncToGoogleSheet(
            latest.spreadsheetId,
            token,
            latest
          );
          const nextState: AppState = {
            ...stateRef.current,
            spreadsheetTitle: res.title,
            lastSyncedAt: res.syncedAt,
          };
          setState(nextState);
          await syncWorkspaceConfigNow(nextState);
          showToastRef.current(
            'Google Sheet सफलतापूर्वक अपडेट हो गई',
            'Google Sheet updated successfully'
          );
        } catch (err) {
          handleAuthError(err);
        } finally {
          setIsSheetSyncing(false);
        }
      },
    });
  }, [stateRef, setState, setConfirmDialog, handleGoogleLogin, syncWorkspaceConfigNow, handleAuthError]);

  const handleDisconnectSheet = useCallback(() => {
    const nextState: AppState = {
      ...stateRef.current,
      spreadsheetId: '',
      spreadsheetTitle: '',
      lastSyncedAt: null,
    };
    setState(nextState);
    void syncWorkspaceConfigNow(nextState);
    showToastRef.current('शीट कनेक्शन हटाया गया', 'Disconnected spreadsheet');
  }, [stateRef, setState, syncWorkspaceConfigNow]);

  const isWorkspaceAdmin = Boolean(
    user && isBootstrappedAdminUser(user)
  );
  const canUseDriveAndSheets = Boolean(
    user && isVerifiedGoogleUser(user) && hasWorkspaceToken && getAccessToken()
  );

  return {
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
    handleDisconnectSheet,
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
    isVerifiedUser: isVerifiedGoogleUser(user),
    lastSyncedAt: state.lastSyncedAt,
  };
}
