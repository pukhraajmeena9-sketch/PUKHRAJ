import {
  DailyActivityLog,
  FunnelStage,
  Prospect,
  TeamMember,
  Zone,
} from '../types/app';
import { FUNNEL_STAGES, ZONES, getLocalDateKey } from '../data/constants';
import { parseTimestampMs } from '../utils/syncMerge';

export const TARGET_GOOGLE_SHEET_ID =
  import.meta.env.VITE_TARGET_GOOGLE_SHEET_ID?.trim() || '';

export const GOOGLE_SHEET_API_URL =
  import.meta.env.VITE_GOOGLE_SHEET_API_URL?.trim() ||
  '<PASTE_YOUR_WEB_APP_URL_HERE>';

export function isAppsScriptConfigured(): boolean {
  return (
    Boolean(GOOGLE_SHEET_API_URL) &&
    !GOOGLE_SHEET_API_URL.includes('<PASTE_YOUR_WEB_APP_URL_HERE>') &&
    /^https?:\/\//i.test(GOOGLE_SHEET_API_URL)
  );
}

export type AppsScriptEntityType = 'member' | 'prospect' | 'dailyLog';
export type AppsScriptAction = 'create' | 'update' | 'delete';

export interface AppsScriptPostPayload {
  sheetId: string;
  action: AppsScriptAction;
  type: AppsScriptEntityType;
  leaderId: string;
  id: string;
  row: Array<string | number>;
}

export function buildMemberRow(member: TeamMember): Array<string | number> {
  return [
    member.leaderId,
    member.leaderName,
    member.id,
    member.name,
    member.phone || '',
    member.addedDate,
  ];
}

export function buildProspectRow(prospect: Prospect): Array<string | number> {
  return [
    prospect.leader,
    prospect.id,
    prospect.name,
    prospect.stage,
    prospect.zone,
    prospect.note || '',
    prospect.updatedAt,
  ];
}

export function buildDailyLogRow(log: DailyActivityLog): Array<string | number> {
  return [
    log.leader,
    log.id,
    log.date,
    log.callsDone,
    log.infoGiven,
    log.detailGiven ?? 0,
    log.plansShown,
    log.signups,
    log.note || '',
  ];
}

let appsScriptPostQueue: Promise<unknown> = Promise.resolve();

/**
 * Sends a serialized POST request to Google Apps Script using text/plain;charset=utf-8
 * to avoid CORS preflight (OPTIONS) failures and race conditions.
 */
export async function postToGoogleSheetApi(
  payload: AppsScriptPostPayload
): Promise<boolean> {
  if (!isAppsScriptConfigured()) {
    return false;
  }

  const run = async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(GOOGLE_SHEET_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      return res.ok || res.type === 'opaque';
    } catch (err) {
      console.error('Google Sheet Apps Script POST failed:', err);
      return false;
    } finally {
      window.clearTimeout(timer);
    }
  };

  const next = appsScriptPostQueue.then(run, run);
  appsScriptPostQueue = next.catch(() => {});
  return next;
}

const pendingDebounceTimers = new Map<string, number>();

export function postToGoogleSheetApiDebounced(
  debounceKey: string,
  payload: AppsScriptPostPayload,
  delayMs = 1000
): void {
  if (!isAppsScriptConfigured()) return;

  const existing = pendingDebounceTimers.get(debounceKey);
  if (existing) {
    window.clearTimeout(existing);
  }
  const timerId = window.setTimeout(() => {
    pendingDebounceTimers.delete(debounceKey);
    void postToGoogleSheetApi(payload);
  }, delayMs);
  pendingDebounceTimers.set(debounceKey, timerId);
}

export interface LeaderSheetPullResult {
  teamMembers: TeamMember[];
  prospects: Prospect[];
  dailyLogs: DailyActivityLog[];
}

function normalizeTeamMember(raw: unknown, fallbackLeader: string): TeamMember | null {
  if (Array.isArray(raw)) {
    const leaderId = String(raw[0] ?? fallbackLeader).trim();
    const leaderName = String(raw[1] ?? leaderId).trim();
    const id = String(raw[2] ?? '').trim();
    const name = String(raw[3] ?? '').trim();
    const phone = String(raw[4] ?? '—').trim() || '—';
    const addedDate = String(raw[5] ?? getLocalDateKey()).trim();
    if (!id || !name) return null;
    return { id, leaderId, leaderName, name, phone, addedDate };
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const id = String(obj.id ?? obj.memberId ?? '').trim();
    const name = String(obj.name ?? obj.memberName ?? '').trim();
    const leaderId = String(obj.leaderId ?? obj.leader ?? fallbackLeader).trim();
    const leaderName = String(obj.leaderName ?? leaderId).trim();
    const phone = String(obj.phone ?? '—').trim() || '—';
    const addedDate = String(obj.addedDate ?? obj.date ?? getLocalDateKey()).trim();
    if (!id || !name) return null;
    return { id, leaderId, leaderName, name, phone, addedDate };
  }
  return null;
}

