import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AppState,
  AuthorizedMemberEntry,
  DailyActivityLog,
  FunnelStage,
  MemberAttendanceRecord,
  MemberAttendanceStatus,
  Prospect,
  TraineeRecord,
  Zone,
} from '../types/app';
import { FUNNEL_STAGES } from '../data/constants';
import { auth, db } from './firebaseAuth';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function isFirestoreQuotaError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return /quota\s*(limit\s*)?exceeded|resource-exhausted/i.test(msg);
}

export function isFirestoreOfflineError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return /client is offline|unavailable|network-request-failed/i.test(msg);
}

export function isFirestorePermissionError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return /permission[-_ ]?denied|missing or insufficient permissions/i.test(msg);
}

export function isAdminDeleteOnlyError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return msg.includes('ADMIN_DELETE_ONLY');
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  if (isFirestoreQuotaError(error)) {
    console.warn('Firestore Quota Warning: ', JSON.stringify(errInfo));
  } else {
    console.error('Firestore Error: ', JSON.stringify(errInfo));
  }
  throw new Error(JSON.stringify(errInfo));
}

export const CENTRAL_WORKSPACE_ID = 'pukhraj-team';
export const BOOTSTRAPPED_ADMIN_EMAIL = 'mosampukhraj@gmail.com';

export interface WorkspaceContext {
  workspaceId: string;
  isAdmin: boolean;
  isAuthorizedMember: boolean;
}

const resolvedContextByUid = new Map<string, WorkspaceContext>();
const ensuredWorkspaceKeys = new Set<string>();
const activeTeamEmailsByWorkspace = new Map<string, string[]>();
const knownWorkspaceExistsById = new Set<string>();
const workspaceSnapshotReadyById = new Set<string>();
const knownProspectIdsByWorkspace = new Map<string, Set<string>>();
const prospectSnapshotReadyByWorkspace = new Map<string, boolean>();
const knownDailyLogIdsByWorkspace = new Map<string, Set<string>>();
const dailyLogSnapshotReadyByWorkspace = new Map<string, boolean>();
const knownTrainingDocIdsByWorkspace = new Map<string, Set<string>>();
const trainingSnapshotReadyByWorkspace = new Map<string, boolean>();
const knownMemberAttDocIdsByWorkspace = new Map<string, Set<string>>();
const memberAttSnapshotReadyByWorkspace = new Map<string, boolean>();
let lastActiveUid: string | null = null;

export function resetFirestoreSyncCaches(): void {
  resolvedContextByUid.clear();
  ensuredWorkspaceKeys.clear();
  activeTeamEmailsByWorkspace.clear();
  knownWorkspaceExistsById.clear();
  workspaceSnapshotReadyById.clear();
  knownProspectIdsByWorkspace.clear();
  prospectSnapshotReadyByWorkspace.clear();
  knownDailyLogIdsByWorkspace.clear();
  dailyLogSnapshotReadyByWorkspace.clear();
  knownTrainingDocIdsByWorkspace.clear();
  trainingSnapshotReadyByWorkspace.clear();
  knownMemberAttDocIdsByWorkspace.clear();
  memberAttSnapshotReadyByWorkspace.clear();
  lastActiveUid = null;
}

export function toValidDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `doc_${Date.now()}`;
}

function shortHashId(input: string): string {
  let h1 = 2166136261;
  let h2 = 33554467;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 16777619);
    h2 ^= c + i;
    h2 = Math.imul(h2, 16777619);
  }
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
}

export function toMemberAttendanceDocId(
  date: string,
  leader: string,
  memberName: string
): string {
  const key = `${leader.trim().toLowerCase()}::${memberName.trim().toLowerCase()}`;
  return toValidDocId(`ma_${date}_${shortHashId(key)}`);
}

export function emailToDocKey(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .slice(0, 128);
}

export function toTraineeDocId(traineeName: string): string {
  let hex = '';
  for (let i = 0; i < traineeName.length; i++) {
    hex += traineeName.charCodeAt(i).toString(16).padStart(4, '0');
  }
  return toValidDocId(`tr_${hex}`).slice(0, 128);
}

export function isBootstrappedAdminUser(user: User | null | undefined): boolean {
  return Boolean(
    user &&
      !user.isAnonymous &&
      user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL &&
      user.emailVerified
  );
}

function assertVerifiedUser(user: User | null | undefined): asserts user is User {
  if (!user || user.isAnonymous || !user.emailVerified || !user.email) {
    throw new Error('Verified Google email sign-in is required for Firestore access.');
  }
}

export async function resolveWorkspaceContext(
  user: User
): Promise<WorkspaceContext> {
  assertVerifiedUser(user);
  if (lastActiveUid && lastActiveUid !== user.uid) {
    resetFirestoreSyncCaches();
  }
  lastActiveUid = user.uid;

  const cached = resolvedContextByUid.get(user.uid);
  if (cached) return cached;

  if (isBootstrappedAdminUser(user)) {
    const ctx: WorkspaceContext = {
      workspaceId: CENTRAL_WORKSPACE_ID,
      isAdmin: true,
      isAuthorizedMember: true,
    };
    resolvedContextByUid.set(user.uid, ctx);
    return ctx;
  }

  // Verify explicit authorization in workspaces/pukhraj-team/authorizedMembers
  const cleanEmail = (user.email ?? '').trim().toLowerCase();
  const memberKey = emailToDocKey(cleanEmail);
  try {
    const memberSnap = await getDoc(
      doc(db, 'workspaces', CENTRAL_WORKSPACE_ID, 'authorizedMembers', memberKey)
    );
    if (
      memberSnap.exists() &&
      String(memberSnap.data()?.email || '').toLowerCase() === cleanEmail
    ) {
      const ctx: WorkspaceContext = {
        workspaceId: CENTRAL_WORKSPACE_ID,
        isAdmin: false,
        isAuthorizedMember: true,
      };
      resolvedContextByUid.set(user.uid, ctx);
      return ctx;
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      throw err;
    }
    // Permission denied or unauthorized: fall back cleanly to isolated personal workspace
  }

  const personalCtx: WorkspaceContext = {
    workspaceId: toValidDocId(user.uid),
    isAdmin: false,
    isAuthorizedMember: false,
  };
  resolvedContextByUid.set(user.uid, personalCtx);
  return personalCtx;
}

