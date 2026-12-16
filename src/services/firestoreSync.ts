import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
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
  DailyActivityLog,
  EmailApprovalRecord,
  EmailApprovalStatus,
  FunnelStage,
  MasterRole,
  MemberAttendanceRecord,
  MemberAttendanceStatus,
  Prospect,
  SubMasterAccount,
  SubMasterStatus,
  TraineeRecord,
  Zone,
} from '../types/app';
import {
  formatLocalDateTime,
  FUNNEL_STAGES,
  isMasterAdminEmail,
  MASTER_ADMIN_EMAIL,
  normalizeTraineeRecord,
} from '../data/constants';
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

export interface WorkspaceContext {
  workspaceId: string;
  ownerId: string;
  role: MasterRole;
  parentWorkspaceId?: string;
  childMasterName?: string;
  childMasterPin?: string;
  designatedEmail?: string;
}

const SUBCOLLECTION_QUERY_LIMITS = {
  prospects: 500,
  dailyLogs: 365,
  trainingRecords: 200,
  memberAttendance: 500,
} as const;

const approvedSessionEmailByUid = new Map<string, string>();
const resolvedContextByUid = new Map<string, WorkspaceContext>();
const ensuredWorkspaceKeys = new Set<string>();
const knownWorkspaceExistsById = new Set<string>();
const workspaceSnapshotReadyById = new Set<string>();
const knownProspectIdsByWorkspace = new Map<string, Set<string>>();
const prospectSnapshotReadyByWorkspace = new Map<string, boolean>();
const knownDailyLogIdsByWorkspace = new Map<string, Set<string>>();
const dailyLogSnapshotReadyByWorkspace = new Map<string, boolean>();
const knownTrainingDocIdsByWorkspace = new Map<string, Set<string>>();
const legacyTrainingDocIdsByWorkspace = new Map<string, Set<string>>();
const trainingSnapshotReadyByWorkspace = new Map<string, boolean>();
const knownMemberAttDocIdsByWorkspace = new Map<string, Set<string>>();
const memberAttSnapshotReadyByWorkspace = new Map<string, boolean>();
let lastActiveUid: string | null = null;

export function areWorkspaceSnapshotsReady(workspaceId: string): boolean {
  return (
    workspaceSnapshotReadyById.has(workspaceId) &&
    prospectSnapshotReadyByWorkspace.get(workspaceId) === true &&
    dailyLogSnapshotReadyByWorkspace.get(workspaceId) === true &&
    trainingSnapshotReadyByWorkspace.get(workspaceId) === true &&
    memberAttSnapshotReadyByWorkspace.get(workspaceId) === true
  );
}

export function resetFirestoreSyncCaches(): void {
  approvedSessionEmailByUid.clear();
  resolvedContextByUid.clear();
  ensuredWorkspaceKeys.clear();
  knownWorkspaceExistsById.clear();
  workspaceSnapshotReadyById.clear();
  knownProspectIdsByWorkspace.clear();
  prospectSnapshotReadyByWorkspace.clear();
  knownDailyLogIdsByWorkspace.clear();
  dailyLogSnapshotReadyByWorkspace.clear();
  knownTrainingDocIdsByWorkspace.clear();
  legacyTrainingDocIdsByWorkspace.clear();
  trainingSnapshotReadyByWorkspace.clear();
  knownMemberAttDocIdsByWorkspace.clear();
  memberAttSnapshotReadyByWorkspace.clear();
  lastActiveUid = null;
}

export function toValidDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `doc_${Date.now()}`;
}

