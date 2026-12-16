import {
  AppState,
  DailyActivityLog,
  MemberAttendanceRecord,
  Prospect,
  TraineeRecord,
  TrainingHistoryEntry,
} from '../types/app';
import { normalizeTraineeRecord } from '../data/constants';

/**
 * Parses common date/time formats stored in the app and Google Sheets:
 * - Epoch ms number
 * - ISO 8601 timestamp ("2026-12-14T10:15:30.000Z")
 * - Local display format ("2026-12-14 02:35 PM")
 * - Date-only key ("2026-12-14")
 */
export function parseTimestampMs(
  value: string | number | null | undefined
): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : 0;
  }
  const raw = String(value ?? '').trim();
  if (!raw) return 0;

  const amPmMatch = raw.match(
    /^(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i
  );
  if (amPmMatch) {
    const [, y, m, d, hhStr, mmStr, ssStr, period] = amPmMatch;
    let hh = Number(hhStr);
    const mm = Number(mmStr);
    const ss = Number(ssStr || 0);
    if (period.toUpperCase() === 'PM' && hh < 12) hh += 12;
    if (period.toUpperCase() === 'AM' && hh === 12) hh = 0;
    const dt = new Date(Number(y), Number(m) - 1, Number(d), hh, mm, ss, 0);
    return Number.isNaN(dt.getTime()) ? 0 : dt.getTime();
  }

  const dateOnlyMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    const [, y, m, d] = dateOnlyMatch;
    const dt = new Date(Number(y), Number(m) - 1, Number(d), 12, 0, 0, 0);
    return Number.isNaN(dt.getTime()) ? 0 : dt.getTime();
  }

  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function getProspectTimestampMs(p: Prospect): number {
  return Math.max(
    parseTimestampMs(p.editedAt),
    parseTimestampMs(p.connectupAt),
    parseTimestampMs(p.updatedAt)
  );
}

export function getDailyLogTimestampMs(log: DailyActivityLog): number {
  return Math.max(
    parseTimestampMs(log.editedAt),
    parseTimestampMs(log.createdAt),
    parseTimestampMs(log.date)
  );
}

function prospectIdentityKey(p: Prospect): string {
  return `${p.leader.trim().toLowerCase()}::${(p.member || p.leader).trim().toLowerCase()}::${p.name.trim().toLowerCase()}`;
}

export interface ProspectMergeResult {
  merged: Prospect[];
  changedProspects: Prospect[];
  keptLocalCount: number;
  updatedFromRemoteCount: number;
  addedFromRemoteCount: number;
}

/**
 * Merges remote (Google Sheet) prospects into local/Firestore prospects without
 * ever letting an older sheet row overwrite a newer local/Firestore edit.
 */
export function mergeProspectsByTimestamp(
  localProspects: Prospect[],
  remoteProspects: Prospect[],
  remoteBatchTimestamp?: string | null
): ProspectMergeResult {
  const remoteBatchMs = parseTimestampMs(remoteBatchTimestamp);
  const byId = new Map<string, Prospect>();
  const idByIdentity = new Map<string, string>();

  const merged: Prospect[] = localProspects.map((p) => {
    byId.set(p.id, p);
    if (p.name.trim()) {
      idByIdentity.set(prospectIdentityKey(p), p.id);
    }
    return p;
  });

  const changedProspects: Prospect[] = [];
  let keptLocalCount = 0;
  let updatedFromRemoteCount = 0;
  let addedFromRemoteCount = 0;

  for (const remote of remoteProspects) {
    const directMatch = byId.get(remote.id);
    const matchedId =
      directMatch?.id ||
      (remote.name.trim()
        ? idByIdentity.get(prospectIdentityKey(remote))
        : undefined);

    if (!matchedId) {
      const normalizedRemote: Prospect = {
        ...remote,
        editedAt:
          getProspectTimestampMs(remote) || remoteBatchMs || Date.now(),
      };
      merged.push(normalizedRemote);
      byId.set(normalizedRemote.id, normalizedRemote);
      if (normalizedRemote.name.trim()) {
        idByIdentity.set(prospectIdentityKey(normalizedRemote), normalizedRemote.id);
      }
      changedProspects.push(normalizedRemote);
      addedFromRemoteCount += 1;
      continue;
    }

    const existing = byId.get(matchedId)!;
    const localTs = getProspectTimestampMs(existing);
    const remoteRowTs = getProspectTimestampMs(remote);
    const effectiveRemoteTs = remoteRowTs || remoteBatchMs;

    if (localTs > effectiveRemoteTs) {
      keptLocalCount += 1;
      continue;
    }

    const isSame =
      existing.name === remote.name &&
      existing.phone === remote.phone &&
      existing.zone === remote.zone &&
      existing.stage === remote.stage &&
      existing.note === remote.note &&
      (existing.member || existing.leader) === (remote.member || remote.leader);

    if (isSame) {
      continue;
    }

    const nextProspect: Prospect = {
      ...existing,
      ...remote,
      id: existing.id,
      slotNumber: existing.slotNumber ?? remote.slotNumber,
      editedAt: Math.max(effectiveRemoteTs, localTs, Date.now()),
    };
    const idx = merged.findIndex((item) => item.id === existing.id);
    if (idx >= 0) {
      merged[idx] = nextProspect;
    }
    byId.set(existing.id, nextProspect);
    changedProspects.push(nextProspect);
    updatedFromRemoteCount += 1;
  }

  return {
    merged,
    changedProspects,
    keptLocalCount,
    updatedFromRemoteCount,
    addedFromRemoteCount,
  };
}