export function getCachedWorkspaceContext(user: User): WorkspaceContext {
  assertVerifiedUser(user);
  const existing = resolvedContextByUid.get(user.uid);
  if (existing) return existing;
  if (isBootstrappedAdminUser(user)) {
    return {
      workspaceId: CENTRAL_WORKSPACE_ID,
      isAdmin: true,
      isAuthorizedMember: true,
    };
  }
  return {
    workspaceId: toValidDocId(user.uid),
    isAdmin: false,
    isAuthorizedMember: false,
  };
}

export function getWorkspaceId(user: User): string {
  return getCachedWorkspaceContext(user).workspaceId;
}

function clamp(val: string | undefined | null, maxLen: number): string {
  return String(val ?? '').slice(0, maxLen);
}

function clampNum(val: number | undefined | null, min = 0, max = 100000): number {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function sanitizeStage(stage: string): FunnelStage {
  return FUNNEL_STAGES.includes(stage as FunnelStage)
    ? (stage as FunnelStage)
    : 'Name List';
}

function sanitizeZone(zone: string): Zone {
  return zone === 'Done' ? 'Done' : 'Pending';
}

function sanitizeTeamEmails(emails?: string[]): string[] {
  if (!Array.isArray(emails)) return [];
  const unique = Array.from(
    new Set(
      emails
        .map((e) => String(e || '').trim().toLowerCase())
        .filter((e) => e.length >= 3 && e.length <= 150)
    )
  );
  return unique.slice(0, 50);
}

function getTeamEmailsForWorkspace(
  workspaceId: string,
  fallback?: string[]
): string[] | undefined {
  const cached = activeTeamEmailsByWorkspace.get(workspaceId);
  if (cached && cached.length > 0) return cached;
  const cleaned = sanitizeTeamEmails(fallback);
  if (cleaned.length > 0) {
    activeTeamEmailsByWorkspace.set(workspaceId, cleaned);
    return cleaned;
  }
  return undefined;
}

function sanitizeWorkspaceFields(
  state: AppState,
  ownerId: string,
  workspaceId: string
): Record<string, unknown> {
  const safeLeaderPins: Record<string, string> = {};
  Object.entries(state.leaderPins || {})
    .slice(0, 100)
    .forEach(([k, v]) => {
      safeLeaderPins[clamp(k, 100)] = clamp(v, 20);
    });

  const safeLeaderMembers: Record<string, string[]> = {};
  Object.entries(state.leaderMembers || {})
    .slice(0, 100)
    .forEach(([k, arr]) => {
      safeLeaderMembers[clamp(k, 100)] = Array.isArray(arr)
        ? arr.slice(0, 100).map((m) => clamp(m, 100))
        : [];
    });

  const base: Record<string, unknown> = {
    ownerId: toValidDocId(ownerId),
    challengeStartDate: clamp(state.challengeStartDate, 20),
    leaders: (state.leaders || []).slice(0, 100).map((l) => clamp(l, 100)),
    leaderPins: safeLeaderPins,
    leaderMembers: safeLeaderMembers,
    completedTrainees: (state.completedTrainees || [])
      .slice(0, 500)
      .map((t) => clamp(t, 150)),
    spreadsheetId: clamp(state.spreadsheetId || '', 200),
    spreadsheetTitle: clamp(state.spreadsheetTitle || '', 200),
  };

  const teamEmails = getTeamEmailsForWorkspace(workspaceId, state.teamEmails);
  if (teamEmails !== undefined) {
    base.teamEmails = teamEmails;
  }
  return base;
}

function buildProspectPayload(
  p: Prospect,
  ownerId: string,
  workspaceId: string
) {
  const id = toValidDocId(p.id);
  const payload: Record<string, unknown> = {
    id,
    ownerId: toValidDocId(ownerId),
    workspaceId: toValidDocId(workspaceId),
    leader: clamp(p.leader || 'PUKHRAJ', 100) || 'PUKHRAJ',
    member: clamp(p.member || p.leader || 'PUKHRAJ', 100),
    name: clamp(p.name || '', 200),
    phone: clamp(p.phone || '—', 40),
    zone: sanitizeZone(p.zone),
    stage: sanitizeStage(p.stage),
    note: clamp(p.note || '', 1000),
    dateKey: clamp(p.updatedAt || '', 32),
    connectupAt: clamp(p.connectupAt || '', 64),
  };
  if (
    typeof p.slotNumber === 'number' &&
    p.slotNumber >= 1 &&
    p.slotNumber <= 500
  ) {
    payload.slotNumber = Math.floor(p.slotNumber);
  }
  const teamEmails = getTeamEmailsForWorkspace(workspaceId);
  if (teamEmails !== undefined) {
    payload.teamEmails = teamEmails;
  }
  return { id, payload };
}

function buildDailyLogPayload(
  l: DailyActivityLog,
  ownerId: string,
  workspaceId: string
) {
  const id = toValidDocId(l.id);
  const payload: Record<string, unknown> = {
    id,
    ownerId: toValidDocId(ownerId),
    workspaceId: toValidDocId(workspaceId),
    leader: clamp(l.leader || 'PUKHRAJ', 100) || 'PUKHRAJ',
    member: clamp(l.member || l.leader || 'PUKHRAJ', 100),
    date: clamp(l.date || '', 20) || '2026-01-01',
    callsDone: clampNum(l.callsDone),
    infoGiven: clampNum(l.infoGiven),
    detailGiven: clampNum(l.detailGiven),
    plansShown: clampNum(l.plansShown),
    signups: clampNum(l.signups),
    note: clamp(l.note || '', 1000),
    createdAtLabel: clamp(l.createdAt || '', 64),
  };
  const teamEmails = getTeamEmailsForWorkspace(workspaceId);
  if (teamEmails !== undefined) {
    payload.teamEmails = teamEmails;
  }
  return { id, payload };
}

function buildTrainingPayload(
  traineeName: string,
  rec: TraineeRecord,
  ownerId: string,
  workspaceId: string
) {
  const docId = toTraineeDocId(traineeName);
  const safeLog: Record<string, { trainer: string; done: boolean }> = {};
  Object.entries(rec.log || {})
    .slice(0, 50)
    .forEach(([k, v]) => {
      safeLog[clamp(k, 50)] = {
        trainer: clamp(v?.trainer || '', 100),
        done: Boolean(v?.done),
      };
    });

  const safeC1: Record<string, string> = {};
  Object.entries(rec.c1 || {})
    .slice(0, 100)
    .forEach(([k, v]) => {
      safeC1[clamp(k, 20)] = clamp(v, 32);
    });

  const safeC2: Record<string, string> = {};
  Object.entries(rec.c2 || {})
    .slice(0, 100)
    .forEach(([k, v]) => {
      safeC2[clamp(k, 20)] = clamp(v, 32);
    });

  const payload: Record<string, unknown> = {
    traineeName: clamp(traineeName, 150),
    ownerId: toValidDocId(ownerId),
    workspaceId: toValidDocId(workspaceId),
    log: safeLog,
    c1: safeC1,
    c2: safeC2,
  };
  const teamEmails = getTeamEmailsForWorkspace(workspaceId);
  if (teamEmails !== undefined) {
    payload.teamEmails = teamEmails;
  }

  return { docId, payload };
}

function sanitizeMemberAttendanceStatus(status: string): MemberAttendanceStatus {
  return status === 'Present' ? 'Present' : 'Absent';
}

function buildMemberAttendancePayload(
  rec: MemberAttendanceRecord,
  ownerId: string,
  workspaceId: string
) {
  const id = toValidDocId(
    rec.id || toMemberAttendanceDocId(rec.date, rec.leader, rec.memberName)
  );
  const payload: Record<string, unknown> = {
    id,
    ownerId: toValidDocId(ownerId),
    workspaceId: toValidDocId(workspaceId),
    leader: clamp(rec.leader || 'PUKHRAJ', 100) || 'PUKHRAJ',
    memberName: clamp(rec.memberName || rec.leader || 'Member', 100) || 'Member',
    date: clamp(rec.date || '2026-01-01', 20) || '2026-01-01',
    status: sanitizeMemberAttendanceStatus(rec.status),
    note: clamp(rec.note || '', 300),
    markedAt: clamp(rec.markedAt || '', 64),
  };
  const teamEmails = getTeamEmailsForWorkspace(workspaceId);
  if (teamEmails !== undefined) {
    payload.teamEmails = teamEmails;
  }
  return { id, payload };
}

export interface WorkspaceRealtimeCallbacks {
  onWorkspaceUpdate: (data: {
    challengeStartDate?: string;
    leaders?: string[];
    leaderPins?: Record<string, string>;
    leaderMembers?: Record<string, string[]>;
    completedTrainees?: string[];
    teamEmails?: string[];
    spreadsheetId?: string;
    spreadsheetTitle?: string;
  }) => void;
  onProspectsUpdate: (prospects: Prospect[]) => void;
  onDailyLogsUpdate: (logs: DailyActivityLog[]) => void;
  onTrainingRecordsUpdate: (records: Record<string, TraineeRecord>) => void;
  onMemberAttendanceUpdate?: (records: MemberAttendanceRecord[]) => void;
}

export async function ensureWorkspaceAndSeedIfNeeded(
  user: User,
  localState: AppState
): Promise<WorkspaceContext> {
  const ctx = await resolveWorkspaceContext(user);
  const { workspaceId } = ctx;
  const sessionKey = `${workspaceId}::${user.uid}`;
  if (ensuredWorkspaceKeys.has(sessionKey)) {
    return ctx;
  }

  const wsPath = `workspaces/${workspaceId}`;
  const wsRef = doc(db, 'workspaces', workspaceId);

  let wsSnap;
  try {
    wsSnap = await getDoc(wsRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, wsPath);
  }

  if (!wsSnap.exists()) {
    const baseFields = sanitizeWorkspaceFields(localState, user.uid, workspaceId);
    try {
      await setDoc(wsRef, {
        ...baseFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      knownWorkspaceExistsById.add(workspaceId);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, wsPath);
    }

    if (localState.prospects.length > 0) {
      await batchUpsertProspectDocs(user, localState.prospects);
    }
    for (const log of localState.dailyLogs) {
      await upsertDailyLogDoc(user, log);
    }
    for (const [traineeName, rec] of Object.entries(
      localState.trainingRecords || {}
    )) {
      await upsertTrainingDoc(user, traineeName, rec);
    }
  } else {
    knownWorkspaceExistsById.add(workspaceId);
    const data = wsSnap.data();
    const remoteEmails = sanitizeTeamEmails(data?.teamEmails);
    if (remoteEmails.length > 0) {
      activeTeamEmailsByWorkspace.set(workspaceId, remoteEmails);
    } else {
      activeTeamEmailsByWorkspace.delete(workspaceId);
    }
  }

  workspaceSnapshotReadyById.add(workspaceId);
  ensuredWorkspaceKeys.add(sessionKey);
  return ctx;
}

export function subscribeToWorkspaceRealtime(
  user: User,
  callbacks: WorkspaceRealtimeCallbacks,
  onSyncError?: (err: Error) => void,
  explicitCtx?: WorkspaceContext
): Unsubscribe {
  assertVerifiedUser(user);
  const ctx = explicitCtx || getCachedWorkspaceContext(user);
  const { workspaceId, isAdmin, isAuthorizedMember } = ctx;

  const wsPath = `workspaces/${workspaceId}`;
  const prospectsPath = `${wsPath}/prospects`;
  const logsPath = `${wsPath}/dailyLogs`;
  const trainingPath = `${wsPath}/trainingRecords`;
  const memberAttPath = `${wsPath}/memberAttendance`;

  const extractEditedMs = (rawUpdatedAt: unknown): number | undefined => {
    if (
      rawUpdatedAt &&
      typeof rawUpdatedAt === 'object' &&
      'toMillis' in rawUpdatedAt &&
      typeof (rawUpdatedAt as { toMillis?: unknown }).toMillis === 'function'
    ) {
      return (rawUpdatedAt as { toMillis: () => number }).toMillis();
    }
    return undefined;
  };

  const unsubWs = onSnapshot(
    doc(db, 'workspaces', workspaceId),
    (snapshot) => {
      workspaceSnapshotReadyById.add(workspaceId);
      if (!snapshot.exists()) {
        knownWorkspaceExistsById.delete(workspaceId);
        return;
      }
      knownWorkspaceExistsById.add(workspaceId);
      const data = snapshot.data();
      const teamEmails = sanitizeTeamEmails(data.teamEmails);
      if (teamEmails.length > 0) {
        activeTeamEmailsByWorkspace.set(workspaceId, teamEmails);
      } else {
        activeTeamEmailsByWorkspace.delete(workspaceId);
      }
      callbacks.onWorkspaceUpdate({
        challengeStartDate: data.challengeStartDate,
        leaders: Array.isArray(data.leaders) ? data.leaders : undefined,
        leaderPins:
          data.leaderPins && typeof data.leaderPins === 'object'
            ? data.leaderPins
            : undefined,
        leaderMembers:
          data.leaderMembers && typeof data.leaderMembers === 'object'
            ? data.leaderMembers
            : undefined,
        completedTrainees: Array.isArray(data.completedTrainees)
          ? data.completedTrainees
          : undefined,
        teamEmails: Array.isArray(data.teamEmails) ? teamEmails : undefined,
        spreadsheetId:
          typeof data.spreadsheetId === 'string'
            ? data.spreadsheetId
            : undefined,
        spreadsheetTitle:
          typeof data.spreadsheetTitle === 'string'
            ? data.spreadsheetTitle
            : undefined,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, wsPath);
      } catch (err) {
        onSyncError?.(err instanceof Error ? err : new Error(String(err)));
      }
    }
  );

  const buildScopedQuery = (
    subcollection:
      | 'prospects'
      | 'dailyLogs'
      | 'trainingRecords'
      | 'memberAttendance'
  ) => {
    const colRef = collection(db, 'workspaces', workspaceId, subcollection);
    if (isAdmin || workspaceId !== CENTRAL_WORKSPACE_ID) {
      return colRef;
    }
    if (isAuthorizedMember) {
      const guardField =
        subcollection === 'trainingRecords' ? 'traineeName' : 'leader';
      return query(colRef, where(guardField, '>=', ''));
    }
    return query(colRef, where('ownerId', '==', user.uid));
  };

  const unsubProspects = onSnapshot(
    buildScopedQuery('prospects'),
    (snapshot) => {
      const idSet = new Set<string>();
      const list: Prospect[] = snapshot.docs.map((d) => {
        idSet.add(d.id);
        const data = d.data();
        return {
          id: String(data.id || d.id),
          leader: String(data.leader || 'PUKHRAJ'),
          member: data.member ? String(data.member) : undefined,
          name: String(data.name || ''),
          phone: String(data.phone || '—'),
          zone: sanitizeZone(String(data.zone || 'Pending')),
          stage: sanitizeStage(String(data.stage || 'Name List')),
          note: String(data.note || ''),
          updatedAt: String(data.dateKey || ''),
          connectupAt: data.connectupAt ? String(data.connectupAt) : undefined,
          slotNumber:
            typeof data.slotNumber === 'number' ? data.slotNumber : undefined,
          editedAt: extractEditedMs(data.updatedAt),
        };
      });
      knownProspectIdsByWorkspace.set(workspaceId, idSet);
      prospectSnapshotReadyByWorkspace.set(workspaceId, true);
      callbacks.onProspectsUpdate(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, prospectsPath);
      } catch (err) {
        onSyncError?.(err instanceof Error ? err : new Error(String(err)));
      }
    }
  );

  const unsubLogs = onSnapshot(
    buildScopedQuery('dailyLogs'),
    (snapshot) => {
      const idSet = new Set<string>();
      const list: DailyActivityLog[] = snapshot.docs.map((d) => {
        idSet.add(d.id);
        const data = d.data();
        return {
          id: String(data.id || d.id),
          leader: String(data.leader || 'PUKHRAJ'),
          member: data.member ? String(data.member) : undefined,
          date: String(data.date || ''),
          callsDone: Number(data.callsDone || 0),
          infoGiven: Number(data.infoGiven || 0),
          detailGiven:
            typeof data.detailGiven === 'number' ? data.detailGiven : 0,
          plansShown: Number(data.plansShown || 0),
          signups: Number(data.signups || 0),
          note: String(data.note || ''),
          createdAt: String(data.createdAtLabel || ''),
          editedAt: extractEditedMs(data.updatedAt),
        };
      });
      knownDailyLogIdsByWorkspace.set(workspaceId, idSet);
      dailyLogSnapshotReadyByWorkspace.set(workspaceId, true);
      callbacks.onDailyLogsUpdate(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, logsPath);
      } catch (err) {
        onSyncError?.(err instanceof Error ? err : new Error(String(err)));
      }
    }
  );

  const unsubTraining = onSnapshot(
    buildScopedQuery('trainingRecords'),
    (snapshot) => {
      const idSet = new Set<string>();
      const map: Record<string, TraineeRecord> = {};
      snapshot.docs.forEach((d) => {
        idSet.add(d.id);
        const data = d.data();
        const name = String(data.traineeName || d.id);
        const c1Num: Record<number, string> = {};
        Object.entries((data.c1 as Record<string, string>) || {}).forEach(
          ([k, v]) => {
            const idx = Number(k);
            if (!Number.isNaN(idx)) c1Num[idx] = String(v);
          }
        );
        const c2Num: Record<number, string> = {};
        Object.entries((data.c2 as Record<string, string>) || {}).forEach(
          ([k, v]) => {
            const idx = Number(k);
            if (!Number.isNaN(idx)) c2Num[idx] = String(v);
          }
        );
        map[name] = {
          log: (data.log as TraineeRecord['log']) || {},
          c1: c1Num,
          c2: c2Num,
          editedAt: extractEditedMs(data.updatedAt),
        };
      });
      knownTrainingDocIdsByWorkspace.set(workspaceId, idSet);
      trainingSnapshotReadyByWorkspace.set(workspaceId, true);
      callbacks.onTrainingRecordsUpdate(map);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, trainingPath);
      } catch (err) {
        onSyncError?.(err instanceof Error ? err : new Error(String(err)));
      }
    }
  );

  const unsubMemberAtt = onSnapshot(
    buildScopedQuery('memberAttendance'),
    (snapshot) => {
      const idSet = new Set<string>();
      const list: MemberAttendanceRecord[] = snapshot.docs.map((d) => {
        idSet.add(d.id);
        const data = d.data();
        return {
          id: String(data.id || d.id),
          date: String(data.date || ''),
          leader: String(data.leader || 'PUKHRAJ'),
          memberName: String(data.memberName || ''),
          status: sanitizeMemberAttendanceStatus(String(data.status || 'Absent')),
          note: data.note ? String(data.note) : '',
          markedAt: String(data.markedAt || ''),
          editedAt: extractEditedMs(data.updatedAt),
        };
      });
      knownMemberAttDocIdsByWorkspace.set(workspaceId, idSet);
      memberAttSnapshotReadyByWorkspace.set(workspaceId, true);
      callbacks.onMemberAttendanceUpdate?.(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, memberAttPath);
      } catch (err) {
        onSyncError?.(err instanceof Error ? err : new Error(String(err)));
      }
    }
  );

  return () => {
    unsubWs();
    unsubProspects();
    unsubLogs();
    unsubTraining();
    unsubMemberAtt();
  };
}