function normalizeProspect(raw: unknown, fallbackLeader: string): Prospect | null {
  if (Array.isArray(raw)) {
    const leader = String(raw[0] ?? fallbackLeader).trim();
    const id = String(raw[1] ?? '').trim();
    const name = String(raw[2] ?? '').trim();
    const stageRaw = String(raw[3] ?? 'Name List').trim() as FunnelStage;
    const zoneRaw = String(raw[4] ?? 'Pending').trim() as Zone;
    const note = String(raw[5] ?? '').trim();
    const updatedAt = String(raw[6] ?? getLocalDateKey()).trim();
    if (!id && !name) return null;
    return {
      id: id || `sheet_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      leader,
      name,
      phone: '—',
      stage: FUNNEL_STAGES.includes(stageRaw) ? stageRaw : 'Name List',
      zone: ZONES.includes(zoneRaw) ? zoneRaw : 'Pending',
      note,
      updatedAt,
      connectupAt: updatedAt,
      editedAt: parseTimestampMs(updatedAt) || undefined,
    };
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const leader = String(obj.leader ?? obj.leaderId ?? fallbackLeader).trim();
    const id = String(obj.id ?? '').trim();
    const name = String(obj.name ?? '').trim();
    const stageRaw = String(obj.stage ?? 'Name List').trim() as FunnelStage;
    const zoneRaw = String(obj.status ?? obj.zone ?? 'Pending').trim() as Zone;
    const note = String(obj.remark ?? obj.note ?? '').trim();
    const updatedAt = String(obj.updatedAt ?? getLocalDateKey()).trim();
    const connectupAt = String(obj.connectupAt ?? updatedAt).trim();
    const editedAt = Math.max(
      parseTimestampMs(obj.editedAt as string | number | undefined),
      parseTimestampMs(connectupAt),
      parseTimestampMs(updatedAt)
    );
    if (!id && !name) return null;
    return {
      id: id || `sheet_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      leader,
      name,
      phone: String(obj.phone ?? '—').trim() || '—',
      stage: FUNNEL_STAGES.includes(stageRaw) ? stageRaw : 'Name List',
      zone: ZONES.includes(zoneRaw) ? zoneRaw : 'Pending',
      note,
      updatedAt,
      connectupAt,
      editedAt: editedAt || undefined,
    };
  }
  return null;
}

function normalizeDailyLog(raw: unknown, fallbackLeader: string): DailyActivityLog | null {
  if (Array.isArray(raw)) {
    const leader = String(raw[0] ?? fallbackLeader).trim();
    const id = String(raw[1] ?? '').trim();
    const date = String(raw[2] ?? '').trim();
    if (!date) return null;
    return {
      id: id || `log_${date}_${leader}`,
      leader,
      date,
      callsDone: Number(raw[3]) || 0,
      infoGiven: Number(raw[4]) || 0,
      detailGiven: Number(raw[5]) || 0,
      plansShown: Number(raw[6]) || 0,
      signups: Number(raw[7]) || 0,
      note: String(raw[8] ?? '').trim(),
      createdAt: date,
      editedAt: parseTimestampMs(date) || undefined,
    };
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const leader = String(obj.leader ?? obj.leaderId ?? fallbackLeader).trim();
    const date = String(obj.date ?? '').trim();
    if (!date) return null;
    const createdAt = String(obj.createdAt ?? date).trim();
    const editedAt = Math.max(
      parseTimestampMs(obj.editedAt as string | number | undefined),
      parseTimestampMs(createdAt),
      parseTimestampMs(date)
    );
    return {
      id: String(obj.id ?? `log_${date}_${leader}`).trim(),
      leader,
      date,
      callsDone: Number(obj.calls ?? obj.callsDone) || 0,
      infoGiven: Number(obj.info ?? obj.infoGiven) || 0,
      detailGiven: Number(obj.detail ?? obj.detailGiven) || 0,
      plansShown: Number(obj.plans ?? obj.plansShown) || 0,
      signups: Number(obj.signups) || 0,
      note: String(obj.remarks ?? obj.note ?? '').trim(),
      createdAt,
      editedAt: editedAt || undefined,
    };
  }
  return null;
}

/**
 * Fetches existing teamMembers, prospects, and dailyLogs for a specific leader
 * via GET `${GOOGLE_SHEET_API_URL}?leaderId=...`.
 */
export async function fetchLeaderDataFromAppsScript(
  leaderId: string,
  sheetId = TARGET_GOOGLE_SHEET_ID
): Promise<LeaderSheetPullResult | null> {
  if (!isAppsScriptConfigured() || !leaderId.trim()) {
    return null;
  }

  const sep = GOOGLE_SHEET_API_URL.includes('?') ? '&' : '?';
  const url = `${GOOGLE_SHEET_API_URL}${sep}leaderId=${encodeURIComponent(
    leaderId
  )}&sheetId=${encodeURIComponent(sheetId)}`;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 15000);
  let res: Response;
  try {
    res = await fetch(url, { method: 'GET', signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
  if (!res.ok) {
    throw new Error(`Google Sheet sync failed (${res.status})`);
  }

  const json = (await res.json()) as {
    teamMembers?: unknown[];
    members?: unknown[];
    prospects?: unknown[];
    dailyLogs?: unknown[];
  };

  const rawMembers = Array.isArray(json.teamMembers)
    ? json.teamMembers
    : Array.isArray(json.members)
      ? json.members
      : [];
  const rawProspects = Array.isArray(json.prospects) ? json.prospects : [];
  const rawLogs = Array.isArray(json.dailyLogs) ? json.dailyLogs : [];

  const leaderNorm = leaderId.trim().toLowerCase();

  const teamMembers = rawMembers
    .map((m) => normalizeTeamMember(m, leaderId))
    .filter(
      (m): m is TeamMember =>
        Boolean(m) && m!.leaderId.trim().toLowerCase() === leaderNorm
    );

  const prospects = rawProspects
    .map((p) => normalizeProspect(p, leaderId))
    .filter(
      (p): p is Prospect =>
        Boolean(p) && p!.leader.trim().toLowerCase() === leaderNorm
    );

  const dailyLogs = rawLogs
    .map((l) => normalizeDailyLog(l, leaderId))
    .filter(
      (l): l is DailyActivityLog =>
        Boolean(l) && l!.leader.trim().toLowerCase() === leaderNorm
    );

  return { teamMembers, prospects, dailyLogs };
}