/**
 * Merges training records conservatively: preserves historical completion events,
 * trainer assignments, and checklist dates from both local/Firestore and remote sources.
 */
export function mergeTrainingRecordsSafe(
  localMap: Record<string, TraineeRecord>,
  remoteMap: Record<string, TraineeRecord>
): Record<string, TraineeRecord> {
  const next: Record<string, TraineeRecord> = {};
  for (const [k, v] of Object.entries(localMap || {})) {
    next[k] = normalizeTraineeRecord(v);
  }

  for (const [trainee, rawRemoteRec] of Object.entries(remoteMap || {})) {
    const remoteRec = normalizeTraineeRecord(rawRemoteRec);
    const localRec = next[trainee];
    if (!localRec) {
      next[trainee] = remoteRec;
      continue;
    }

    const mergedHistory: TrainingHistoryEntry[] = [];
    const seenIndexByKey = new Map<string, number>();
    const addEntry = (entry: TrainingHistoryEntry) => {
      if (!entry.trainingName || !entry.completedAt) return;
      const trainingName = entry.trainingName.trim();
      const completedAt = entry.completedAt.trim();
      const date = (entry.date || completedAt.slice(0, 10)).trim();
      const trainerName = (entry.trainerName || '').trim();
      const key = `${trainingName.toLowerCase()}::${completedAt}`;
      const existingIdx = seenIndexByKey.get(key);
      if (existingIdx !== undefined) {
        const existing = mergedHistory[existingIdx];
        mergedHistory[existingIdx] = {
          ...existing,
          ...(existing.date || date ? { date: existing.date || date } : {}),
          ...(existing.trainerName || trainerName
            ? { trainerName: existing.trainerName || trainerName }
            : {}),
        };
        return;
      }
      seenIndexByKey.set(key, mergedHistory.length);
      mergedHistory.push({
        trainingName,
        completedAt,
        ...(date ? { date } : {}),
        ...(trainerName ? { trainerName } : {}),
      });
    };

    for (const item of localRec.trainingHistory || []) addEntry(item);
    for (const item of remoteRec.trainingHistory || []) addEntry(item);

    const mergedTrainerNames: Record<string, string> = {
      ...(remoteRec.trainerNames || {}),
      ...(localRec.trainerNames || {}),
    };
    for (const [k, v] of Object.entries(remoteRec.trainerNames || {})) {
      if (!mergedTrainerNames[k] && v) mergedTrainerNames[k] = v;
    }

    const mergeDateDict = (
      localDict: Record<number, string>,
      remoteDict: Record<number, string>
    ) => {
      const combined: Record<number, string> = { ...localDict };
      for (const [kStr, remoteDate] of Object.entries(remoteDict || {})) {
        const key = Number(kStr);
        if (Number.isNaN(key) || !remoteDate) continue;
        const localDate = combined[key];
        if (!localDate) {
          combined[key] = remoteDate;
        } else if (
          parseTimestampMs(remoteDate) > parseTimestampMs(localDate)
        ) {
          combined[key] = remoteDate;
        }
      }
      return combined;
    };

    next[trainee] = {
      trainingHistory: mergedHistory.slice(0, 200),
      trainerNames: mergedTrainerNames,
      c1: mergeDateDict(localRec.c1 || {}, remoteRec.c1 || {}),
      c2: mergeDateDict(localRec.c2 || {}, remoteRec.c2 || {}),
      editedAt:
        Math.max(localRec.editedAt || 0, remoteRec.editedAt || 0) || Date.now(),
    };
  }

  return next;
}