export async function syncWorkspaceConfig(
  user: User,
  state: AppState
): Promise<void> {
  assertVerifiedUser(user);
  const ctx = getCachedWorkspaceContext(user);
  const { workspaceId, isAdmin } = ctx;
  const path = `workspaces/${workspaceId}`;
  const ref = doc(db, 'workspaces', workspaceId);
  const fields = sanitizeWorkspaceFields(state, user.uid, workspaceId);

  try {
    let exists: boolean;
    if (workspaceSnapshotReadyById.has(workspaceId)) {
      exists = knownWorkspaceExistsById.has(workspaceId);
    } else {
      const snap = await getDoc(ref);
      exists = snap.exists();
    }

    if (!exists) {
      await setDoc(ref, {
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      knownWorkspaceExistsById.add(workspaceId);
    } else if (workspaceId === CENTRAL_WORKSPACE_ID && !isAdmin) {
      // Authorized Tier 2 collaborator updates only Tier-2-allowed central workspace fields (never leaderPins/teamEmails)
      await updateDoc(ref, {
        challengeStartDate: fields.challengeStartDate,
        leaders: fields.leaders,
        leaderMembers: fields.leaderMembers,
        completedTrainees: fields.completedTrainees,
        spreadsheetId: fields.spreadsheetId,
        spreadsheetTitle: fields.spreadsheetTitle,
        updatedAt: serverTimestamp(),
      });
    } else {
      const { ownerId: _ignoredOwner, ...updatable } = fields;
      await updateDoc(ref, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function upsertProspectDoc(
  user: User,
  prospect: Prospect
): Promise<void> {
  assertVerifiedUser(user);
  const ctx = getCachedWorkspaceContext(user);
  const { workspaceId, isAdmin } = ctx;
  const isOwnerOfTarget = isAdmin || workspaceId !== CENTRAL_WORKSPACE_ID;
  const { id, payload } = buildProspectPayload(prospect, user.uid, workspaceId);
  const path = `workspaces/${workspaceId}/prospects/${id}`;
  const ref = doc(db, 'workspaces', workspaceId, 'prospects', id);
  const knownIds = knownProspectIdsByWorkspace.get(workspaceId);
  const snapshotReady =
    prospectSnapshotReadyByWorkspace.get(workspaceId) === true;

  try {
    let exists: boolean;
    if (snapshotReady && knownIds) {
      exists = knownIds.has(id);
    } else {
      const snap = await getDoc(ref);
      exists = snap.exists();
    }

    if (!exists) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      knownIds?.add(id);
    } else {
      const { id: _i, ownerId: _o, teamEmails: _t, ...tier2Updatable } = payload;
      const updateBody = isOwnerOfTarget
        ? {
            ...tier2Updatable,
            ...(payload.teamEmails ? { teamEmails: payload.teamEmails } : {}),
          }
        : tier2Updatable;
      await updateDoc(ref, {
        ...updateBody,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function batchUpsertProspectDocs(
  user: User,
  prospects: Prospect[]
): Promise<void> {
  assertVerifiedUser(user);
  const ctx = getCachedWorkspaceContext(user);
  const { workspaceId, isAdmin } = ctx;
  const isOwnerOfTarget = isAdmin || workspaceId !== CENTRAL_WORKSPACE_ID;
  const path = `workspaces/${workspaceId}/prospects`;
  const chunkSize = 400;
  const knownIds = knownProspectIdsByWorkspace.get(workspaceId);
  const snapshotReady =
    prospectSnapshotReadyByWorkspace.get(workspaceId) === true;

  try {
    for (let i = 0; i < prospects.length; i += chunkSize) {
      const slice = prospects.slice(i, i + chunkSize);
      const existenceChecks =
        snapshotReady && knownIds
          ? slice.map((p) => {
              const id = toValidDocId(p.id);
              const ref = doc(db, 'workspaces', workspaceId, 'prospects', id);
              return { p, id, ref, exists: knownIds.has(id) };
            })
          : await Promise.all(
              slice.map(async (p) => {
                const id = toValidDocId(p.id);
                const ref = doc(db, 'workspaces', workspaceId, 'prospects', id);
                const snap = await getDoc(ref);
                return { p, id, ref, exists: snap.exists() };
              })
            );
      const batch = writeBatch(db);
      for (const item of existenceChecks) {
        const { payload } = buildProspectPayload(item.p, user.uid, workspaceId);
        if (!item.exists) {
          batch.set(item.ref, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const {
            id: _i,
            ownerId: _o,
            teamEmails: _t,
            ...tier2Updatable
          } = payload;
          const updateBody = isOwnerOfTarget
            ? {
                ...tier2Updatable,
                ...(payload.teamEmails ? { teamEmails: payload.teamEmails } : {}),
              }
            : tier2Updatable;
          batch.update(item.ref, {
            ...updateBody,
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
      if (knownIds) {
        for (const item of existenceChecks) {
          knownIds.add(item.id);
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteProspectDoc(
  user: User,
  prospectId: string
): Promise<void> {
  assertVerifiedUser(user);
  const ctx = getCachedWorkspaceContext(user);
  const { workspaceId, isAdmin } = ctx;
  if (workspaceId === CENTRAL_WORKSPACE_ID && !isAdmin) {
    throw new Error('ADMIN_DELETE_ONLY');
  }
  const id = toValidDocId(prospectId);
  const path = `workspaces/${workspaceId}/prospects/${id}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'prospects', id));
    knownProspectIdsByWorkspace.get(workspaceId)?.delete(id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertDailyLogDoc(
  user: User,
  log: DailyActivityLog
): Promise<void> {
  assertVerifiedUser(user);
  const ctx = getCachedWorkspaceContext(user);
  const { workspaceId, isAdmin } = ctx;
  const isOwnerOfTarget = isAdmin || workspaceId !== CENTRAL_WORKSPACE_ID;
  const { id, payload } = buildDailyLogPayload(log, user.uid, workspaceId);
  const path = `workspaces/${workspaceId}/dailyLogs/${id}`;
  const ref = doc(db, 'workspaces', workspaceId, 'dailyLogs', id);
  const knownIds = knownDailyLogIdsByWorkspace.get(workspaceId);
  const snapshotReady =
    dailyLogSnapshotReadyByWorkspace.get(workspaceId) === true;

  try {
    let exists: boolean;
    if (snapshotReady && knownIds) {
      exists = knownIds.has(id);
    } else {
      const snap = await getDoc(ref);
      exists = snap.exists();
    }

    if (!exists) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      knownIds?.add(id);
    } else {
      const { id: _i, ownerId: _o, teamEmails: _t, ...tier2Updatable } = payload;
      const updateBody = isOwnerOfTarget
        ? {
            ...tier2Updatable,
            ...(payload.teamEmails ? { teamEmails: payload.teamEmails } : {}),
          }
        : tier2Updatable;
      await updateDoc(ref, {
        ...updateBody,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteDailyLogDoc(
  user: User,
  logId: string
): Promise<void> {
  assertVerifiedUser(user);
  const ctx = getCachedWorkspaceContext(user);
  const { workspaceId, isAdmin } = ctx;
  if (workspaceId === CENTRAL_WORKSPACE_ID && !isAdmin) {
    throw new Error('ADMIN_DELETE_ONLY');
  }
  const id = toValidDocId(logId);
  const path = `workspaces/${workspaceId}/dailyLogs/${id}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'dailyLogs', id));
    knownDailyLogIdsByWorkspace.get(workspaceId)?.delete(id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertTrainingDoc(
  user: User,
  traineeName: string,
  rec: TraineeRecord
): Promise<void> {
  assertVerifiedUser(user);
  const ctx = getCachedWorkspaceContext(user);
  const { workspaceId, isAdmin } = ctx;
  const isOwnerOfTarget = isAdmin || workspaceId !== CENTRAL_WORKSPACE_ID;
  const { docId, payload } = buildTrainingPayload(
    traineeName,
    rec,
    user.uid,
    workspaceId
  );
  const path = `workspaces/${workspaceId}/trainingRecords/${docId}`;
  const ref = doc(db, 'workspaces', workspaceId, 'trainingRecords', docId);
  const knownIds = knownTrainingDocIdsByWorkspace.get(workspaceId);
  const snapshotReady =
    trainingSnapshotReadyByWorkspace.get(workspaceId) === true;

  try {
    let exists: boolean;
    if (snapshotReady && knownIds) {
      exists = knownIds.has(docId);
    } else {
      const snap = await getDoc(ref);
      exists = snap.exists();
    }

    if (!exists) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      knownIds?.add(docId);
    } else {
      const {
        traineeName: _t,
        ownerId: _o,
        teamEmails: _te,
        ...tier2Updatable
      } = payload;
      const updateBody = isOwnerOfTarget
        ? {
            ...tier2Updatable,
            ...(payload.teamEmails ? { teamEmails: payload.teamEmails } : {}),
          }
        : tier2Updatable;
      await updateDoc(ref, {
        ...updateBody,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteTrainingDoc(
  user: User,
  traineeName: string
): Promise<void> {
  assertVerifiedUser(user);
  const ctx = getCachedWorkspaceContext(user);
  const { workspaceId, isAdmin } = ctx;
  if (workspaceId === CENTRAL_WORKSPACE_ID && !isAdmin) {
    throw new Error('ADMIN_DELETE_ONLY');
  }
  const docId = toTraineeDocId(traineeName);
  const path = `workspaces/${workspaceId}/trainingRecords/${docId}`;
  try {
    await deleteDoc(
      doc(db, 'workspaces', workspaceId, 'trainingRecords', docId)
    );
    knownTrainingDocIdsByWorkspace.get(workspaceId)?.delete(docId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertMemberAttendanceDoc(
  user: User,
  record: MemberAttendanceRecord
): Promise<void> {
  assertVerifiedUser(user);
  const ctx = getCachedWorkspaceContext(user);
  const { workspaceId, isAdmin } = ctx;
  const isOwnerOfTarget = isAdmin || workspaceId !== CENTRAL_WORKSPACE_ID;
  const { id, payload } = buildMemberAttendancePayload(
    record,
    user.uid,
    workspaceId
  );
  const path = `workspaces/${workspaceId}/memberAttendance/${id}`;
  const ref = doc(db, 'workspaces', workspaceId, 'memberAttendance', id);
  const knownIds = knownMemberAttDocIdsByWorkspace.get(workspaceId);
  const snapshotReady =
    memberAttSnapshotReadyByWorkspace.get(workspaceId) === true;

  try {
    let exists: boolean;
    if (snapshotReady && knownIds) {
      exists = knownIds.has(id);
    } else {
      const snap = await getDoc(ref);
      exists = snap.exists();
    }

    if (!exists) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      knownIds?.add(id);
    } else {
      const { id: _i, ownerId: _o, teamEmails: _t, ...tier2Updatable } = payload;
      const updateBody = isOwnerOfTarget
        ? {
            ...tier2Updatable,
            ...(payload.teamEmails ? { teamEmails: payload.teamEmails } : {}),
          }
        : tier2Updatable;
      await updateDoc(ref, {
        ...updateBody,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        knownIds?.add(id);
        return;
      }
      const { id: _i, ownerId: _o, teamEmails: _t, ...tier2Updatable } = payload;
      const updateBody = isOwnerOfTarget
        ? {
            ...tier2Updatable,
            ...(payload.teamEmails ? { teamEmails: payload.teamEmails } : {}),
          }
        : tier2Updatable;
      await updateDoc(ref, {
        ...updateBody,
        updatedAt: serverTimestamp(),
      });
      knownIds?.add(id);
      return;
    } catch (retryErr) {
      handleFirestoreError(retryErr || error, OperationType.WRITE, path);
    }
  }
}

export async function deleteMemberAttendanceDoc(
  user: User,
  recordId: string
): Promise<void> {
  assertVerifiedUser(user);
  const ctx = getCachedWorkspaceContext(user);
  const { workspaceId, isAdmin } = ctx;
  if (workspaceId === CENTRAL_WORKSPACE_ID && !isAdmin) {
    throw new Error('ADMIN_DELETE_ONLY');
  }
  const id = toValidDocId(recordId);
  const path = `workspaces/${workspaceId}/memberAttendance/${id}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'memberAttendance', id));
    knownMemberAttDocIdsByWorkspace.get(workspaceId)?.delete(id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function batchSaveMemberAttendanceDocs(
  user: User,
  upserts: MemberAttendanceRecord[],
  deleteIds: string[] = []
): Promise<void> {
  assertVerifiedUser(user);
  if (upserts.length === 0 && deleteIds.length === 0) return;

  const ctx = getCachedWorkspaceContext(user);
  const { workspaceId, isAdmin } = ctx;
  const isOwnerOfTarget = isAdmin || workspaceId !== CENTRAL_WORKSPACE_ID;
  const path = `workspaces/${workspaceId}/memberAttendance`;
  const knownIds = knownMemberAttDocIdsByWorkspace.get(workspaceId);
  const snapshotReady =
    memberAttSnapshotReadyByWorkspace.get(workspaceId) === true;

  type BatchOp =
    | { kind: 'set'; id: string; ref: ReturnType<typeof doc>; payload: Record<string, unknown> }
    | { kind: 'update'; id: string; ref: ReturnType<typeof doc>; updateBody: Record<string, unknown> }
    | { kind: 'delete'; id: string; ref: ReturnType<typeof doc> };

  const ops: BatchOp[] = [];

  try {
    for (const record of upserts) {
      const { id, payload } = buildMemberAttendancePayload(
        record,
        user.uid,
        workspaceId
      );
      const ref = doc(db, 'workspaces', workspaceId, 'memberAttendance', id);
      let exists: boolean;
      if (snapshotReady && knownIds) {
        exists = knownIds.has(id);
      } else {
        const snap = await getDoc(ref);
        exists = snap.exists();
      }

      if (!exists) {
        ops.push({ kind: 'set', id, ref, payload });
      } else {
        const {
          id: _i,
          ownerId: _o,
          teamEmails: _t,
          ...tier2Updatable
        } = payload;
        const updateBody = isOwnerOfTarget
          ? {
              ...tier2Updatable,
              ...(payload.teamEmails ? { teamEmails: payload.teamEmails } : {}),
            }
          : tier2Updatable;
        ops.push({ kind: 'update', id, ref, updateBody });
      }
    }

    if (isOwnerOfTarget) {
      for (const rawId of deleteIds) {
        const id = toValidDocId(rawId);
        if (snapshotReady && knownIds && !knownIds.has(id)) {
          continue;
        }
        const ref = doc(db, 'workspaces', workspaceId, 'memberAttendance', id);
        ops.push({ kind: 'delete', id, ref });
      }
    }

    const chunkSize = 400;
    for (let i = 0; i < ops.length; i += chunkSize) {
      const slice = ops.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const op of slice) {
        if (op.kind === 'set') {
          batch.set(op.ref, {
            ...op.payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (op.kind === 'update') {
          batch.update(op.ref, {
            ...op.updateBody,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.delete(op.ref);
        }
      }
      await batch.commit();

      if (knownIds) {
        for (const op of slice) {
          if (op.kind === 'set' || op.kind === 'update') {
            knownIds.add(op.id);
          } else {
            knownIds.delete(op.id);
          }
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeToAuthorizedMembers(
  user: User,
  onUpdate: (members: AuthorizedMemberEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!isBootstrappedAdminUser(user)) {
    onUpdate([]);
    return () => {};
  }
  const path = `workspaces/${CENTRAL_WORKSPACE_ID}/authorizedMembers`;
  return onSnapshot(
    collection(db, 'workspaces', CENTRAL_WORKSPACE_ID, 'authorizedMembers'),
    (snap) => {
      const list: AuthorizedMemberEntry[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          key: d.id,
          email: String(data.email || ''),
          label: String(data.label || ''),
        };
      });
      onUpdate(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (err) {
        onError?.(err instanceof Error ? err : new Error(String(err)));
      }
    }
  );
}

async function propagateTeamEmailsAcrossCentralWorkspace(
  teamEmails: string[]
): Promise<void> {
  activeTeamEmailsByWorkspace.set(CENTRAL_WORKSPACE_ID, teamEmails);

  const wsRef = doc(db, 'workspaces', CENTRAL_WORKSPACE_ID);
  try {
    await updateDoc(wsRef, {
      teamEmails,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `workspaces/${CENTRAL_WORKSPACE_ID}`
    );
  }

  for (const sub of [
    'prospects',
    'dailyLogs',
    'trainingRecords',
    'memberAttendance',
  ] as const) {
    const subPath = `workspaces/${CENTRAL_WORKSPACE_ID}/${sub}`;
    try {
      const snap = await getDocs(
        collection(db, 'workspaces', CENTRAL_WORKSPACE_ID, sub)
      );
      for (let i = 0; i < snap.docs.length; i += 400) {
        const slice = snap.docs.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const d of slice) {
          batch.update(d.ref, {
            teamEmails,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, subPath);
    }
  }
}

export async function authorizeTeamMember(
  adminUser: User,
  rawEmail: string,
  rawLabel?: string
): Promise<string[]> {
  if (!isBootstrappedAdminUser(adminUser)) {
    throw new Error('Only the central Master Admin can authorize team emails.');
  }
  const cleanEmail = rawEmail.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@') || cleanEmail.length > 150) {
    throw new Error('Please enter a valid Gmail / email address.');
  }
  const key = emailToDocKey(cleanEmail);
  const label = clamp(rawLabel?.trim() || cleanEmail.split('@')[0], 100);
  const memberPath = `workspaces/${CENTRAL_WORKSPACE_ID}/authorizedMembers/${key}`;
  const ref = doc(
    db,
    'workspaces',
    CENTRAL_WORKSPACE_ID,
    'authorizedMembers',
    key
  );

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        email: cleanEmail,
        label,
        addedByUid: toValidDocId(adminUser.uid),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        label,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, memberPath);
  }

  const allSnap = await getDocs(
    collection(db, 'workspaces', CENTRAL_WORKSPACE_ID, 'authorizedMembers')
  );
  const teamEmails = sanitizeTeamEmails(
    allSnap.docs.map((d) => String(d.data()?.email || ''))
  );
  await propagateTeamEmailsAcrossCentralWorkspace(teamEmails);
  return teamEmails;
}

export async function revokeTeamMember(
  adminUser: User,
  rawEmail: string
): Promise<string[]> {
  if (!isBootstrappedAdminUser(adminUser)) {
    throw new Error('Only the central Master Admin can revoke team emails.');
  }
  const cleanEmail = rawEmail.trim().toLowerCase();
  const key = emailToDocKey(cleanEmail);
  const memberPath = `workspaces/${CENTRAL_WORKSPACE_ID}/authorizedMembers/${key}`;
  try {
    await deleteDoc(
      doc(db, 'workspaces', CENTRAL_WORKSPACE_ID, 'authorizedMembers', key)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, memberPath);
  }

  const allSnap = await getDocs(
    collection(db, 'workspaces', CENTRAL_WORKSPACE_ID, 'authorizedMembers')
  );
  const teamEmails = sanitizeTeamEmails(
    allSnap.docs.map((d) => String(d.data()?.email || ''))
  );
  await propagateTeamEmailsAcrossCentralWorkspace(teamEmails);
  return teamEmails;
}
