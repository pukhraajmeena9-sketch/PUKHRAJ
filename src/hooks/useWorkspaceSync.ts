import { useCallback, useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AppState,
  ConfirmDialogState,
  DailyActivityLog,
  EmailApprovalRecord,
  EmailApprovalStatus,
  MemberAttendanceRecord,
  Prospect,
  SubMasterAccount,
  SubMasterStatus,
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
  areWorkspaceSnapshotsReady,
  batchSaveMemberAttendanceDocs,
  batchUpsertProspectDocs,
  createSubMasterAccountDoc,
  deleteDailyLogDoc,
  deleteEmailApprovalDoc,
  deleteProspectDoc,
  deleteSubMasterAccountDoc,
  deleteTrainingDoc,
  ensureAndFetchOwnEmailApproval,
  ensureWorkspaceAndSeedIfNeeded,
  isFirestoreOfflineError,
  isFirestorePermissionError,
  isFirestoreQuotaError,
  pullWorkspaceSnapshotOnce,
  resetFirestoreSyncCaches,
  resolveWorkspaceContext,
  reviewEmailApprovalDoc,
  setApprovedEmailSession,
  subscribeToAllEmailApprovals,
  subscribeToOwnEmailApproval,
  subscribeToParentSubMasters,
  subscribeToWorkspaceRealtime,
  syncWorkspaceConfig,
  toValidDocId,
  updateSubMasterAccountStatusDoc,
  upsertDailyLogDoc,
  upsertProspectDoc,
  upsertTrainingDoc,
  WorkspaceContext,
} from '../services/firestoreSync';
import {
  isMasterAdminEmail,
  loadLocalSubMasterRegistry,
  saveLocalSubMasterRegistry,
  stripUnusedLegacySeedLeaders,
} from '../data/constants';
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
  onWorkspaceScopeChange: (workspaceId: string | null) => void;
  showToast: (msgHi: string, msgEn: string) => void;
  setConfirmDialog: React.Dispatch<React.SetStateAction<ConfirmDialogState>>;
}