export interface DailyLogMergeResult {
  merged: DailyActivityLog[];
  changedLogs: DailyActivityLog[];
  keptLocalCount: number;
}

export function mergeDailyLogsWithDiff(
  localLogs: DailyActivityLog[],
  remoteLogs: DailyActivityLog[]
): DailyLogMergeResult {
  const map = new Map<string, DailyActivityLog>();
  const keyFor = (l: DailyActivityLog) =>
    `${l.leader.trim().toLowerCase()}::${(l.member || l.leader).trim().toLowerCase()}::${l.date}`;

  for (const l of localLogs) {
    map.set(keyFor(l), l);
  }
  const changedLogs: DailyActivityLog[] = [];
  let keptLocalCount = 0;

  for (const remote of remoteLogs) {
    const k = keyFor(remote);
    const existing = map.get(k);
    if (!existing) {
      map.set(k, remote);
      changedLogs.push(remote);
      continue;
    }
    if (getDailyLogTimestampMs(existing) > getDailyLogTimestampMs(remote)) {
      keptLocalCount += 1;
      continue;
    }
    const isSame =
      existing.callsDone === remote.callsDone &&
      existing.infoGiven === remote.infoGiven &&
      existing.detailGiven === remote.detailGiven &&
      existing.plansShown === remote.plansShown &&
      existing.signups === remote.signups &&
      (existing.note || '') === (remote.note || '');
    if (isSame) {
      continue;
    }
    const mergedLog: DailyActivityLog = {
      ...existing,
      ...remote,
      id: existing.id,
      editedAt: Math.max(
        getDailyLogTimestampMs(existing),
        getDailyLogTimestampMs(remote),
        Date.now()
      ),
    };
    map.set(k, mergedLog);
    changedLogs.push(mergedLog);
  }
  return {
    merged: Array.from(map.values()),
    changedLogs,
    keptLocalCount,
  };
}

export function mergeDailyLogsByTimestamp(
  localLogs: DailyActivityLog[],
  remoteLogs: DailyActivityLog[]
): DailyActivityLog[] {
  return mergeDailyLogsWithDiff(localLogs, remoteLogs).merged;
}

export interface MemberAttendanceMergeResult {
  merged: MemberAttendanceRecord[];
  changedAttendance: MemberAttendanceRecord[];
  keptLocalCount: number;
}

export function mergeMemberAttendanceWithDiff(
  localList: MemberAttendanceRecord[],
  remoteList: MemberAttendanceRecord[]
): MemberAttendanceMergeResult {
  const map = new Map<string, MemberAttendanceRecord>();
  const keyFor = (r: MemberAttendanceRecord) =>
    `${r.date}::${r.leader.trim().toLowerCase()}::${r.memberName.trim().toLowerCase()}`;

  for (const r of localList) {
    map.set(keyFor(r), r);
  }
  const changedAttendance: MemberAttendanceRecord[] = [];
  let keptLocalCount = 0;

  for (const r of remoteList) {
    const k = keyFor(r);
    const existing = map.get(k);
    if (!existing) {
      map.set(k, r);
      changedAttendance.push(r);
      continue;
    }
    const localMs = Math.max(
      parseTimestampMs(existing.editedAt),
      parseTimestampMs(existing.markedAt)
    );
    const remoteMs = Math.max(
      parseTimestampMs(r.editedAt),
      parseTimestampMs(r.markedAt)
    );
    if (localMs > remoteMs) {
      keptLocalCount += 1;
      continue;
    }
    if (existing.status === r.status && existing.markedAt === r.markedAt) {
      continue;
    }
    const mergedRec: MemberAttendanceRecord = {
      ...existing,
      ...r,
      id: existing.id,
      editedAt: Math.max(localMs, remoteMs, Date.now()),
    };
    map.set(k, mergedRec);
    changedAttendance.push(mergedRec);
  }
  return {
    merged: Array.from(map.values()),
    changedAttendance,
    keptLocalCount,
  };
}