export function toEmailApprovalDocId(email: string): string {
  const normalized = email.trim().toLowerCase();
  const cleaned = normalized.replace(/[^a-z0-9_-]/g, '_').slice(0, 128);
  return cleaned || 'invalid_email';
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

export function toTraineeDocId(traineeName: string): string {
  let hex = '';
  for (let i = 0; i < traineeName.length; i++) {
    hex += traineeName.charCodeAt(i).toString(16).padStart(4, '0');
  }
  return toValidDocId(`tr_${hex}`).slice(0, 128);
}

function assertVerifiedUser(user: User | null | undefined): asserts user is User {
  if (!user || user.isAnonymous || !user.emailVerified || !user.email) {
    throw new Error('Verified Google email sign-in is required for Firestore access.');
  }
}

export function setApprovedEmailSession(
  user: User | null | undefined,
  isApproved: boolean
): void {
  if (!user || !user.email) return;
  const emailLower = user.email.trim().toLowerCase();
  if (isApproved || isMasterAdminEmail(emailLower)) {
    approvedSessionEmailByUid.set(user.uid, emailLower);
  } else {
    approvedSessionEmailByUid.delete(user.uid);
    resolvedContextByUid.delete(user.uid);
  }
}

function assertApprovedEmailSession(
  user: User | null | undefined
): asserts user is User {
  assertVerifiedUser(user);
  const emailLower = (user.email || '').trim().toLowerCase();
  if (isMasterAdminEmail(emailLower)) {
    approvedSessionEmailByUid.set(user.uid, emailLower);
    return;
  }
  if (approvedSessionEmailByUid.get(user.uid) !== emailLower) {
    throw new Error(
      'Firestore sync is strictly disabled until Master Leader approves this email.'
    );
  }
}

export async function resolveWorkspaceContext(
  user: User,
  overrideChildWorkspaceId?: string | null,
  approvalRec?: EmailApprovalRecord | null
): Promise<WorkspaceContext> {
  assertApprovedEmailSession(user);
  if (lastActiveUid && lastActiveUid !== user.uid) {
    resetFirestoreSyncCaches();
    approvedSessionEmailByUid.set(
      user.uid,
      (user.email || '').trim().toLowerCase()
    );
  }
  lastActiveUid = user.uid;

  const uid = toValidDocId(user.uid);
  const emailLower = (user.email || '').trim().toLowerCase();

  // 1. Check if this verified Google email is designated as an isolated Child Master
  if (emailLower && !isMasterAdminEmail(emailLower)) {
    try {
      const assignedQ = query(
        collection(db, 'subMasterAccounts'),
        where('designatedEmail', '==', emailLower),
        where('status', '==', 'active'),
        limit(1)
      );
      const assignedSnap = await getDocs(assignedQ);
      if (!assignedSnap.empty) {
        const subDoc = assignedSnap.docs[0];
        const data = subDoc.data();
        const childCtx: WorkspaceContext = {
          workspaceId: toValidDocId(String(data.id || subDoc.id)),
          ownerId: uid,
          role: 'child_master',
          parentWorkspaceId: String(data.parentWorkspaceId || ''),
          childMasterName: String(data.name || 'Child Master'),
          childMasterPin: String(data.childPin || ''),
          designatedEmail: emailLower,
        };
        resolvedContextByUid.set(user.uid, childCtx);
        return childCtx;
      }
    } catch (error) {
      if (!isFirestoreOfflineError(error)) {
        console.warn('Sub-master assignment lookup failed:', error);
      }
    }
  }

  // 2. If switching into a same-account isolated Child Workspace, validate it
  if (overrideChildWorkspaceId) {
    const cleanChildId = toValidDocId(overrideChildWorkspaceId);
    if (cleanChildId !== uid) {
      try {
        const subSnap = await getDoc(doc(db, 'subMasterAccounts', cleanChildId));
        if (subSnap.exists()) {
          const data = subSnap.data();
          if (
            data.parentOwnerId === uid &&
            String(data.designatedEmail || '') === '' &&
            data.status === 'active'
          ) {
            const childCtx: WorkspaceContext = {
              workspaceId: cleanChildId,
              ownerId: uid,
              role: 'child_master',
              parentWorkspaceId: uid,
              childMasterName: String(data.name || 'Child Master'),
              childMasterPin: String(data.childPin || ''),
              designatedEmail: '',
            };
            resolvedContextByUid.set(user.uid, childCtx);
            return childCtx;
          }
        }
      } catch (error) {
        if (!isFirestoreOfflineError(error)) {
          console.warn('Child workspace lookup failed:', error);
        }
      }
    }
  }

  // 3. Approved non-master user bound to the Master Leader's shared workspace
  if (emailLower && !isMasterAdminEmail(emailLower)) {
    let targetMasterWorkspaceId = String(
      approvalRec?.masterWorkspaceId || ''
    ).trim();
    if (!targetMasterWorkspaceId) {
      try {
        const approvalSnap = await getDoc(
          doc(db, 'emailApprovals', toEmailApprovalDocId(emailLower))
        );
        if (approvalSnap.exists()) {
          const data = approvalSnap.data();
          if (data.status === 'approved') {
            targetMasterWorkspaceId = String(data.masterWorkspaceId || '').trim();
          }
        }
      } catch {
        // Ignore offline/read fallback failure
      }
    }
    if (targetMasterWorkspaceId && toValidDocId(targetMasterWorkspaceId) !== uid) {
      const cleanMasterWsId = toValidDocId(targetMasterWorkspaceId);
      const memberCtx: WorkspaceContext = {
        workspaceId: cleanMasterWsId,
        ownerId: uid,
        role: 'approved_member',
        parentWorkspaceId: cleanMasterWsId,
      };
      resolvedContextByUid.set(user.uid, memberCtx);
      return memberCtx;
    }
  }

  const parentCtx: WorkspaceContext = {
    workspaceId: uid,
    ownerId: uid,
    role: 'parent',
  };
  resolvedContextByUid.set(user.uid, parentCtx);
  return parentCtx;
}

export function getCachedWorkspaceContext(user: User): WorkspaceContext {
  assertApprovedEmailSession(user);
  if (lastActiveUid && lastActiveUid !== user.uid) {
    resetFirestoreSyncCaches();
    approvedSessionEmailByUid.set(
      user.uid,
      (user.email || '').trim().toLowerCase()
    );
  }
  lastActiveUid = user.uid;

  const existing = resolvedContextByUid.get(user.uid);
  if (existing) return existing;

  const uid = toValidDocId(user.uid);
  const ctx: WorkspaceContext = {
    workspaceId: uid,
    ownerId: uid,
    role: 'parent',
  };
  resolvedContextByUid.set(user.uid, ctx);
  return ctx;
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

  return {
    ownerId: toValidDocId(ownerId),
    workspaceId: toValidDocId(workspaceId),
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
    leader: clamp(p.leader || 'Leader', 100) || 'Leader',
    member: clamp(p.member || p.leader || 'Leader', 100),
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
    leader: clamp(l.leader || 'Leader', 100) || 'Leader',
    member: clamp(l.member || l.leader || 'Leader', 100),
    date: clamp(l.date || '', 20) || '2026-01-01',
    callsDone: clampNum(l.callsDone),
    infoGiven: clampNum(l.infoGiven),
    detailGiven: clampNum(l.detailGiven),
    plansShown: clampNum(l.plansShown),
    signups: clampNum(l.signups),
    note: clamp(l.note || '', 1000),
    createdAtLabel: clamp(l.createdAt || '', 64),
  };
  return { id, payload };
}

function buildTrainingPayload(
  traineeName: string,
  rec: TraineeRecord,
  ownerId: string,
  workspaceId: string
) {
  const docId = toTraineeDocId(traineeName);
  const normalized = normalizeTraineeRecord(rec);
  const safeHistory = normalized.trainingHistory
    .filter((item) => item && item.trainingName && item.completedAt)
    .slice(0, 200)
    .map((item) => ({
      trainingName: clamp(item.trainingName, 150),
      completedAt: clamp(item.completedAt, 64),
      date: clamp(item.date || item.completedAt.slice(0, 10), 64),
      trainerName: clamp(item.trainerName || '', 100),
    }));

  const safeTrainerNames: Record<string, string> = {};
  Object.entries(normalized.trainerNames || {})
    .slice(0, 50)
    .forEach(([k, v]) => {
      const cleanKey = clamp(k, 50);
      const cleanVal = clamp(v || '', 100);
      if (cleanKey && cleanVal) {
        safeTrainerNames[cleanKey] = cleanVal;
      }
    });

  const safeC1: Record<string, string> = {};
  Object.entries(normalized.c1 || {})
    .slice(0, 100)
    .forEach(([k, v]) => {
      safeC1[clamp(k, 20)] = clamp(v, 32);
    });

  const safeC2: Record<string, string> = {};
  Object.entries(normalized.c2 || {})
    .slice(0, 100)
    .forEach(([k, v]) => {
      safeC2[clamp(k, 20)] = clamp(v, 32);
    });

  const payload: Record<string, unknown> = {
    traineeName: clamp(traineeName, 150),
    ownerId: toValidDocId(ownerId),
    workspaceId: toValidDocId(workspaceId),
    trainingHistory: safeHistory,
    trainerNames: safeTrainerNames,
    c1: safeC1,
    c2: safeC2,
  };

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
    leader: clamp(rec.leader || 'Leader', 100) || 'Leader',
    memberName: clamp(rec.memberName || rec.leader || 'Member', 100) || 'Member',
    date: clamp(rec.date || '2026-01-01', 20) || '2026-01-01',
    status: sanitizeMemberAttendanceStatus(rec.status),
    note: clamp(rec.note || '', 300),
    markedAt: clamp(rec.markedAt || '', 64),
  };
  return { id, payload };
}