export function useWorkspaceSync({
  state,
  setState,
  stateRef,
  onWorkspaceScopeChange,
  showToast,
  setConfirmDialog,
}: UseWorkspaceSyncOptions) {
  const isOnline = useOnlineStatus();
  const [user, setUser] = useState<User | null>(null);
  const [hasWorkspaceToken, setHasWorkspaceToken] = useState<boolean>(false);
  const [workspaceCtx, setWorkspaceCtx] = useState<WorkspaceContext | null>(null);
  const [ownApprovalRecord, setOwnApprovalRecord] =
    useState<EmailApprovalRecord | null>(null);
  const [emailApprovals, setEmailApprovals] = useState<EmailApprovalRecord[]>([]);
  const [subMasters, setSubMasters] = useState<SubMasterAccount[]>(() =>
    loadLocalSubMasterRegistry(null)
  );
  const [activeChildOverrideId, setActiveChildOverrideId] = useState<
    string | null
  >(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('auth_required');
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);
  const [isSheetSyncing, setIsSheetSyncing] = useState<boolean>(false);
  const [firestoreQuotaExceeded, setFirestoreQuotaExceeded] =
    useState<boolean>(false);

  const isVerifiedSession = isVerifiedGoogleUser(user);
  const isMasterEmailAdmin = Boolean(
    isVerifiedSession && isMasterAdminEmail(user?.email)
  );
  const emailApprovalStatus: EmailApprovalStatus | 'none' = !isVerifiedSession
    ? 'none'
    : isMasterEmailAdmin
      ? 'approved'
      : ownApprovalRecord?.status || 'pending';
  const isEmailApproved = Boolean(
    isVerifiedSession && emailApprovalStatus === 'approved'
  );

  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const onWorkspaceScopeChangeRef = useRef(onWorkspaceScopeChange);
  onWorkspaceScopeChangeRef.current = onWorkspaceScopeChange;
  const activeUidRef = useRef<string | null>(null);
  const activeScopeIdRef = useRef<string | null>(null);
  const activeChildOverrideRef = useRef<string | null>(null);
  activeChildOverrideRef.current = activeChildOverrideId;
  const isEmailApprovedRef = useRef<boolean>(false);
  isEmailApprovedRef.current = isEmailApproved;
  const subMastersRef = useRef<SubMasterAccount[]>(subMasters);
  subMastersRef.current = subMasters;
  const authSeqRef = useRef<number>(0);
  const legacyCleanedWorkspacesRef = useRef<Set<string>>(new Set());
  const backfilledApprovalKeysRef = useRef<Set<string>>(new Set());

  const pendingProspectMapRef = useRef<Map<string, Prospect>>(new Map());
  const pendingProspectTimersRef = useRef<Record<string, number>>({});
  const pendingTrainingMapRef = useRef<Map<string, TraineeRecord>>(new Map());
  const pendingTrainingTimerRef = useRef<number | null>(null);
  const pendingWorkspaceConfigTimerRef = useRef<number | null>(null);
  const inFlightOpsRef = useRef<number>(0);

  const clearPendingWriteTimers = useCallback(() => {
    pendingProspectMapRef.current.clear();
    Object.values(pendingProspectTimersRef.current).forEach((t) =>
      window.clearTimeout(t)
    );
    pendingProspectTimersRef.current = {};
    pendingTrainingMapRef.current.clear();
    if (pendingTrainingTimerRef.current !== null) {
      window.clearTimeout(pendingTrainingTimerRef.current);
      pendingTrainingTimerRef.current = null;
    }
    if (pendingWorkspaceConfigTimerRef.current !== null) {
      window.clearTimeout(pendingWorkspaceConfigTimerRef.current);
      pendingWorkspaceConfigTimerRef.current = null;
    }
  }, []);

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
        'डेटाबेस अनुमति त्रुटि — कृपया सत्यापित Google खाते से पुनः साइन इन करें।',
        'Database permission error — please sign in again with your verified Google account.'
      );
      return;
    }
    setSyncStatus('error');
    console.error('Firestore operation failed:', err);
  }, []);

  // Auth listener: Verified Google users first land in pending approval until approved by Master Leader
  useEffect(() => {
    const unsubscribe = initAuth((authedUser, token) => {
      const seq = ++authSeqRef.current;
      if (isVerifiedGoogleUser(authedUser)) {
        void (async () => {
          const approvalRec = await ensureAndFetchOwnEmailApproval(authedUser);
          if (authSeqRef.current !== seq) return;

          if (approvalRec.status !== 'approved') {
            clearPendingWriteTimers();
            resetFirestoreSyncCaches();
            setApprovedEmailSession(authedUser, false);
            legacyCleanedWorkspacesRef.current.clear();
            activeUidRef.current = authedUser.uid;
            if (activeScopeIdRef.current !== null) {
              activeScopeIdRef.current = null;
              onWorkspaceScopeChangeRef.current(null);
            }
            setActiveChildOverrideId(null);
            setOwnApprovalRecord(approvalRec);
            setUser(authedUser);
            setWorkspaceCtx(null);
            setSubMasters(loadLocalSubMasterRegistry(null));
            setHasWorkspaceToken(Boolean(token));
            setSyncStatus(
              navigator.onLine
                ? approvalRec.status === 'rejected'
                  ? 'rejected_approval'
                  : 'pending_approval'
                : 'offline'
            );
            return;
          }

          setApprovedEmailSession(authedUser, true);
          const overrideId =
            activeUidRef.current === authedUser.uid
              ? activeChildOverrideRef.current
              : null;
          const ctx = await resolveWorkspaceContext(
            authedUser,
            overrideId,
            approvalRec
          );
          if (authSeqRef.current !== seq) return;

          if (
            activeUidRef.current !== authedUser.uid ||
            activeScopeIdRef.current !== ctx.workspaceId
          ) {
            clearPendingWriteTimers();
            resetFirestoreSyncCaches();
            setApprovedEmailSession(authedUser, true);
            legacyCleanedWorkspacesRef.current.clear();
            activeUidRef.current = authedUser.uid;
            activeScopeIdRef.current = ctx.workspaceId;
            if (ctx.role !== 'child_master' || ctx.designatedEmail) {
              setActiveChildOverrideId(null);
            }
            onWorkspaceScopeChangeRef.current(ctx.workspaceId);
          }

          setOwnApprovalRecord(approvalRec);
          setUser(authedUser);
          setWorkspaceCtx(ctx);
          setHasWorkspaceToken(Boolean(token));
          setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
        })().catch((err) => {
          console.error('Auth approval check failed:', err);
          if (authSeqRef.current !== seq) return;
          setApprovedEmailSession(authedUser, false);
          setUser(authedUser);
          setWorkspaceCtx(null);
          setSyncStatus('pending_approval');
        });
      } else {
        clearPendingWriteTimers();
        resetFirestoreSyncCaches();
        legacyCleanedWorkspacesRef.current.clear();
        activeUidRef.current = null;
        if (activeScopeIdRef.current !== null) {
          activeScopeIdRef.current = null;
          onWorkspaceScopeChangeRef.current(null);
        }
        setActiveChildOverrideId(null);
        setOwnApprovalRecord(null);
        setEmailApprovals([]);
        setUser(null);
        setWorkspaceCtx(null);
        setSubMasters(loadLocalSubMasterRegistry(null));
        setHasWorkspaceToken(false);
        setSyncStatus(navigator.onLine ? 'auth_required' : 'offline');
      }
    });
    return () => {
      authSeqRef.current += 1;
      unsubscribe();
    };
  }, [clearPendingWriteTimers]);

  // Listen in real time to the current user's own email approval status (unlocks sync live once Master approves)
  useEffect(() => {
    if (!user || !isVerifiedGoogleUser(user) || isMasterAdminEmail(user.email)) {
      return;
    }

    const unsub = subscribeToOwnEmailApproval(
      user,
      (rec) => {
        setOwnApprovalRecord(rec);
      },
      (err) => {
        console.warn('Own email approval subscription error:', err);
      }
    );
    return () => unsub();
  }, [user]);

  // React immediately if Master Leader approves or revokes this user's email in real time
  useEffect(() => {
    if (!user || !isVerifiedGoogleUser(user)) return;

    if (!isEmailApproved) {
      setApprovedEmailSession(user, false);
      clearPendingWriteTimers();
      if (workspaceCtx) {
        setWorkspaceCtx(null);
      }
      if (activeScopeIdRef.current !== null) {
        activeScopeIdRef.current = null;
        onWorkspaceScopeChangeRef.current(null);
      }
      setSyncStatus(
        navigator.onLine
          ? emailApprovalStatus === 'rejected'
            ? 'rejected_approval'
            : 'pending_approval'
          : 'offline'
      );
      return;
    }

    setApprovedEmailSession(user, true);
    const expectedMemberWsId =
      !isMasterAdminEmail(user.email) &&
      ownApprovalRecord?.masterWorkspaceId &&
      toValidDocId(ownApprovalRecord.masterWorkspaceId) !==
        toValidDocId(user.uid)
        ? toValidDocId(ownApprovalRecord.masterWorkspaceId)
        : '';
    const needsResolve =
      !workspaceCtx ||
      (workspaceCtx.role !== 'child_master' &&
        expectedMemberWsId !== '' &&
        workspaceCtx.workspaceId !== expectedMemberWsId);

    if (needsResolve) {
      let cancelled = false;
      const wasPendingLive = !workspaceCtx && !isMasterAdminEmail(user.email);
      void resolveWorkspaceContext(
        user,
        activeChildOverrideRef.current,
        ownApprovalRecord
      )
        .then((ctx) => {
          if (cancelled) return;
          if (activeScopeIdRef.current !== ctx.workspaceId) {
            clearPendingWriteTimers();
            resetFirestoreSyncCaches();
            setApprovedEmailSession(user, true);
            legacyCleanedWorkspacesRef.current.clear();
            activeUidRef.current = user.uid;
            activeScopeIdRef.current = ctx.workspaceId;
            onWorkspaceScopeChangeRef.current(ctx.workspaceId);
          }
          setWorkspaceCtx(ctx);
          setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
          if (wasPendingLive) {
            showToastRef.current(
              'ईमेल स्वीकृत हो गया! Master डेटा अभी सिंक हो रहा है',
              'Email approved! Syncing Master workspace data now'
            );
          }
        })
        .catch((err) => {
          console.warn('Workspace resolution after approval failed:', err);
        });
      return () => {
        cancelled = true;
      };
    }
  }, [
    user,
    isEmailApproved,
    emailApprovalStatus,
    ownApprovalRecord,
    workspaceCtx,
    clearPendingWriteTimers,
  ]);

  // Update offline/online sync indicator cleanly
  useEffect(() => {
    if (!isOnline) {
      setSyncStatus('offline');
    } else if (!user) {
      setSyncStatus('auth_required');
    } else if (!isEmailApproved) {
      setSyncStatus(
        emailApprovalStatus === 'rejected'
          ? 'rejected_approval'
          : 'pending_approval'
      );
    } else if (inFlightOpsRef.current === 0) {
      setSyncStatus('synced');
    }
  }, [isOnline, user, isEmailApproved, emailApprovalStatus]);

  // Master Leader subscription to all pending/approved/rejected email approval requests
  useEffect(() => {
    if (!user || !isMasterEmailAdmin) {
      setEmailApprovals([]);
      return;
    }

    const unsub = subscribeToAllEmailApprovals(
      user,
      (records) => {
        setEmailApprovals(records);
      },
      (err) => {
        console.warn('Email approvals subscription error:', err);
      }
    );
    return () => unsub();
  }, [user, isMasterEmailAdmin]);

  // Subscribe to Parent Admin's registered Child Master directory (only when approved & in Parent role)
  useEffect(() => {
    if (!user || !isEmailApproved || !workspaceCtx) return;
    if (workspaceCtx.role !== 'parent') {
      if (workspaceCtx.designatedEmail) {
        setSubMasters([]);
      }
      return;
    }

    const uid = toValidDocId(user.uid);
    const unsub = subscribeToParentSubMasters(
      user,
      (items) => {
        setSubMasters(items);
        saveLocalSubMasterRegistry(uid, items);
      },
      (err) => {
        console.warn('Sub-master list subscription error:', err);
      }
    );
    return () => unsub();
  }, [user, isEmailApproved, workspaceCtx]);

  // Attach real-time Firestore listeners ONLY when email is strictly approved & scoped
  useEffect(() => {
    if (!user || !isEmailApproved || !workspaceCtx) return;

    let cancelled = false;
    let unsubWorkspace: (() => void) | null = null;
    const targetCtx = workspaceCtx;

    const startRealtime = async () => {
      try {
        setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
        const ctx = await ensureWorkspaceAndSeedIfNeeded(
          user,
          stateRef.current,
          targetCtx
        );
        if (cancelled) return;

        // Immediately pull full Master/workspace snapshot so newly approved devices hydrate without reload
        const hydrated = await pullWorkspaceSnapshotOnce(user, ctx);
        if (cancelled) return;

        setState((prev) => {
          const ws = hydrated.workspace;
          const nextLeaders =
            ws && Array.isArray(ws.leaders) ? ws.leaders : prev.leaders;
          const nextActiveLeader = nextLeaders.includes(prev.activeLeader)
            ? prev.activeLeader
            : nextLeaders[0] || '';
          const nextMembers =
            (ws && ws.leaderMembers) || prev.leaderMembers || {};
          const activeMembersList = nextActiveLeader
            ? nextMembers[nextActiveLeader] || [nextActiveLeader]
            : [];
          const nextActiveMember =
            prev.activeMember && activeMembersList.includes(prev.activeMember)
              ? prev.activeMember
              : activeMembersList[0] || '';

          const pendingProspects = pendingProspectMapRef.current;
          const mergedProspects = hydrated.prospects.map((rp) => {
            const pending = pendingProspects.get(rp.id);
            if (pending && (pending.editedAt ?? 0) >= (rp.editedAt ?? 0)) {
              return pending;
            }
            return rp;
          });
          for (const [id, pending] of pendingProspects.entries()) {
            if (!mergedProspects.some((item) => item.id === id)) {
              mergedProspects.push(pending);
            }
          }
          mergedProspects.sort(
            (a, b) => (a.slotNumber ?? 999999) - (b.slotNumber ?? 999999)
          );

          const pendingTraining = pendingTrainingMapRef.current;
          const mergedTraining = { ...hydrated.trainingRecords };
          for (const [tName, tRec] of pendingTraining.entries()) {
            const remoteRec = mergedTraining[tName];
            if (!remoteRec || (tRec.editedAt ?? 0) >= (remoteRec.editedAt ?? 0)) {
              mergedTraining[tName] = tRec;
            }
          }

          return {
            ...prev,
            ...(ws
              ? {
                  challengeStartDate:
                    ws.challengeStartDate || prev.challengeStartDate,
                  leaders: nextLeaders,
                  activeLeader: nextActiveLeader,
                  activeMember: nextActiveMember,
                  leaderPins: ws.leaderPins || prev.leaderPins,
                  leaderMembers: nextMembers,
                  completedTrainees:
                    ws.completedTrainees || prev.completedTrainees,
                  spreadsheetId: ws.spreadsheetId ?? prev.spreadsheetId,
                  spreadsheetTitle: ws.spreadsheetTitle ?? prev.spreadsheetTitle,
                }
              : {}),
            prospects: mergedProspects,
            dailyLogs: hydrated.dailyLogs,
            trainingRecords: mergedTraining,
            memberAttendance: hydrated.memberAttendance,
            lastSyncedAt: new Date().toISOString(),
          };
        });
        setSyncStatus(navigator.onLine ? 'synced' : 'offline');

        unsubWorkspace = subscribeToWorkspaceRealtime(
          user,
          {
            onWorkspaceUpdate: (ws) => {
              setSyncStatus(navigator.onLine ? 'synced' : 'offline');
              setState((prev) => {
                const nextLeaders = Array.isArray(ws.leaders)
                  ? ws.leaders
                  : prev.leaders;
                const nextActiveLeader = nextLeaders.includes(prev.activeLeader)
                  ? prev.activeLeader
                  : nextLeaders[0] || '';
                const nextMembers =
                  ws.leaderMembers || prev.leaderMembers || {};
                const activeMembersList = nextActiveLeader
                  ? nextMembers[nextActiveLeader] || [nextActiveLeader]
                  : [];
                const nextActiveMember =
                  prev.activeMember && activeMembersList.includes(prev.activeMember)
                    ? prev.activeMember
                    : activeMembersList[0] || '';
                return {
                  ...prev,
                  challengeStartDate:
                    ws.challengeStartDate || prev.challengeStartDate,
                  leaders: nextLeaders,
                  activeLeader: nextActiveLeader,
                  activeMember: nextActiveMember,
                  leaderPins: ws.leaderPins || prev.leaderPins,
                  leaderMembers: nextMembers,
                  completedTrainees:
                    ws.completedTrainees || prev.completedTrainees,
                  spreadsheetId: ws.spreadsheetId ?? prev.spreadsheetId,
                  spreadsheetTitle: ws.spreadsheetTitle ?? prev.spreadsheetTitle,
                  lastSyncedAt: new Date().toISOString(),
                };
              });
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
    };
  }, [user, isEmailApproved, workspaceCtx, setState, stateRef, handleFirestoreMutationError]);

  // One-time cleanup of untouched legacy pre-seeded leader names / demo trainee after snapshots load
  useEffect(() => {
    if (!user || !isEmailApproved || !workspaceCtx) return;
    const wsId = workspaceCtx.workspaceId;
    if (legacyCleanedWorkspacesRef.current.has(wsId)) return;
    if (!areWorkspaceSnapshotsReady(wsId)) return;

    legacyCleanedWorkspacesRef.current.add(wsId);
    const { cleaned, changed, removedDemoTrainee } =
      stripUnusedLegacySeedLeaders(state);
    if (!changed) return;

    stateRef.current = cleaned;
    setState(cleaned);
    void syncWorkspaceConfig(user, cleaned).catch(() => {});
    if (removedDemoTrainee) {
      void deleteTrainingDoc(user, 'Neha Gupta').catch(() => {});
    }
  }, [state, user, isEmailApproved, workspaceCtx, setState, stateRef]);

  const flushPendingWrites = useCallback(async () => {
    if (!user || !isEmailApprovedRef.current) return;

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

  // Debounced / tracked Firestore write helpers (strictly blocked unless email is approved)
  const syncWorkspaceConfigNow = useCallback(
    async (nextState: AppState) => {
      if (!user || !isEmailApprovedRef.current) return;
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
      if (!user || !isEmailApprovedRef.current) return;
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
        if (!isEmailApprovedRef.current) {
          pendingProspectMapRef.current.delete(stamped.id);
          return;
        }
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
      if (!user || !isEmailApprovedRef.current || prospects.length === 0) return;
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
      if (!user || !isEmailApprovedRef.current) return;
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
      if (!user || !isEmailApprovedRef.current) return;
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
      if (!user || !isEmailApprovedRef.current) return;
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
      if (!user || !isEmailApprovedRef.current) return;
      const stamped: TraineeRecord = { ...rec, editedAt: Date.now() };
      if (immediate) {
        pendingTrainingMapRef.current.delete(traineeName);
        if (
          pendingTrainingMapRef.current.size === 0 &&
          pendingTrainingTimerRef.current !== null
        ) {
          window.clearTimeout(pendingTrainingTimerRef.current);
          pendingTrainingTimerRef.current = null;
        }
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
        const entries = Array.from(pendingTrainingMapRef.current.entries());
        pendingTrainingMapRef.current.clear();
        if (!isEmailApprovedRef.current || entries.length === 0) {
          return;
        }
        beginSyncOp();
        void Promise.all(
          entries.map(([tName, latest]) => upsertTrainingDoc(user, tName, latest))
        )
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
      if (!user || !isEmailApprovedRef.current) return;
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
      if (!user || !isEmailApprovedRef.current) return true;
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

  const handleFirebaseSignIn = useCallback(async () => {
    setIsLoggingIn(true);
    try {
      const authed = await firebaseGoogleSignIn();
      if (authed) {
        const approvalRec = await ensureAndFetchOwnEmailApproval(authed);
        if (approvalRec.status !== 'approved') {
          clearPendingWriteTimers();
          resetFirestoreSyncCaches();
          setApprovedEmailSession(authed, false);
          legacyCleanedWorkspacesRef.current.clear();
          activeUidRef.current = authed.uid;
          if (activeScopeIdRef.current !== null) {
            activeScopeIdRef.current = null;
            onWorkspaceScopeChangeRef.current(null);
          }
          setActiveChildOverrideId(null);
          setOwnApprovalRecord(approvalRec);
          setUser(authed);
          setWorkspaceCtx(null);
          setSyncStatus(
            navigator.onLine
              ? approvalRec.status === 'rejected'
                ? 'rejected_approval'
                : 'pending_approval'
              : 'offline'
          );
          showToastRef.current(
            approvalRec.status === 'rejected'
              ? `${authed.email} स्वीकृत नहीं है — Firestore सिंक बंद है`
              : `${authed.email} अभी Pending Approval में है — Master Leader की स्वीकृति आवश्यक है`,
            approvalRec.status === 'rejected'
              ? `${authed.email} is not approved — Firestore sync is disabled`
              : `${authed.email} landed in Pending state — Master Leader approval required for Firestore sync`
          );
          return;
        }

        setApprovedEmailSession(authed, true);
        const ctx = await resolveWorkspaceContext(authed, null, approvalRec);
        if (
          activeUidRef.current !== authed.uid ||
          activeScopeIdRef.current !== ctx.workspaceId
        ) {
          clearPendingWriteTimers();
          resetFirestoreSyncCaches();
          setApprovedEmailSession(authed, true);
          legacyCleanedWorkspacesRef.current.clear();
          activeUidRef.current = authed.uid;
          activeScopeIdRef.current = ctx.workspaceId;
          setActiveChildOverrideId(null);
          onWorkspaceScopeChangeRef.current(ctx.workspaceId);
        }
        setOwnApprovalRecord(approvalRec);
        setUser(authed);
        setWorkspaceCtx(ctx);
        setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
        showToastRef.current(
          ctx.role === 'child_master'
            ? `${authed.email} · Child Master (${ctx.childMasterName}) सक्रिय`
            : `${authed.email} से साइन इन सफल`,
          ctx.role === 'child_master'
            ? `Signed in as Child Master: ${ctx.childMasterName}`
            : `Signed in as ${authed.email}`
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Google Sign-In failed';
      showToastRef.current(msg, msg);
    } finally {
      setIsLoggingIn(false);
    }
  }, [clearPendingWriteTimers]);

  const handleGoogleLogin = useCallback(async () => {
    setIsLoggingIn(true);
    try {
      const res = await googleSignIn();
      if (res) {
        const approvalRec = await ensureAndFetchOwnEmailApproval(res.user);
        if (approvalRec.status !== 'approved') {
          clearPendingWriteTimers();
          resetFirestoreSyncCaches();
          setApprovedEmailSession(res.user, false);
          legacyCleanedWorkspacesRef.current.clear();
          activeUidRef.current = res.user.uid;
          if (activeScopeIdRef.current !== null) {
            activeScopeIdRef.current = null;
            onWorkspaceScopeChangeRef.current(null);
          }
          setActiveChildOverrideId(null);
          setOwnApprovalRecord(approvalRec);
          setUser(res.user);
          setWorkspaceCtx(null);
          setHasWorkspaceToken(Boolean(res.accessToken));
          setSyncStatus(
            navigator.onLine
              ? approvalRec.status === 'rejected'
                ? 'rejected_approval'
                : 'pending_approval'
              : 'offline'
          );
          showToastRef.current(
            `${res.user.email} अभी Pending Approval में है — Master Leader स्वीकृति तक Firestore सिंक बंद है`,
            `${res.user.email} is Pending Approval — Firestore sync stays disabled until Master Leader approves`
          );
          return;
        }

        setApprovedEmailSession(res.user, true);
        const ctx = await resolveWorkspaceContext(res.user, null, approvalRec);
        if (
          activeUidRef.current !== res.user.uid ||
          activeScopeIdRef.current !== ctx.workspaceId
        ) {
          clearPendingWriteTimers();
          resetFirestoreSyncCaches();
          setApprovedEmailSession(res.user, true);
          legacyCleanedWorkspacesRef.current.clear();
          activeUidRef.current = res.user.uid;
          activeScopeIdRef.current = ctx.workspaceId;
          setActiveChildOverrideId(null);
          onWorkspaceScopeChangeRef.current(ctx.workspaceId);
        }
        setOwnApprovalRecord(approvalRec);
        setUser(res.user);
        setWorkspaceCtx(ctx);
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
  }, [clearPendingWriteTimers]);

  const handleGoogleLogout = useCallback(async () => {
    try {
      await flushPendingWrites();
      clearPendingWriteTimers();
      await logout();
      resetFirestoreSyncCaches();
      legacyCleanedWorkspacesRef.current.clear();
      activeUidRef.current = null;
      activeScopeIdRef.current = null;
      setActiveChildOverrideId(null);
      onWorkspaceScopeChangeRef.current(null);
      setOwnApprovalRecord(null);
      setEmailApprovals([]);
      setUser(null);
      setWorkspaceCtx(null);
      setSubMasters(loadLocalSubMasterRegistry(null));
      setHasWorkspaceToken(false);
      setSyncStatus('auth_required');
      showToastRef.current('Google से साइन आउट हो गए', 'Signed out of Google');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Google Sign-Out failed';
      showToastRef.current(message, message);
    }
  }, [flushPendingWrites, clearPendingWriteTimers]);

  const registerChildMaster = useCallback(
    async (input: {
      name: string;
      designatedEmail?: string;
      childPin: string;
    }): Promise<SubMasterAccount | null> => {
      if (workspaceCtx?.role === 'child_master' || activeChildOverrideRef.current) {
        showToastRef.current(
          'केवल Parent Master Admin ही नया Child Master बना सकते हैं',
          'Only Parent Master Admin can register Child Master accounts'
        );
        return null;
      }

      const cleanName = input.name.trim();
      const cleanPin = input.childPin.trim();
      const cleanEmail = (input.designatedEmail || '').trim().toLowerCase();

      if (!cleanName || cleanPin.length < 4) {
        showToastRef.current(
          'कृपया नाम और कम से कम 4 अंकों का Child PIN दर्ज करें',
          'Please enter Child Master name and at least a 4-character PIN'
        );
        return null;
      }

      if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        showToastRef.current(
          'कृपया सही Google ईमेल दर्ज करें या खाली छोड़ें',
          'Please enter a valid Google email or leave it blank'
        );
        return null;
      }

      if (user && isVerifiedGoogleUser(user)) {
        if (!isEmailApprovedRef.current) {
          showToastRef.current(
            'क्लाउड सिंक के लिए पहले Master Leader से ईमेल स्वीकृति आवश्यक है',
            'Your email is pending Master Leader approval before cloud operations can run'
          );
          return null;
        }
        beginSyncOp();
        try {
          const created = await createSubMasterAccountDoc(user, stateRef.current, {
            name: cleanName,
            designatedEmail: cleanEmail,
            childPin: cleanPin,
          });
          setSubMasters((prev) => {
            const next = [created, ...prev.filter((i) => i.id !== created.id)];
            saveLocalSubMasterRegistry(toValidDocId(user.uid), next);
            return next;
          });
          endSyncOp(false);
          showToastRef.current(
            `Child Master "${cleanName}" रजिस्टर हो गया (अलग वर्कस्पेस तैयार)`,
            `Registered Child Master "${cleanName}" with isolated workspace`
          );
          return created;
        } catch (err) {
          endSyncOp(true);
          const msg = err instanceof Error ? err.message : 'Failed to register Child Master';
          showToastRef.current(msg, msg);
          return null;
        }
      }

      if (cleanEmail) {
        showToastRef.current(
          'अलग Google ईमेल लिंक करने के लिए कृपया पहले Google से साइन इन करें',
          'Sign in with Google first to designate a separate Google email for a Child Master'
        );
        return null;
      }

      const localId = toValidDocId(
        `sub_local_${Date.now().toString(36)}_${Math.floor(Math.random() * 10000)}`
      );
      const localItem: SubMasterAccount = {
        id: localId,
        parentOwnerId: 'guest',
        parentWorkspaceId: 'guest',
        name: cleanName,
        designatedEmail: '',
        childPin: cleanPin,
        status: 'active',
        createdAtMs: Date.now(),
      };
      setSubMasters((prev) => {
        const next = [localItem, ...prev];
        saveLocalSubMasterRegistry(null, next);
        return next;
      });
      showToastRef.current(
        `Child Master "${cleanName}" लोकल आइसोलेटेड वर्कस्पेस में जोड़ा गया`,
        `Added Child Master "${cleanName}" with isolated local workspace`
      );
      return localItem;
    },
    [user, workspaceCtx, stateRef, beginSyncOp, endSyncOp]
  );

  const toggleChildMasterStatus = useCallback(
    async (childId: string) => {
      const target = subMasters.find((s) => s.id === childId);
      if (!target) return;
      const nextStatus: SubMasterStatus =
        target.status === 'active' ? 'revoked' : 'active';

      if (user && isVerifiedGoogleUser(user)) {
        if (!isEmailApprovedRef.current) return;
        beginSyncOp();
        try {
          await updateSubMasterAccountStatusDoc(user, target, nextStatus);
          setSubMasters((prev) => {
            const next = prev.map((s) =>
              s.id === childId ? { ...s, status: nextStatus } : s
            );
            saveLocalSubMasterRegistry(toValidDocId(user.uid), next);
            return next;
          });
          endSyncOp(false);
          showToastRef.current(
            nextStatus === 'active'
              ? `${target.name} सक्रिय किया गया`
              : `${target.name} का एक्सेस रद्द किया गया`,
            nextStatus === 'active'
              ? `Activated ${target.name}`
              : `Revoked access for ${target.name}`
          );
        } catch (err) {
          endSyncOp(true);
          handleFirestoreMutationError(err);
        }
        return;
      }

      setSubMasters((prev) => {
        const next = prev.map((s) =>
          s.id === childId ? { ...s, status: nextStatus } : s
        );
        saveLocalSubMasterRegistry(null, next);
        return next;
      });
    },
    [subMasters, user, beginSyncOp, endSyncOp, handleFirestoreMutationError]
  );

  const removeChildMaster = useCallback(
    async (childId: string) => {
      if (user && isVerifiedGoogleUser(user)) {
        if (!isEmailApprovedRef.current) return;
        beginSyncOp();
        try {
          await deleteSubMasterAccountDoc(user, childId);
          setSubMasters((prev) => {
            const next = prev.filter((s) => s.id !== childId);
            saveLocalSubMasterRegistry(toValidDocId(user.uid), next);
            return next;
          });
          endSyncOp(false);
          showToastRef.current(
            'Child Master अकाउंट हटाया गया',
            'Removed Child Master account'
          );
        } catch (err) {
          endSyncOp(true);
          handleFirestoreMutationError(err);
        }
        return;
      }

      setSubMasters((prev) => {
        const next = prev.filter((s) => s.id !== childId);
        saveLocalSubMasterRegistry(null, next);
        return next;
      });
      showToastRef.current(
        'Child Master अकाउंट हटाया गया',
        'Removed Child Master account'
      );
    },
    [user, beginSyncOp, endSyncOp, handleFirestoreMutationError]
  );

  const switchToChildWorkspace = useCallback(
    async (child: SubMasterAccount): Promise<boolean> => {
      if (child.status !== 'active') {
        showToastRef.current(
          'यह Child Master अभी निष्क्रिय है',
          'This Child Master account is currently revoked'
        );
        return false;
      }
      if (child.designatedEmail) {
        showToastRef.current(
          `यह Child Workspace केवल ${child.designatedEmail} के Google Sign-In से खुलेगा (Zero Cross-Access)।`,
          `This Child Workspace is strictly isolated to ${child.designatedEmail}'s Google sign-in.`
        );
        return false;
      }

      await flushPendingWrites();
      clearPendingWriteTimers();
      resetFirestoreSyncCaches();
      legacyCleanedWorkspacesRef.current.clear();

      if (user && isVerifiedGoogleUser(user)) {
        if (!isEmailApprovedRef.current) {
          showToastRef.current(
            'क्लाउड Child Workspace के लिए पहले Master Leader से ईमेल स्वीकृति आवश्यक है',
            'Email approval is required before accessing cloud child workspaces'
          );
          return false;
        }
        setApprovedEmailSession(user, true);
        const nextCtx = await resolveWorkspaceContext(user, child.id);
        if (nextCtx.workspaceId !== child.id) {
          showToastRef.current(
            'Child Workspace सत्यापित नहीं हो सका',
            'Could not verify isolated Child Workspace'
          );
          return false;
        }
        activeScopeIdRef.current = nextCtx.workspaceId;
        setActiveChildOverrideId(child.id);
        onWorkspaceScopeChangeRef.current(nextCtx.workspaceId);
        setWorkspaceCtx(nextCtx);
        return true;
      }

      activeScopeIdRef.current = child.id;
      setActiveChildOverrideId(child.id);
      onWorkspaceScopeChangeRef.current(child.id);
      return true;
    },
    [user, flushPendingWrites, clearPendingWriteTimers]
  );

  const exitChildWorkspace = useCallback(async () => {
    if (workspaceCtx?.role === 'child_master' && workspaceCtx?.designatedEmail) {
      // Email-isolated Child Master cannot switch into a Parent workspace
      return;
    }
    await flushPendingWrites();
    clearPendingWriteTimers();
    resetFirestoreSyncCaches();
    legacyCleanedWorkspacesRef.current.clear();
    setActiveChildOverrideId(null);

    if (user && isVerifiedGoogleUser(user) && isEmailApprovedRef.current) {
      setApprovedEmailSession(user, true);
      const parentCtx = await resolveWorkspaceContext(user, null);
      activeScopeIdRef.current = parentCtx.workspaceId;
      onWorkspaceScopeChangeRef.current(parentCtx.workspaceId);
      setWorkspaceCtx(parentCtx);
      return;
    }

    activeScopeIdRef.current = null;
    onWorkspaceScopeChangeRef.current(null);
  }, [user, workspaceCtx, flushPendingWrites, clearPendingWriteTimers]);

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

  // Backfill legacy approved emails missing masterWorkspaceId (excluding email-isolated Child Masters)
  useEffect(() => {
    if (!user || !isMasterEmailAdmin || emailApprovals.length === 0) return;
    const isolatedChildEmails = new Set(
      subMasters
        .map((s) => (s.designatedEmail || '').trim().toLowerCase())
        .filter(Boolean)
    );
    for (const rec of emailApprovals) {
      if (rec.status !== 'approved') continue;
      if (rec.masterWorkspaceId) continue;
      const emailLower = rec.email.trim().toLowerCase();
      if (
        isolatedChildEmails.has(emailLower) ||
        rec.reviewNote.startsWith('Child Master:')
      ) {
        continue;
      }
      if (backfilledApprovalKeysRef.current.has(rec.emailKey)) continue;
      backfilledApprovalKeysRef.current.add(rec.emailKey);
      void reviewEmailApprovalDoc(user, {
        email: rec.email,
        requesterUid: rec.requesterUid,
        displayName: rec.displayName,
        status: 'approved',
        reviewNote: rec.reviewNote,
        masterWorkspaceId: toValidDocId(user.uid),
      }).catch(() => {
        backfilledApprovalKeysRef.current.delete(rec.emailKey);
      });
    }
  }, [user, isMasterEmailAdmin, emailApprovals, subMasters]);

  const approveEmailAddress = useCallback(
    async (input: {
      email: string;
      requesterUid?: string;
      displayName?: string;
      reviewNote?: string;
      masterWorkspaceId?: string;
    }): Promise<boolean> => {
      if (!user || !isMasterEmailAdmin) {
        showToastRef.current(
          'केवल Master Leader ईमेल स्वीकृत कर सकते हैं',
          'Only Master Leader can approve emails'
        );
        return false;
      }
      const cleanEmailLower = input.email.trim().toLowerCase();
      const isIsolatedChildEmail = subMastersRef.current.some(
        (s) => (s.designatedEmail || '').trim().toLowerCase() === cleanEmailLower
      );
      beginSyncOp();
      try {
        await reviewEmailApprovalDoc(user, {
          ...input,
          masterWorkspaceId: isIsolatedChildEmail
            ? ''
            : input.masterWorkspaceId,
          status: 'approved',
        });
        endSyncOp(false);
        showToastRef.current(
          `${input.email} को Firestore सिंक की अनुमति मिल गई`,
          `Approved ${input.email} for Firestore sync`
        );
        return true;
      } catch (err) {
        endSyncOp(true);
        const msg =
          err instanceof Error ? err.message : 'Failed to approve email';
        showToastRef.current(msg, msg);
        return false;
      }
    },
    [user, isMasterEmailAdmin, beginSyncOp, endSyncOp]
  );

  const rejectEmailAddress = useCallback(
    async (input: {
      email: string;
      requesterUid?: string;
      displayName?: string;
      reviewNote?: string;
    }): Promise<boolean> => {
      if (!user || !isMasterEmailAdmin) {
        showToastRef.current(
          'केवल Master Leader ईमेल अस्वीकृत कर सकते हैं',
          'Only Master Leader can reject emails'
        );
        return false;
      }
      beginSyncOp();
      try {
        await reviewEmailApprovalDoc(user, {
          ...input,
          status: 'rejected',
        });
        endSyncOp(false);
        showToastRef.current(
          `${input.email} का क्लाउड एक्सेस बंद किया गया`,
          `Revoked / rejected Firestore sync for ${input.email}`
        );
        return true;
      } catch (err) {
        endSyncOp(true);
        const msg =
          err instanceof Error ? err.message : 'Failed to reject email';
        showToastRef.current(msg, msg);
        return false;
      }
    },
    [user, isMasterEmailAdmin, beginSyncOp, endSyncOp]
  );

  const deleteEmailApproval = useCallback(
    async (emailKey: string): Promise<void> => {
      if (!user || !isMasterEmailAdmin) return;
      beginSyncOp();
      try {
        await deleteEmailApprovalDoc(user, emailKey);
        endSyncOp(false);
        showToastRef.current(
          'ईमेल रिकॉर्ड हटाया गया',
          'Removed email approval record'
        );
      } catch (err) {
        endSyncOp(true);
        handleFirestoreMutationError(err);
      }
    },
    [user, isMasterEmailAdmin, beginSyncOp, endSyncOp, handleFirestoreMutationError]
  );

  const canUseDriveAndSheets = Boolean(
    user && isVerifiedGoogleUser(user) && hasWorkspaceToken && getAccessToken()
  );

  const activeChildMaster = (() => {
    if (workspaceCtx?.role === 'child_master') {
      return {
        id: workspaceCtx.workspaceId,
        name: workspaceCtx.childMasterName || 'Child Master',
        childPin: workspaceCtx.childMasterPin || '',
        isEmailIsolated: Boolean(workspaceCtx.designatedEmail),
      };
    }
    if (!user && activeChildOverrideId) {
      const found = subMasters.find((s) => s.id === activeChildOverrideId);
      if (found) {
        return {
          id: found.id,
          name: found.name,
          childPin: found.childPin,
          isEmailIsolated: false,
        };
      }
    }
    return null;
  })();

  const isChildMasterMode = Boolean(activeChildMaster);

  return {
    user,
    workspaceCtx,
    ownApprovalRecord,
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
    handleDisconnectSheet,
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