export function mergeMemberAttendanceByTimestamp(
  localList: MemberAttendanceRecord[],
  remoteList: MemberAttendanceRecord[]
): MemberAttendanceRecord[] {
  return mergeMemberAttendanceWithDiff(localList, remoteList).merged;
}

export function mergeLeaderMembersSafe(
  localMembers: Record<string, string[]> = {},
  remoteMembers: Record<string, string[]> = {}
): Record<string, string[]> {
  const merged: Record<string, string[]> = { ...localMembers };
  for (const [leader, list] of Object.entries(remoteMembers)) {
    const existing = merged[leader] || [];
    merged[leader] = Array.from(new Set([...existing, ...list].filter(Boolean)));
  }
  return merged;
}

export function mergeSheetPullIntoState(
  currentState: AppState,
  pulled: {
    title: string;
    leaders?: string[];
    leaderMembers?: Record<string, string[]>;
    prospects?: Prospect[];
    dailyLogs?: DailyActivityLog[];
    memberAttendance?: MemberAttendanceRecord[];
    trainingRecords?: Record<string, TraineeRecord>;
    challengeStartDate?: string;
    lastSyncedAt?: string | null;
    spreadsheetId?: string;
  }
): {
  nextState: AppState;
  changedProspects: Prospect[];
  changedDailyLogs: DailyActivityLog[];
  changedAttendance: MemberAttendanceRecord[];
  keptLocalCount: number;
} {
  const prospectMerge = pulled.prospects
    ? mergeProspectsByTimestamp(
        currentState.prospects,
        pulled.prospects,
        pulled.lastSyncedAt
      )
    : {
        merged: currentState.prospects,
        changedProspects: [] as Prospect[],
        keptLocalCount: 0,
      };

  const dailyMerge = pulled.dailyLogs
    ? mergeDailyLogsWithDiff(currentState.dailyLogs || [], pulled.dailyLogs)
    : {
        merged: currentState.dailyLogs || [],
        changedLogs: [] as DailyActivityLog[],
        keptLocalCount: 0,
      };

  const attMerge = pulled.memberAttendance
    ? mergeMemberAttendanceWithDiff(
        currentState.memberAttendance || [],
        pulled.memberAttendance
      )
    : {
        merged: currentState.memberAttendance || [],
        changedAttendance: [] as MemberAttendanceRecord[],
        keptLocalCount: 0,
      };

  const mergedLeaders = pulled.leaders?.length
    ? Array.from(new Set([...currentState.leaders, ...pulled.leaders]))
    : currentState.leaders;

  const mergedLeaderMembers = pulled.leaderMembers
    ? mergeLeaderMembersSafe(currentState.leaderMembers, pulled.leaderMembers)
    : currentState.leaderMembers;

  const mergedTraining = pulled.trainingRecords
    ? mergeTrainingRecordsSafe(
        currentState.trainingRecords,
        pulled.trainingRecords
      )
    : currentState.trainingRecords;

  return {
    nextState: {
      ...currentState,
      spreadsheetId: pulled.spreadsheetId ?? currentState.spreadsheetId,
      spreadsheetTitle: pulled.title || currentState.spreadsheetTitle,
      leaders: mergedLeaders,
      leaderMembers: mergedLeaderMembers,
      prospects: prospectMerge.merged,
      dailyLogs: dailyMerge.merged,
      memberAttendance: attMerge.merged,
      trainingRecords: mergedTraining,
      challengeStartDate:
        currentState.challengeStartDate || pulled.challengeStartDate || currentState.challengeStartDate,
      lastSyncedAt: new Date().toISOString(),
    },
    changedProspects: prospectMerge.changedProspects,
    changedDailyLogs: dailyMerge.changedLogs,
    changedAttendance: attMerge.changedAttendance,
    keptLocalCount:
      prospectMerge.keptLocalCount +
      dailyMerge.keptLocalCount +
      attMerge.keptLocalCount,
  };
}