export interface WorkspaceRealtimeCallbacks {
  onWorkspaceUpdate: (data: {
    challengeStartDate?: string;
    leaders?: string[];
    leaderPins?: Record<string, string>;
    leaderMembers?: Record<string, string[]>;
    completedTrainees?: string[];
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
  localState: AppState,
  explicitCtx?: WorkspaceContext
): Promise<WorkspaceContext> {
  assertApprovedEmailSession(user);
  const ctx = explicitCtx || (await resolveWorkspaceContext(user));
  resolvedContextByUid.set(user.uid, ctx);
  const { workspaceId, ownerId } = ctx;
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

  if (ctx.role === 'approved_member') {
    if (wsSnap.exists()) {
      knownWorkspaceExistsById.add(workspaceId);
      workspaceSnapshotReadyById.add(workspaceId);
    }
    ensuredWorkspaceKeys.add(sessionKey);
    return ctx;
  }

  if (!wsSnap.exists()) {
    const baseFields = sanitizeWorkspaceFields(localState, ownerId, workspaceId);
    const childMeta =
      ctx.role === 'child_master'
        ? {
            workspaceType: 'child',
            parentWorkspaceId: toValidDocId(ctx.parentWorkspaceId || ownerId),
            ...(ctx.childMasterName
              ? { childMasterName: clamp(ctx.childMasterName, 100) }
              : {}),
          }
        : {};
    try {
      await setDoc(wsRef, {
        ...baseFields,
        ...childMeta,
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
    if (localState.memberAttendance && localState.memberAttendance.length > 0) {
      await batchSaveMemberAttendanceDocs(user, localState.memberAttendance, []);
    }
  } else {
    knownWorkspaceExistsById.add(workspaceId);
  }

  workspaceSnapshotReadyById.add(workspaceId);
  ensuredWorkspaceKeys.add(sessionKey);
  return ctx;
}

export interface HydratedWorkspaceSnapshot {
  workspace: {
    challengeStartDate?: string;
    leaders?: string[];
    leaderPins?: Record<string, string>;
    leaderMembers?: Record<string, string[]>;
    completedTrainees?: string[];
    spreadsheetId?: string;
    spreadsheetTitle?: string;
  } | null;
  prospects: Prospect[];
  dailyLogs: DailyActivityLog[];
  trainingRecords: Record<string, TraineeRecord>;
  memberAttendance: MemberAttendanceRecord[];
}

export async function pullWorkspaceSnapshotOnce(
  user: User,
  explicitCtx?: WorkspaceContext
): Promise<HydratedWorkspaceSnapshot> {
  assertApprovedEmailSession(user);
  const ctx = explicitCtx || getCachedWorkspaceContext(user);
  const { workspaceId } = ctx;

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

  const buildOneShotQuery = (
    subcollection: keyof typeof SUBCOLLECTION_QUERY_LIMITS
  ) =>
    query(
      collection(db, 'workspaces', workspaceId, subcollection),
      where('workspaceId', '==', workspaceId),
      limit(SUBCOLLECTION_QUERY_LIMITS[subcollection])
    );

  const [wsSnap, prospectsSnap, logsSnap, trainingSnap, attSnap] =
    await Promise.all([
      getDoc(doc(db, 'workspaces', workspaceId)),
      getDocs(buildOneShotQuery('prospects')),
      getDocs(buildOneShotQuery('dailyLogs')),
      getDocs(buildOneShotQuery('trainingRecords')),
      getDocs(buildOneShotQuery('memberAttendance')),
    ]);

  workspaceSnapshotReadyById.add(workspaceId);
  let workspace: HydratedWorkspaceSnapshot['workspace'] = null;
  if (wsSnap.exists()) {
    knownWorkspaceExistsById.add(workspaceId);
    const data = wsSnap.data();
    workspace = {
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
      spreadsheetId:
        typeof data.spreadsheetId === 'string' ? data.spreadsheetId : undefined,
      spreadsheetTitle:
        typeof data.spreadsheetTitle === 'string'
          ? data.spreadsheetTitle
          : undefined,
    };
  } else {
    knownWorkspaceExistsById.delete(workspaceId);
  }

  const pIdSet = new Set<string>();
  const prospects: Prospect[] = prospectsSnap.docs.map((d) => {
    pIdSet.add(d.id);
    const data = d.data();
    return {
      id: String(data.id || d.id),
      leader: String(data.leader || ''),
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
  prospects.sort((a, b) => (a.slotNumber ?? 999999) - (b.slotNumber ?? 999999));
  knownProspectIdsByWorkspace.set(workspaceId, pIdSet);
  prospectSnapshotReadyByWorkspace.set(workspaceId, true);

  const lIdSet = new Set<string>();
  const dailyLogs: DailyActivityLog[] = logsSnap.docs.map((d) => {
    lIdSet.add(d.id);
    const data = d.data();
    return {
      id: String(data.id || d.id),
      leader: String(data.leader || ''),
      member: data.member ? String(data.member) : undefined,
      date: String(data.date || ''),
      callsDone: Number(data.callsDone || 0),
      infoGiven: Number(data.infoGiven || 0),
      detailGiven: typeof data.detailGiven === 'number' ? data.detailGiven : 0,
      plansShown: Number(data.plansShown || 0),
      signups: Number(data.signups || 0),
      note: String(data.note || ''),
      createdAt: String(data.createdAtLabel || ''),
      editedAt: extractEditedMs(data.updatedAt),
    };
  });
  knownDailyLogIdsByWorkspace.set(workspaceId, lIdSet);
  dailyLogSnapshotReadyByWorkspace.set(workspaceId, true);

  const tIdSet = new Set<string>();
  const tLegacySet = new Set<string>();
  const trainingRecords: Record<string, TraineeRecord> = {};
  trainingSnap.docs.forEach((d) => {
    tIdSet.add(d.id);
    const data = d.data();
    if ('log' in data) tLegacySet.add(d.id);
    const name = String(data.traineeName || d.id);
    trainingRecords[name] = normalizeTraineeRecord({
      ...data,
      editedAt: extractEditedMs(data.updatedAt),
    });
  });
  knownTrainingDocIdsByWorkspace.set(workspaceId, tIdSet);
  legacyTrainingDocIdsByWorkspace.set(workspaceId, tLegacySet);
  trainingSnapshotReadyByWorkspace.set(workspaceId, true);

  const aIdSet = new Set<string>();
  const memberAttendance: MemberAttendanceRecord[] = attSnap.docs.map((d) => {
    aIdSet.add(d.id);
    const data = d.data();
    return {
      id: String(data.id || d.id),
      date: String(data.date || ''),
      leader: String(data.leader || ''),
      memberName: String(data.memberName || ''),
      status: sanitizeMemberAttendanceStatus(String(data.status || 'Absent')),
      note: data.note ? String(data.note) : '',
      markedAt: String(data.markedAt || ''),
      editedAt: extractEditedMs(data.updatedAt),
    };
  });
  knownMemberAttDocIdsByWorkspace.set(workspaceId, aIdSet);
  memberAttSnapshotReadyByWorkspace.set(workspaceId, true);

  return {
    workspace,
    prospects,
    dailyLogs,
    trainingRecords,
    memberAttendance,
  };
}

export function subscribeToWorkspaceRealtime(
  user: User,
  callbacks: WorkspaceRealtimeCallbacks,
  onSyncError?: (err: Error) => void,
  explicitCtx?: WorkspaceContext
): Unsubscribe {
  assertApprovedEmailSession(user);
  const ctx = explicitCtx || getCachedWorkspaceContext(user);
  const { workspaceId } = ctx;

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
    subcollection: keyof typeof SUBCOLLECTION_QUERY_LIMITS
  ) => {
    const colRef = collection(db, 'workspaces', workspaceId, subcollection);
    return query(
      colRef,
      where('workspaceId', '==', workspaceId),
      limit(SUBCOLLECTION_QUERY_LIMITS[subcollection])
    );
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
          leader: String(data.leader || ''),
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
          leader: String(data.leader || ''),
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
      const legacySet = new Set<string>();
      const map: Record<string, TraineeRecord> = {};
      snapshot.docs.forEach((d) => {
        idSet.add(d.id);
        const data = d.data();
        if ('log' in data) {
          legacySet.add(d.id);
        }
        const name = String(data.traineeName || d.id);
        map[name] = normalizeTraineeRecord({
          ...data,
          editedAt: extractEditedMs(data.updatedAt),
        });
      });
      knownTrainingDocIdsByWorkspace.set(workspaceId, idSet);
      legacyTrainingDocIdsByWorkspace.set(workspaceId, legacySet);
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
          leader: String(data.leader || ''),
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
  assertApprovedEmailSession(user);
  const { workspaceId, ownerId } = getCachedWorkspaceContext(user);
  const path = `workspaces/${workspaceId}`;
  const ref = doc(db, 'workspaces', workspaceId);
  const fields = sanitizeWorkspaceFields(state, ownerId, workspaceId);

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
    } else {
      const { ownerId: _o, workspaceId: _w, ...updatable } = fields;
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
  assertApprovedEmailSession(user);
  const { workspaceId, ownerId } = getCachedWorkspaceContext(user);
  const { id, payload } = buildProspectPayload(prospect, ownerId, workspaceId);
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
      const { id: _i, ownerId: _o, workspaceId: _w, ...updatable } = payload;
      await updateDoc(ref, {
        ...updatable,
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
  assertApprovedEmailSession(user);
  const { workspaceId, ownerId } = getCachedWorkspaceContext(user);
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
        const { payload } = buildProspectPayload(item.p, ownerId, workspaceId);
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
            workspaceId: _w,
            ...updatable
          } = payload;
          batch.update(item.ref, {
            ...updatable,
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
  assertApprovedEmailSession(user);
  const { workspaceId } = getCachedWorkspaceContext(user);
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
  assertApprovedEmailSession(user);
  const { workspaceId, ownerId } = getCachedWorkspaceContext(user);
  const { id, payload } = buildDailyLogPayload(log, ownerId, workspaceId);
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
      const { id: _i, ownerId: _o, workspaceId: _w, ...updatable } = payload;
      await updateDoc(ref, {
        ...updatable,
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
  assertApprovedEmailSession(user);
  const { workspaceId } = getCachedWorkspaceContext(user);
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
  assertApprovedEmailSession(user);
  const { workspaceId, ownerId } = getCachedWorkspaceContext(user);
  const { docId, payload } = buildTrainingPayload(
    traineeName,
    rec,
    ownerId,
    workspaceId
  );
  const path = `workspaces/${workspaceId}/trainingRecords/${docId}`;
  const ref = doc(db, 'workspaces', workspaceId, 'trainingRecords', docId);
  const knownIds = knownTrainingDocIdsByWorkspace.get(workspaceId);
  const legacyIds = legacyTrainingDocIdsByWorkspace.get(workspaceId);
  const snapshotReady =
    trainingSnapshotReadyByWorkspace.get(workspaceId) === true;

  try {
    let exists: boolean;
    let hasLegacyLogField = false;
    if (snapshotReady && knownIds) {
      exists = knownIds.has(docId);
      hasLegacyLogField = Boolean(legacyIds?.has(docId));
    } else {
      const snap = await getDoc(ref);
      exists = snap.exists();
      hasLegacyLogField = exists && 'log' in (snap.data() || {});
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
        workspaceId: _w,
        ...updatable
      } = payload;
      await updateDoc(ref, {
        ...updatable,
        ...(hasLegacyLogField ? { log: deleteField() } : {}),
        updatedAt: serverTimestamp(),
      });
      legacyIds?.delete(docId);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteTrainingDoc(
  user: User,
  traineeName: string
): Promise<void> {
  assertApprovedEmailSession(user);
  const { workspaceId } = getCachedWorkspaceContext(user);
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
  assertApprovedEmailSession(user);
  const { workspaceId, ownerId } = getCachedWorkspaceContext(user);
  const { id, payload } = buildMemberAttendancePayload(
    record,
    ownerId,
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
      const { id: _i, ownerId: _o, workspaceId: _w, ...updatable } = payload;
      await updateDoc(ref, {
        ...updatable,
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
      const { id: _i, ownerId: _o, workspaceId: _w, ...updatable } = payload;
      await updateDoc(ref, {
        ...updatable,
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
  assertApprovedEmailSession(user);
  const { workspaceId } = getCachedWorkspaceContext(user);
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
  assertApprovedEmailSession(user);
  if (upserts.length === 0 && deleteIds.length === 0) return;

  const { workspaceId, ownerId } = getCachedWorkspaceContext(user);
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
        ownerId,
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
          workspaceId: _w,
          ...updatable
        } = payload;
        ops.push({ kind: 'update', id, ref, updateBody: updatable });
      }
    }

    for (const rawId of deleteIds) {
      const id = toValidDocId(rawId);
      if (snapshotReady && knownIds && !knownIds.has(id)) {
        continue;
      }
      const ref = doc(db, 'workspaces', workspaceId, 'memberAttendance', id);
      ops.push({ kind: 'delete', id, ref });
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

export function subscribeToParentSubMasters(
  user: User,
  onUpdate: (items: SubMasterAccount[]) => void,
  onSyncError?: (err: Error) => void
): Unsubscribe {
  assertApprovedEmailSession(user);
  const uid = toValidDocId(user.uid);
  const path = 'subMasterAccounts';
  const q = query(
    collection(db, 'subMasterAccounts'),
    where('parentOwnerId', '==', uid),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SubMasterAccount[] = snapshot.docs.map((d) => {
        const data = d.data();
        const createdAtRaw = data.createdAt;
        const createdAtMs =
          createdAtRaw &&
          typeof createdAtRaw === 'object' &&
          'toMillis' in createdAtRaw &&
          typeof (createdAtRaw as { toMillis?: unknown }).toMillis === 'function'
            ? (createdAtRaw as { toMillis: () => number }).toMillis()
            : undefined;
        return {
          id: String(data.id || d.id),
          parentOwnerId: String(data.parentOwnerId || uid),
          parentWorkspaceId: String(data.parentWorkspaceId || uid),
          name: String(data.name || ''),
          designatedEmail: String(data.designatedEmail || ''),
          childPin: String(data.childPin || ''),
          status: data.status === 'revoked' ? 'revoked' : 'active',
          createdAtMs,
        };
      });
      items.sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (err) {
        onSyncError?.(err instanceof Error ? err : new Error(String(err)));
      }
    }
  );
}

export async function createSubMasterAccountDoc(
  user: User,
  parentState: AppState,
  input: { name: string; designatedEmail?: string; childPin: string }
): Promise<SubMasterAccount> {
  assertApprovedEmailSession(user);
  const uid = toValidDocId(user.uid);
  const cleanName = clamp(input.name.trim(), 100);
  const cleanPin = clamp(input.childPin.trim(), 20);
  const cleanEmail = clamp((input.designatedEmail || '').trim().toLowerCase(), 200);

  if (!cleanName) {
    throw new Error('Child Master name is required.');
  }
  if (cleanPin.length < 4) {
    throw new Error('Child Master PIN must be at least 4 characters.');
  }
  if (cleanEmail && cleanEmail === (user.email || '').trim().toLowerCase()) {
    throw new Error(
      'Designated Child Google Email must differ from the Parent Admin email.'
    );
  }

  // Ensure the parent root workspace exists before writing subMasterAccounts (required by Firestore rules)
  await ensureWorkspaceAndSeedIfNeeded(user, parentState, {
    workspaceId: uid,
    ownerId: uid,
    role: 'parent',
  });

  const childId = toValidDocId(
    `sub_${Date.now().toString(36)}_${shortHashId(cleanName + Math.random())}`
  );
  const path = `subMasterAccounts/${childId}`;

  try {
    await setDoc(doc(db, 'subMasterAccounts', childId), {
      id: childId,
      parentOwnerId: uid,
      parentWorkspaceId: uid,
      name: cleanName,
      designatedEmail: cleanEmail,
      childPin: cleanPin,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (cleanEmail) {
      const emailKey = toEmailApprovalDocId(cleanEmail);
      try {
        const approvalSnap = await getDoc(doc(db, 'emailApprovals', emailKey));
        if (approvalSnap.exists() && approvalSnap.data()?.masterWorkspaceId) {
          await updateDoc(doc(db, 'emailApprovals', emailKey), {
            masterWorkspaceId: '',
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-blocking isolation sync for existing approval doc
      }
    }
    return {
      id: childId,
      parentOwnerId: uid,
      parentWorkspaceId: uid,
      name: cleanName,
      designatedEmail: cleanEmail,
      childPin: cleanPin,
      status: 'active',
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSubMasterAccountStatusDoc(
  user: User,
  current: SubMasterAccount,
  status: SubMasterStatus
): Promise<void> {
  assertApprovedEmailSession(user);
  const childId = toValidDocId(current.id);
  const path = `subMasterAccounts/${childId}`;
  try {
    await updateDoc(doc(db, 'subMasterAccounts', childId), {
      name: clamp(current.name, 100),
      childPin: clamp(current.childPin, 20),
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSubMasterAccountDoc(
  user: User,
  childId: string
): Promise<void> {
  assertApprovedEmailSession(user);
  const cleanId = toValidDocId(childId);
  const path = `subMasterAccounts/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'subMasterAccounts', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function parseEmailApprovalDoc(
  id: string,
  data: Record<string, unknown>
): EmailApprovalRecord {
  const statusRaw = String(data.status || 'pending');
  const status: EmailApprovalStatus =
    statusRaw === 'approved'
      ? 'approved'
      : statusRaw === 'rejected'
        ? 'rejected'
        : 'pending';
  const toMillisVal = (raw: unknown): number | undefined => {
    if (
      raw &&
      typeof raw === 'object' &&
      'toMillis' in raw &&
      typeof (raw as { toMillis?: unknown }).toMillis === 'function'
    ) {
      return (raw as { toMillis: () => number }).toMillis();
    }
    return undefined;
  };
  return {
    emailKey: String(data.emailKey || id),
    email: String(data.email || '').trim().toLowerCase(),
    requesterUid: String(data.requesterUid || ''),
    displayName: String(data.displayName || ''),
    status,
    reviewedByEmail: String(data.reviewedByEmail || ''),
    reviewNote: String(data.reviewNote || ''),
    requestedAtLabel: String(data.requestedAtLabel || ''),
    reviewedAtLabel: String(data.reviewedAtLabel || ''),
    masterWorkspaceId: String(data.masterWorkspaceId || ''),
    createdAtMs: toMillisVal(data.createdAt),
    updatedAtMs: toMillisVal(data.updatedAt),
  };
}

export async function ensureAndFetchOwnEmailApproval(
  user: User
): Promise<EmailApprovalRecord> {
  assertVerifiedUser(user);
  const emailLower = (user.email || '').trim().toLowerCase();
  const emailKey = toEmailApprovalDocId(emailLower);

  if (isMasterAdminEmail(emailLower)) {
    setApprovedEmailSession(user, true);
    return {
      emailKey,
      email: emailLower,
      requesterUid: toValidDocId(user.uid),
      displayName: clamp(user.displayName || 'Master Leader', 120),
      status: 'approved',
      reviewedByEmail: MASTER_ADMIN_EMAIL,
      reviewNote: 'Master Leader Account',
      requestedAtLabel: formatLocalDateTime(),
      reviewedAtLabel: formatLocalDateTime(),
      masterWorkspaceId: toValidDocId(user.uid),
    };
  }

  const path = `emailApprovals/${emailKey}`;
  const ref = doc(db, 'emailApprovals', emailKey);

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (error) {
    setApprovedEmailSession(user, false);
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (existingSnap.exists()) {
    const rec = parseEmailApprovalDoc(
      existingSnap.id,
      existingSnap.data() as Record<string, unknown>
    );
    setApprovedEmailSession(user, rec.status === 'approved');
    return rec;
  }

  const requestedAtLabel = formatLocalDateTime();
  const uid = toValidDocId(user.uid);
  const displayName = clamp(user.displayName || '', 120);
  try {
    await setDoc(ref, {
      emailKey,
      email: emailLower,
      requesterUid: uid,
      displayName,
      status: 'pending',
      reviewedByEmail: '',
      reviewNote: '',
      requestedAtLabel,
      reviewedAtLabel: '',
      masterWorkspaceId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setApprovedEmailSession(user, false);
    return {
      emailKey,
      email: emailLower,
      requesterUid: uid,
      displayName,
      status: 'pending',
      reviewedByEmail: '',
      reviewNote: '',
      requestedAtLabel,
      reviewedAtLabel: '',
      masterWorkspaceId: '',
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    // Handle concurrent creation race (for example, auth listener + sign-in popup racing)
    try {
      const retrySnap = await getDoc(ref);
      if (retrySnap.exists()) {
        const rec = parseEmailApprovalDoc(
          retrySnap.id,
          retrySnap.data() as Record<string, unknown>
        );
        setApprovedEmailSession(user, rec.status === 'approved');
        return rec;
      }
    } catch {
      // Fall through to structured error reporting below
    }
    setApprovedEmailSession(user, false);
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeToOwnEmailApproval(
  user: User,
  onUpdate: (record: EmailApprovalRecord | null) => void,
  onSyncError?: (err: Error) => void
): Unsubscribe {
  assertVerifiedUser(user);
  const emailLower = (user.email || '').trim().toLowerCase();
  const emailKey = toEmailApprovalDocId(emailLower);
  const path = `emailApprovals/${emailKey}`;

  if (isMasterAdminEmail(emailLower)) {
    setApprovedEmailSession(user, true);
    return () => {};
  }

  return onSnapshot(
    doc(db, 'emailApprovals', emailKey),
    (snapshot) => {
      if (!snapshot.exists()) {
        setApprovedEmailSession(user, false);
        onUpdate(null);
        return;
      }
      const rec = parseEmailApprovalDoc(
        snapshot.id,
        snapshot.data() as Record<string, unknown>
      );
      setApprovedEmailSession(user, rec.status === 'approved');
      onUpdate(rec);
    },
    (error) => {
      setApprovedEmailSession(user, false);
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (err) {
        onSyncError?.(err instanceof Error ? err : new Error(String(err)));
      }
    }
  );
}

export function subscribeToAllEmailApprovals(
  adminUser: User,
  onUpdate: (records: EmailApprovalRecord[]) => void,
  onSyncError?: (err: Error) => void
): Unsubscribe {
  assertVerifiedUser(adminUser);
  if (!isMasterAdminEmail(adminUser.email)) {
    throw new Error('Only Master Leader can list pending email approvals.');
  }

  const path = 'emailApprovals';
  const q = query(collection(db, 'emailApprovals'), limit(300));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) =>
        parseEmailApprovalDoc(d.id, d.data() as Record<string, unknown>)
      );
      const priority: Record<EmailApprovalStatus, number> = {
        pending: 0,
        approved: 1,
        rejected: 2,
      };
      items.sort((a, b) => {
        const pCmp = priority[a.status] - priority[b.status];
        if (pCmp !== 0) return pCmp;
        return (
          (b.updatedAtMs ?? b.createdAtMs ?? 0) -
          (a.updatedAtMs ?? a.createdAtMs ?? 0)
        );
      });
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (err) {
        onSyncError?.(err instanceof Error ? err : new Error(String(err)));
      }
    }
  );
}

export async function reviewEmailApprovalDoc(
  adminUser: User,
  input: {
    email: string;
    requesterUid?: string;
    displayName?: string;
    status: 'approved' | 'rejected';
    reviewNote?: string;
    masterWorkspaceId?: string;
  }
): Promise<void> {
  assertVerifiedUser(adminUser);
  if (!isMasterAdminEmail(adminUser.email)) {
    throw new Error('Only Master Leader can approve or reject emails.');
  }

  const cleanEmail = clamp(input.email.trim().toLowerCase(), 128);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }

  const emailKey = toEmailApprovalDocId(cleanEmail);
  const path = `emailApprovals/${emailKey}`;
  const ref = doc(db, 'emailApprovals', emailKey);
  const reviewedAtLabel = formatLocalDateTime();
  const cleanNote = clamp((input.reviewNote || '').trim(), 300);
  const resolvedMasterWsId =
    input.status === 'approved'
      ? input.masterWorkspaceId === ''
        ? ''
        : toValidDocId(input.masterWorkspaceId || adminUser.uid)
      : '';

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Record<string, unknown>;
      const updatePayload: Record<string, unknown> = {
        status: input.status,
        reviewedByEmail: MASTER_ADMIN_EMAIL,
        reviewNote: cleanNote,
        reviewedAtLabel,
        masterWorkspaceId: resolvedMasterWsId,
        updatedAt: serverTimestamp(),
      };
      if (typeof existingData.emailKey !== 'string' || !existingData.emailKey) {
        updatePayload.emailKey = emailKey;
      }
      if (typeof existingData.requesterUid !== 'string') {
        updatePayload.requesterUid = input.requesterUid
          ? toValidDocId(input.requesterUid)
          : '';
      }
      if (typeof existingData.displayName !== 'string') {
        updatePayload.displayName = clamp(input.displayName || '', 120);
      }
      if (typeof existingData.requestedAtLabel !== 'string') {
        updatePayload.requestedAtLabel = reviewedAtLabel;
      }
      if (!existingData.createdAt) {
        updatePayload.createdAt = serverTimestamp();
      }
      await updateDoc(ref, updatePayload);
    } else {
      const reqUid = input.requesterUid ? toValidDocId(input.requesterUid) : '';
      await setDoc(ref, {
        emailKey,
        email: cleanEmail,
        requesterUid: reqUid,
        displayName: clamp(input.displayName || '', 120),
        status: input.status,
        reviewedByEmail: MASTER_ADMIN_EMAIL,
        reviewNote: cleanNote,
        requestedAtLabel: reviewedAtLabel,
        reviewedAtLabel,
        masterWorkspaceId: resolvedMasterWsId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteEmailApprovalDoc(
  adminUser: User,
  emailKey: string
): Promise<void> {
  assertVerifiedUser(adminUser);
  if (!isMasterAdminEmail(adminUser.email)) {
    throw new Error('Only Master Leader can remove email approval records.');
  }
  const cleanKey = toValidDocId(emailKey);
  const path = `emailApprovals/${cleanKey}`;
  try {
    await deleteDoc(doc(db, 'emailApprovals', cleanKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
