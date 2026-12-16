import {
  AppState,
  DailyActivityLog,
  FunnelStage,
  MemberAttendanceRecord,
  MemberAttendanceStatus,
  Prospect,
  TraineeRecord,
  Zone,
} from '../types/app';
import {
  FUNNEL_STAGES,
  ZONES,
  createEmptyTraineeRecord,
  findTrainerModule,
  getLocalDateKey,
  getTrainerModuleTitle,
  normalizeTraineeRecord,
} from '../data/constants';
import { parseTimestampMs } from '../utils/syncMerge';

const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';
const SHEETS_TIMEOUT_MS = 25000;

let sheetOperationQueue: Promise<unknown> = Promise.resolve();

export function enqueueSheetOperation<T>(task: () => Promise<T>): Promise<T> {
  const next = sheetOperationQueue.then(task, task);
  sheetOperationQueue = next.catch(() => {});
  return next;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = SHEETS_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export const TAB_LEADERS = 'Leaders';
export const TAB_PARTNER_NAME_LIST = 'Partner_Name_List';
export const TAB_PROSPECTS = 'Prospects';
export const TAB_DAILY_LOGS = 'Daily_Logs';
export const TAB_ATTENDANCE = 'Attendance';
export const TAB_TRAINING_LOG = 'Training_Log';
export const TAB_TRAINING_CHECKLISTS = 'Training_Checklists';
export const TAB_SETTINGS = 'Settings';

export const REQUIRED_TABS = [
  TAB_LEADERS,
  TAB_PARTNER_NAME_LIST,
  TAB_PROSPECTS,
  TAB_DAILY_LOGS,
  TAB_ATTENDANCE,
  TAB_TRAINING_LOG,
  TAB_TRAINING_CHECKLISTS,
  TAB_SETTINGS,
];

const MAX_PERSON_TABS = 60;

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  sheets: string[];
  sheetIdsByTitle: Record<string, number>;
  spreadsheetUrl: string;
}

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) {
    return match[1];
  }
  return trimmed;
}

function cleanCell(value: string | number | undefined | null): string {
  return String(value ?? '')
    .replace(/\r?\n+/g, ' ')
    .trim();
}

function sanitizeTabTitle(raw: string, usedLowerNames: Set<string>): string {
  const base = raw
    .replace(/[\[\]\*\?\/\\:]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90) || 'Member';

  let candidate = base;
  let suffix = 2;
  while (usedLowerNames.has(candidate.toLowerCase())) {
    const suffixStr = ` (${suffix})`;
    candidate = `${base.slice(0, 90 - suffixStr.length)}${suffixStr}`;
    suffix += 1;
  }
  usedLowerNames.add(candidate.toLowerCase());
  return candidate;
}

function quoteTabRange(tabName: string, range = 'A:Z'): string {
  return `'${tabName.replace(/'/g, "''")}'!${range}`;
}

async function handleSheetsResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Google Sheets API error (${res.status})`;
    try {
      const errJson = await res.json();
      if (errJson?.error?.message) {
        message = errJson.error.message;
      }
    } catch {
      // ignore json parse failure
    }
    const err = new Error(message) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return res.json() as Promise<T>;
}

export async function getSpreadsheetMetadata(
  spreadsheetId: string,
  accessToken: string
): Promise<SpreadsheetMetadata> {
  const res = await fetchWithTimeout(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const data = await handleSheetsResponse<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(res);

  const sheets: string[] = [];
  const sheetIdsByTitle: Record<string, number> = {};
  for (const s of data.sheets || []) {
    const title = s.properties?.title;
    if (title) {
      sheets.push(title);
      if (typeof s.properties?.sheetId === 'number') {
        sheetIdsByTitle[title] = s.properties.sheetId;
      }
    }
  }

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'PUKHRAJ TEAM',
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheets,
    sheetIdsByTitle,
  };
}

function getSortedActiveProspects(prospects: Prospect[]): Prospect[] {
  return prospects
    .filter((p) => {
      const hasName = Boolean(p.name?.trim());
      const hasNote = Boolean(p.note?.trim());
      const hasPhone = Boolean(p.phone?.trim() && p.phone.trim() !== '—');
      return hasName || hasNote || hasPhone;
    })
    .slice()
    .sort((a, b) => {
      const leaderCmp = (a.leader || '').localeCompare(b.leader || '');
      if (leaderCmp !== 0) return leaderCmp;
      const memberA = a.member || a.leader || '';
      const memberB = b.member || b.leader || '';
      const memberCmp = memberA.localeCompare(memberB);
      if (memberCmp !== 0) return memberCmp;
      const stageA = FUNNEL_STAGES.indexOf(a.stage);
      const stageB = FUNNEL_STAGES.indexOf(b.stage);
      if (stageA !== stageB) return stageA - stageB;
      const slotA = a.slotNumber ?? 999999;
      const slotB = b.slotNumber ?? 999999;
      if (slotA !== slotB) return slotA - slotB;
      return (a.name || '').localeCompare(b.name || '');
    });
}

interface PersonTabPlan {
  tabName: string;
  leader: string;
  member: string;
  rows: Prospect[];
}

function buildPersonTabsPlan(
  state: AppState,
  sortedProspects: Prospect[]
): PersonTabPlan[] {
  const usedLowerNames = new Set(REQUIRED_TABS.map((t) => t.toLowerCase()));
  const bucketMap = new Map<
    string,
    { leader: string; member: string; rows: Prospect[] }
  >();

  const ensureBucket = (leader: string, member: string) => {
    const cleanLeader = cleanCell(leader) || 'Leader';
    const cleanMember = cleanCell(member) || cleanLeader;
    const key = `${cleanLeader.toLowerCase()}::${cleanMember.toLowerCase()}`;
    let existing = bucketMap.get(key);
    if (!existing) {
      existing = { leader: cleanLeader, member: cleanMember, rows: [] };
      bucketMap.set(key, existing);
    }
    return existing;
  };

  for (const leader of state.leaders) {
    ensureBucket(leader, leader);
    const members = state.leaderMembers?.[leader] || [];
    for (const member of members) {
      if (cleanCell(member)) {
        ensureBucket(leader, member);
      }
    }
  }

  for (const p of sortedProspects) {
    const b = ensureBucket(p.leader, p.member || p.leader);
    b.rows.push(p);
  }

  const plans: PersonTabPlan[] = [];
  for (const bucket of bucketMap.values()) {
    if (plans.length >= MAX_PERSON_TABS) break;
    const isSelf =
      bucket.member.toLowerCase() === bucket.leader.toLowerCase();
    const rawTitle = isSelf
      ? bucket.leader
      : `${bucket.leader} - ${bucket.member}`;
    const tabName = sanitizeTabTitle(rawTitle, usedLowerNames);
    plans.push({
      tabName,
      leader: bucket.leader,
      member: bucket.member,
      rows: bucket.rows,
    });
  }

  return plans;
}

export async function createPukhraSpreadsheet(
  accessToken: string,
  state: AppState
): Promise<SpreadsheetMetadata> {
  return enqueueSheetOperation(async () => {
    const sortedProspects = getSortedActiveProspects(state.prospects);
    const personPlans = buildPersonTabsPlan(state, sortedProspects);
    const allTabsToCreate = [
      ...REQUIRED_TABS,
      ...personPlans.map((p) => p.tabName),
    ];

    const res = await fetchWithTimeout(SHEETS_API, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        properties: {
          title: 'PUKHRAJ TEAM',
        },
        sheets: allTabsToCreate.map((title) => ({
          properties: { title },
        })),
      }),
    });

    const created = await handleSheetsResponse<{
      spreadsheetId: string;
      spreadsheetUrl: string;
      properties?: { title?: string };
      sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
    }>(res);

    const sheets: string[] = [];
    const sheetIdsByTitle: Record<string, number> = {};
    for (const s of created.sheets || []) {
      const title = s.properties?.title;
      if (title) {
        sheets.push(title);
        if (typeof s.properties?.sheetId === 'number') {
          sheetIdsByTitle[title] = s.properties.sheetId;
        }
      }
    }

    const meta: SpreadsheetMetadata = {
      spreadsheetId: created.spreadsheetId,
      title: created.properties?.title || 'PUKHRAJ TEAM',
      spreadsheetUrl:
        created.spreadsheetUrl ||
        `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
      sheets: sheets.length > 0 ? sheets : allTabsToCreate,
      sheetIdsByTitle,
    };

    await writeStateToSheetInternal(
      meta.spreadsheetId,
      accessToken,
      state,
      meta.sheets,
      meta.sheetIdsByTitle
    );
    return meta;
  });
}

export async function ensureTabsExist(
  spreadsheetId: string,
  requiredTabNames: string[],
  existingTabs: string[],
  existingIdsByTitle: Record<string, number>,
  accessToken: string
): Promise<{ tabs: string[]; sheetIdsByTitle: Record<string, number> }> {
  const missing = requiredTabNames.filter((t) => !existingTabs.includes(t));
  if (missing.length === 0) {
    return { tabs: existingTabs, sheetIdsByTitle: existingIdsByTitle };
  }

  const res = await fetchWithTimeout(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: missing.map((title) => ({
          addSheet: { properties: { title } },
        })),
      }),
    }
  );
  const updated = await handleSheetsResponse<{
    replies?: Array<{
      addSheet?: { properties?: { sheetId?: number; title?: string } };
    }>;
  }>(res);

  const nextIds = { ...existingIdsByTitle };
  for (const reply of updated.replies || []) {
    const props = reply.addSheet?.properties;
    if (props?.title && typeof props.sheetId === 'number') {
      nextIds[props.title] = props.sheetId;
    }
  }

  return {
    tabs: [...existingTabs, ...missing],
    sheetIdsByTitle: nextIds,
  };
}

function buildValuesPayload(
  state: AppState,
  sortedProspects: Prospect[],
  personPlans: PersonTabPlan[]
) {
  // 1. Leaders & Team Members: one clean row per person
  const leadersRows: string[][] = [['Sr No', 'Leader Name', 'Team Member Name']];
  let leaderRowSn = 1;
  state.leaders.forEach((leaderName) => {
    const members =
      state.leaderMembers?.[leaderName] &&
      state.leaderMembers[leaderName].length > 0
        ? state.leaderMembers[leaderName]
        : [leaderName];
    members.forEach((memberName) => {
      leadersRows.push([
        String(leaderRowSn++),
        cleanCell(leaderName),
        cleanCell(memberName) || cleanCell(leaderName),
      ]);
    });
  });

  // 2. Partner Name List (clean human-readable columns, grouped by person)
  const partnerNameListRows: string[][] = [
    [
      'Sr No',
      'Leader',
      'Team Member',
      'Partner Name',
      'Mobile Number',
      'Connectup Status',
      'Connectup Date & Time',
      'Funnel Stage',
      'Follow-up Note',
      'Updated Date',
    ],
    ...sortedProspects.map((p, idx) => [
      String(idx + 1),
      cleanCell(p.leader),
      cleanCell(p.member || p.leader),
      cleanCell(p.name),
      cleanCell(p.phone) || '—',
      cleanCell(p.zone),
      cleanCell(p.connectupAt || p.updatedAt),
      cleanCell(p.stage),
      cleanCell(p.note),
      cleanCell(p.updatedAt),
    ]),
  ];

  // 3. Prospects Master Tab (clean columns, Record ID at end, one entry per row)
  const prospectsRows: string[][] = [
    [
      'Sr No',
      'Leader',
      'Team Member',
      'Partner Name',
      'Mobile Number',
      'Funnel Stage',
      'Connectup Status',
      'Connectup Date & Time',
      'Follow-up Note',
      'Updated Date',
      'Record ID',
    ],
    ...sortedProspects.map((p, idx) => [
      String(idx + 1),
      cleanCell(p.leader),
      cleanCell(p.member || p.leader),
      cleanCell(p.name),
      cleanCell(p.phone) || '—',
      cleanCell(p.stage),
      cleanCell(p.zone),
      cleanCell(p.connectupAt || p.updatedAt),
      cleanCell(p.note),
      cleanCell(p.updatedAt),
      cleanCell(p.id),
    ]),
  ];

  // 4. Daily Logs Tab (sorted per person and date, one entry per row)
  const sortedLogs = (state.dailyLogs || []).slice().sort((a, b) => {
    const lCmp = (a.leader || '').localeCompare(b.leader || '');
    if (lCmp !== 0) return lCmp;
    const mCmp = (a.member || a.leader || '').localeCompare(
      b.member || b.leader || ''
    );
    if (mCmp !== 0) return mCmp;
    return (b.date || '').localeCompare(a.date || '');
  });

  const dailyLogRows: string[][] = [
    [
      'Sr No',
      'Date',
      'Leader',
      'Team Member',
      'Calls Done',
      'Info Given',
      'Detail Given',
      'Plans Shown',
      'Signups',
      'Remarks',
      'Logged At',
      'Record ID',
    ],
    ...sortedLogs.map((l, idx) => [
      String(idx + 1),
      cleanCell(l.date),
      cleanCell(l.leader),
      cleanCell(l.member || l.leader),
      String(l.callsDone || 0),
      String(l.infoGiven || 0),
      String(l.detailGiven || 0),
      String(l.plansShown || 0),
      String(l.signups || 0),
      cleanCell(l.note),
      cleanCell(l.createdAt),
      cleanCell(l.id),
    ]),
  ];

  // 5. Attendance Tab (sorted by date, leader, team member)
  const sortedAttendance = (state.memberAttendance || [])
    .slice()
    .sort((a, b) => {
      const dCmp = (b.date || '').localeCompare(a.date || '');
      if (dCmp !== 0) return dCmp;
      const lCmp = (a.leader || '').localeCompare(b.leader || '');
      if (lCmp !== 0) return lCmp;
      return (a.memberName || '').localeCompare(b.memberName || '');
    });

  const attendanceRows: string[][] = [
    ['Sr No', 'Date', 'Leader', 'Team Member', 'Status', 'Marked At', 'Record ID'],
    ...sortedAttendance.map((r, idx) => [
      String(idx + 1),
      cleanCell(r.date),
      cleanCell(r.leader),
      cleanCell(r.memberName),
      cleanCell(r.status),
      cleanCell(r.markedAt),
      cleanCell(r.id),
    ]),
  ];

  // 6. Training Log & Training Checklists (sorted by Trainee Name)
  const trainingLogRows: string[][] = [
    ['Sr No', 'Trainee Name', 'Training Name', 'Trainer Name', 'Completed At'],
  ];
  const trainingChecklistsRows: string[][] = [
    ['Sr No', 'Trainee Name', 'Checklist Type', 'Item No', 'Completed Date'],
  ];

  let trainingLogSn = 1;
  let checklistSn = 1;
  Object.entries(state.trainingRecords || {})
    .sort(([a], [b]) => a.localeCompare(b))
    .forEach(([trainee, rawRec]) => {
      const rec = normalizeTraineeRecord(rawRec);
      const exportedTitles = new Set<string>();
      (rec.trainingHistory || []).forEach((item) => {
        if (!item.trainingName || !item.completedAt) return;
        const matchedMod = findTrainerModule(item.trainingName);
        const canonicalName = matchedMod ? matchedMod.titleEn : item.trainingName;
        const trainer =
          item.trainerName?.trim() ||
          (matchedMod ? rec.trainerNames?.[matchedMod.id] || '' : '');
        exportedTitles.add(canonicalName);
        trainingLogRows.push([
          String(trainingLogSn++),
          cleanCell(trainee),
          cleanCell(canonicalName),
          cleanCell(trainer),
          cleanCell(item.completedAt),
        ]);
      });

      Object.entries(rec.trainerNames || {})
        .sort(([a], [b]) => a.localeCompare(b))
        .forEach(([modId, trainer]) => {
          const cleanTrainer = cleanCell(trainer);
          if (!cleanTrainer) return;
          const title = getTrainerModuleTitle(modId);
          if (!exportedTitles.has(title)) {
            trainingLogRows.push([
              String(trainingLogSn++),
              cleanCell(trainee),
              cleanCell(title),
              cleanTrainer,
              '',
            ]);
          }
        });
      Object.entries(rec.c1 || {})
        .sort(([a], [b]) => Number(a) - Number(b))
        .forEach(([idx, date]) => {
          if (date) {
            trainingChecklistsRows.push([
              String(checklistSn++),
              cleanCell(trainee),
              'C1',
              String(idx),
              cleanCell(date),
            ]);
          }
        });
      Object.entries(rec.c2 || {})
        .sort(([a], [b]) => Number(a) - Number(b))
        .forEach(([sl, date]) => {
          if (date) {
            trainingChecklistsRows.push([
              String(checklistSn++),
              cleanCell(trainee),
              'C2',
              String(sl),
              cleanCell(date),
            ]);
          }
        });
    });

  // 7. Settings Tab
  const settingsRows: string[][] = [
    ['Setting Key', 'Setting Value'],
    ['challengeStartDate', cleanCell(state.challengeStartDate)],
    ['lastSyncedAt', new Date().toISOString()],
  ];

  const payload = [
    { range: quoteTabRange(TAB_LEADERS, 'A1'), values: leadersRows },
    {
      range: quoteTabRange(TAB_PARTNER_NAME_LIST, 'A1'),
      values: partnerNameListRows,
    },
    { range: quoteTabRange(TAB_PROSPECTS, 'A1'), values: prospectsRows },
    { range: quoteTabRange(TAB_DAILY_LOGS, 'A1'), values: dailyLogRows },
    { range: quoteTabRange(TAB_ATTENDANCE, 'A1'), values: attendanceRows },
    { range: quoteTabRange(TAB_TRAINING_LOG, 'A1'), values: trainingLogRows },
    {
      range: quoteTabRange(TAB_TRAINING_CHECKLISTS, 'A1'),
      values: trainingChecklistsRows,
    },
    { range: quoteTabRange(TAB_SETTINGS, 'A1'), values: settingsRows },
  ];

  // 8. Dedicated Per-Person Separate Tabs
  for (const plan of personPlans) {
    const personRows: string[][] = [
      [
        'Sr No',
        'Person Name',
        'Leader',
        'Partner Name',
        'Mobile Number',
        'Funnel Stage',
        'Connectup Status',
        'Connectup Date & Time',
        'Follow-up Note',
        'Updated Date',
      ],
      ...plan.rows.map((p, idx) => [
        String(idx + 1),
        cleanCell(plan.member),
        cleanCell(plan.leader),
        cleanCell(p.name),
        cleanCell(p.phone) || '—',
        cleanCell(p.stage),
        cleanCell(p.zone),
        cleanCell(p.connectupAt || p.updatedAt),
        cleanCell(p.note),
        cleanCell(p.updatedAt),
      ]),
    ];
    payload.push({
      range: quoteTabRange(plan.tabName, 'A1'),
      values: personRows,
    });
  }

  return payload;
}

async function applyHeaderFormattingBestEffort(
  spreadsheetId: string,
  tabNames: string[],
  sheetIdsByTitle: Record<string, number>,
  accessToken: string
): Promise<void> {
  const requests: Array<Record<string, unknown>> = [];
  for (const name of tabNames) {
    const sheetId = sheetIdsByTitle[name];
    if (typeof sheetId !== 'number') continue;
    requests.push(
      {
        updateSheetProperties: {
          properties: {
            sheetId,
            gridProperties: { frozenRowCount: 1 },
          },
          fields: 'gridProperties.frozenRowCount',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 0,
            endColumnIndex: 12,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: { red: 0.996, green: 0.976, blue: 0.765 },
              textFormat: {
                bold: true,
                foregroundColor: { red: 0.16, green: 0.145, blue: 0.141 },
              },
              verticalAlignment: 'MIDDLE',
            },
          },
          fields:
            'userEnteredFormat(backgroundColor,textFormat,verticalAlignment)',
        },
      },
      {
        autoResizeDimensions: {
          dimensions: {
            sheetId,
            dimension: 'COLUMNS',
            startIndex: 0,
            endIndex: 12,
          },
        },
      }
    );
  }

  if (requests.length === 0) return;

  try {
    await fetchWithTimeout(
      `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ requests }),
      }
    );
  } catch {
    // Non-critical styling step; ignore formatting failures
  }
}

export async function readSheetTabRows(
  spreadsheetId: string,
  tabName: string,
  accessToken: string
): Promise<string[][]> {
  const safeTab = quoteTabRange(tabName, 'A:Z');
  const res = await fetchWithTimeout(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(safeTab)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const data = await handleSheetsResponse<{ values?: string[][] }>(res);
  return data.values || [];
}

async function writeStateToSheetInternal(
  spreadsheetId: string,
  accessToken: string,
  state: AppState,
  knownTabs?: string[],
  knownSheetIds?: Record<string, number>
): Promise<{ title: string; syncedAt: string }> {
  const meta =
    knownTabs && knownSheetIds
      ? {
          title: state.spreadsheetTitle || 'PUKHRAJ TEAM',
          sheets: knownTabs,
          sheetIdsByTitle: knownSheetIds,
        }
      : await getSpreadsheetMetadata(spreadsheetId, accessToken);

  const sortedProspects = getSortedActiveProspects(state.prospects);
  const personPlans = buildPersonTabsPlan(state, sortedProspects);
  const desiredTabs = [
    ...REQUIRED_TABS,
    ...personPlans.map((p) => p.tabName),
  ];

  const ensured = await ensureTabsExist(
    spreadsheetId,
    desiredTabs,
    meta.sheets,
    meta.sheetIdsByTitle,
    accessToken
  );

  // Clear all desired tabs before writing so deleted entries never linger
  const clearRes = await fetchWithTimeout(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ranges: desiredTabs.map((t) => quoteTabRange(t, 'A:Z')),
      }),
    }
  );
  await handleSheetsResponse(clearRes);

  const data = buildValuesPayload(state, sortedProspects, personPlans);
  const updateRes = await fetchWithTimeout(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data,
      }),
    }
  );
  await handleSheetsResponse(updateRes);

  await applyHeaderFormattingBestEffort(
    spreadsheetId,
    desiredTabs,
    ensured.sheetIdsByTitle,
    accessToken
  );

  return {
    title: meta.title,
    syncedAt: new Date().toISOString(),
  };
}

export async function syncToGoogleSheet(
  spreadsheetId: string,
  accessToken: string,
  state: AppState,
  knownTabs?: string[]
): Promise<{ title: string; syncedAt: string }> {
  return enqueueSheetOperation(() =>
    writeStateToSheetInternal(spreadsheetId, accessToken, state, knownTabs)
  );
}

export interface PulledSheetData {
  title: string;
  sheets: string[];
  hasPukhraTabs: boolean;
  leaders?: string[];
  leaderMembers?: Record<string, string[]>;
  prospects?: Prospect[];
  dailyLogs?: DailyActivityLog[];
  memberAttendance?: MemberAttendanceRecord[];
  trainingRecords?: Record<string, TraineeRecord>;
  challengeStartDate?: string;
  lastSyncedAt?: string | null;
}

function buildHeaderIndexMap(headerRow: string[] = []): Record<string, number> {
  const map: Record<string, number> = {};
  headerRow.forEach((cell, idx) => {
    const normalized = String(cell || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
    if (normalized && map[normalized] === undefined) {
      map[normalized] = idx;
    }
  });
  return map;
}

function getCol(
  row: string[],
  headerMap: Record<string, number>,
  candidateHeaders: string[],
  fallbackIdx: number
): string {
  for (const h of candidateHeaders) {
    const idx = headerMap[h];
    if (typeof idx === 'number') {
      return (row[idx] || '').trim();
    }
  }
  return (row[fallbackIdx] || '').trim();
}

export async function pullFromGoogleSheet(
  spreadsheetId: string,
  accessToken: string
): Promise<PulledSheetData> {
  return enqueueSheetOperation(async () => {
    const meta = await getSpreadsheetMetadata(spreadsheetId, accessToken);
    const availableTabs = REQUIRED_TABS.filter((t) => meta.sheets.includes(t));

    if (availableTabs.length === 0) {
      return {
        title: meta.title,
        sheets: meta.sheets,
        hasPukhraTabs: false,
      };
    }

    const rangesQuery = availableTabs
      .map((t) => `ranges=${encodeURIComponent(quoteTabRange(t, 'A:Z'))}`)
      .join('&');

    const res = await fetchWithTimeout(
      `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values:batchGet?${rangesQuery}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    const batch = await handleSheetsResponse<{
      valueRanges?: Array<{ range?: string; values?: string[][] }>;
    }>(res);

    const byTab: Record<string, string[][]> = {};
    (batch.valueRanges || []).forEach((vr, idx) => {
      const tabName = availableTabs[idx];
      if (tabName) {
        byTab[tabName] = vr.values || [];
      }
    });

    // Parse Settings first so lastSyncedAt is available as batch timestamp fallback
    let challengeStartDate: string | undefined;
    let lastSyncedAt: string | null = null;
    (byTab[TAB_SETTINGS] || []).slice(1).forEach((r) => {
      const key = (r[0] || '').trim();
      const val = (r[1] || '').trim();
      if (key === 'challengeStartDate' && val) {
        challengeStartDate = val;
      } else if (key === 'lastSyncedAt' && val) {
        lastSyncedAt = val;
      }
    });

    const batchTs = parseTimestampMs(lastSyncedAt);

    // Parse Leaders & Team Members (supports both clean 3-col per-person rows & legacy JSON array format)
    const leaderRows = byTab[TAB_LEADERS] || [];
    const leaderHeaders = buildHeaderIndexMap(leaderRows[0]);
    const isNewLeaderFormat = leaderHeaders['team member name'] !== undefined;
    const parsedLeadersSet = new Set<string>();
    const parsedLeaderMembers: Record<string, string[]> = {};

    leaderRows.slice(1).forEach((r) => {
      if (isNewLeaderFormat) {
        const leaderName = getCol(r, leaderHeaders, ['leader name'], 1);
        const memberName = getCol(r, leaderHeaders, ['team member name'], 2);
        if (!leaderName) return;
        parsedLeadersSet.add(leaderName);
        if (!parsedLeaderMembers[leaderName]) {
          parsedLeaderMembers[leaderName] = [];
        }
        const m = memberName || leaderName;
        if (!parsedLeaderMembers[leaderName].includes(m)) {
          parsedLeaderMembers[leaderName].push(m);
        }
        return;
      }

      const name = (r[0] || '').trim();
      if (!name) return;
      parsedLeadersSet.add(name);
      const membersRaw = (r[1] || '').trim();
      if (membersRaw) {
        try {
          const arr = JSON.parse(membersRaw);
          if (Array.isArray(arr) && arr.length > 0) {
            parsedLeaderMembers[name] = arr
              .map((x) => String(x).trim())
              .filter(Boolean);
          }
        } catch {
          const parts = membersRaw
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          if (parts.length > 0) parsedLeaderMembers[name] = parts;
        }
      }
    });
    const parsedLeaders = Array.from(parsedLeadersSet);

    // Parse Prospects (header-aware so both legacy & clean columns work seamlessly)
    const prospectRows = byTab[TAB_PROSPECTS] || [];
    const pHeaders = buildHeaderIndexMap(prospectRows[0]);
    const isLegacyProspectFormat = pHeaders['id'] === 0;

    const parsedProspects: Prospect[] = prospectRows
      .slice(1)
      .map((r, idx) => {
        const name = isLegacyProspectFormat
          ? (r[2] || '').trim()
          : getCol(r, pHeaders, ['partner name', 'name'], 3);
        if (!name) return null;

        const leaderName = isLegacyProspectFormat
          ? (r[1] || parsedLeaders[0] || 'Leader').trim()
          : getCol(r, pHeaders, ['leader'], 1) || parsedLeaders[0] || 'Leader';

        const memberName = isLegacyProspectFormat
          ? (r[9] || leaderName).trim() || leaderName
          : getCol(r, pHeaders, ['team member'], 2) || leaderName;

        const phone = isLegacyProspectFormat
          ? (r[3] || '—').trim()
          : getCol(r, pHeaders, ['mobile number', 'phone'], 4) || '—';

        const stageRaw = (
          isLegacyProspectFormat
            ? (r[5] || 'Name List').trim()
            : getCol(r, pHeaders, ['funnel stage', 'stage'], 5) || 'Name List'
        ) as FunnelStage;

        const zoneRaw = (
          isLegacyProspectFormat
            ? (r[4] || 'Pending').trim()
            : getCol(r, pHeaders, ['connectup status', 'zone'], 6) || 'Pending'
        ) as Zone;

        const connectupAtRaw = isLegacyProspectFormat
          ? (r[8] || r[7] || '').trim()
          : getCol(r, pHeaders, ['connectup date & time'], 7);

        const note = isLegacyProspectFormat
          ? (r[6] || '').trim()
          : getCol(r, pHeaders, ['follow-up note', 'note'], 8);

        const updatedAt =
          (isLegacyProspectFormat
            ? (r[7] || '').trim()
            : getCol(r, pHeaders, ['updated date', 'updated at'], 9)) ||
          getLocalDateKey();

        const id =
          (isLegacyProspectFormat
            ? (r[0] || '').trim()
            : getCol(r, pHeaders, ['record id', 'id'], 10)) ||
          `sheet_p_${idx}_${Date.now()}`;

        const connectupAt = connectupAtRaw || updatedAt || undefined;
        const rowTs = Math.max(
          parseTimestampMs(connectupAt),
          parseTimestampMs(updatedAt),
          batchTs
        );

        return {
          id,
          leader: leaderName,
          member: memberName,
          name,
          phone,
          zone: ZONES.includes(zoneRaw) ? zoneRaw : 'Pending',
          stage: FUNNEL_STAGES.includes(stageRaw) ? stageRaw : 'Name List',
          note,
          updatedAt,
          connectupAt,
          editedAt: rowTs || undefined,
        } as Prospect;
      })
      .filter((p): p is Prospect => p !== null);

    // Parse Daily Logs
    const dailyRows = byTab[TAB_DAILY_LOGS] || [];
    const dHeaders = buildHeaderIndexMap(dailyRows[0]);
    const parsedDailyLogs: DailyActivityLog[] = dailyRows
      .slice(1)
      .map((r) => {
        const date = getCol(r, dHeaders, ['date'], 1);
        const leader = getCol(r, dHeaders, ['leader'], 2);
        if (!date || !leader) return null;
        const member = getCol(r, dHeaders, ['team member'], 3) || leader;
        const createdAt = getCol(r, dHeaders, ['logged at'], 10) || date;
        const id =
          getCol(r, dHeaders, ['record id', 'id'], 11) ||
          `log_${date}_${leader}_${member}`;
        const rowTs = Math.max(
          parseTimestampMs(createdAt),
          parseTimestampMs(date),
          batchTs
        );
        return {
          id,
          leader,
          member,
          date,
          callsDone: Number(getCol(r, dHeaders, ['calls done'], 4)) || 0,
          infoGiven: Number(getCol(r, dHeaders, ['info given'], 5)) || 0,
          detailGiven: Number(getCol(r, dHeaders, ['detail given'], 6)) || 0,
          plansShown: Number(getCol(r, dHeaders, ['plans shown'], 7)) || 0,
          signups: Number(getCol(r, dHeaders, ['signups'], 8)) || 0,
          note: getCol(r, dHeaders, ['remarks', 'note'], 9),
          createdAt,
          editedAt: rowTs || undefined,
        } as DailyActivityLog;
      })
      .filter((l): l is DailyActivityLog => l !== null);

    // Parse Attendance
    const attRows = byTab[TAB_ATTENDANCE] || [];
    const aHeaders = buildHeaderIndexMap(attRows[0]);
    const parsedAttendance: MemberAttendanceRecord[] = attRows
      .slice(1)
      .map((r) => {
        const date = getCol(r, aHeaders, ['date'], 1);
        const leader = getCol(r, aHeaders, ['leader'], 2);
        const memberName = getCol(r, aHeaders, ['team member'], 3);
        if (!date || !leader || !memberName) return null;
        const statusRaw = getCol(r, aHeaders, ['status'], 4);
        const status: MemberAttendanceStatus =
          statusRaw === 'Present' ? 'Present' : 'Absent';
        const markedAt = getCol(r, aHeaders, ['marked at'], 5) || date;
        const id =
          getCol(r, aHeaders, ['record id', 'id'], 6) ||
          `ma_${date}_${leader}_${memberName}`;
        const rowTs = Math.max(
          parseTimestampMs(markedAt),
          parseTimestampMs(date),
          batchTs
        );
        return {
          id,
          date,
          leader,
          memberName,
          status,
          markedAt,
          editedAt: rowTs || undefined,
        } as MemberAttendanceRecord;
      })
      .filter((a): a is MemberAttendanceRecord => a !== null);

    // Parse Training Records (supports historical format & legacy Module ID format)
    const trainingRecords: Record<string, TraineeRecord> = {};
    const ensureRec = (name: string) => {
      if (!trainingRecords[name]) {
        trainingRecords[name] = createEmptyTraineeRecord(batchTs || undefined);
      }
      return trainingRecords[name];
    };

    const tLogRows = byTab[TAB_TRAINING_LOG] || [];
    const tLogHeaders = buildHeaderIndexMap(tLogRows[0]);
    const hasTrainingSrNo = tLogHeaders['sr no'] === 0;
    const isHistoricalFormat =
      'training name' in tLogHeaders || 'completed at' in tLogHeaders;

    tLogRows.slice(1).forEach((r) => {
      const trainee = hasTrainingSrNo
        ? getCol(r, tLogHeaders, ['trainee name'], 1)
        : (r[0] || '').trim();
      if (!trainee) return;
      const rec = ensureRec(trainee);

      if (isHistoricalFormat) {
        const trainingNameRaw = hasTrainingSrNo
          ? getCol(r, tLogHeaders, ['training name'], 2)
          : (r[1] || '').trim();
        const trainer = hasTrainingSrNo
          ? getCol(r, tLogHeaders, ['trainer name'], 3)
          : (r[2] || '').trim();
        const completedAt = hasTrainingSrNo
          ? getCol(r, tLogHeaders, ['completed at'], 4)
          : (r[3] || '').trim();
        if (!trainingNameRaw) return;
        const matchedMod = findTrainerModule(trainingNameRaw);
        const canonicalName = matchedMod ? matchedMod.titleEn : trainingNameRaw;
        if (trainer && matchedMod) {
          rec.trainerNames = rec.trainerNames || {};
          rec.trainerNames[matchedMod.id] = trainer;
        }
        if (completedAt) {
          rec.trainingHistory.push({
            trainingName: canonicalName,
            completedAt,
            date: completedAt.slice(0, 10),
            ...(trainer ? { trainerName: trainer } : {}),
          });
        }
      } else {
        const modId = hasTrainingSrNo
          ? getCol(r, tLogHeaders, ['module id'], 2)
          : (r[1] || '').trim();
        if (!modId) return;
        const trainer = hasTrainingSrNo
          ? getCol(r, tLogHeaders, ['trainer name'], 3)
          : (r[2] || '').trim();
        const doneRaw = hasTrainingSrNo
          ? getCol(r, tLogHeaders, ['completed'], 4)
          : (r[3] || '').trim();
        if (trainer) {
          rec.trainerNames = rec.trainerNames || {};
          rec.trainerNames[modId] = trainer;
        }
        if (doneRaw.toUpperCase() === 'TRUE') {
          const todayKey = getLocalDateKey();
          rec.trainingHistory.push({
            trainingName: getTrainerModuleTitle(modId),
            completedAt: todayKey,
            date: todayKey,
            ...(trainer ? { trainerName: trainer } : {}),
          });
        }
      }
    });

    const tChkRows = byTab[TAB_TRAINING_CHECKLISTS] || [];
    const tChkHeaders = buildHeaderIndexMap(tChkRows[0]);
    const hasChkSrNo = tChkHeaders['sr no'] === 0;
    tChkRows.slice(1).forEach((r) => {
      const trainee = hasChkSrNo
        ? getCol(r, tChkHeaders, ['trainee name'], 1)
        : (r[0] || '').trim();
      const type = (
        hasChkSrNo
          ? getCol(r, tChkHeaders, ['checklist type'], 2)
          : (r[1] || '').trim()
      ).toUpperCase();
      const keyNum = Number(
        hasChkSrNo
          ? getCol(r, tChkHeaders, ['item no'], 3)
          : (r[2] || '').trim()
      );
      const dateStr = hasChkSrNo
        ? getCol(r, tChkHeaders, ['completed date'], 4)
        : (r[3] || '').trim();
      if (!trainee || Number.isNaN(keyNum) || !dateStr) return;
      const rec = ensureRec(trainee);
      if (type === 'C1') {
        rec.c1[keyNum] = dateStr;
      } else if (type === 'C2') {
        rec.c2[keyNum] = dateStr;
      }
    });

    return {
      title: meta.title,
      sheets: meta.sheets,
      hasPukhraTabs: true,
      leaders: parsedLeaders.length > 0 ? parsedLeaders : undefined,
      leaderMembers:
        Object.keys(parsedLeaderMembers).length > 0
          ? parsedLeaderMembers
          : undefined,
      prospects: prospectRows.length > 1 ? parsedProspects : undefined,
      dailyLogs: dailyRows.length > 1 ? parsedDailyLogs : undefined,
      memberAttendance: attRows.length > 1 ? parsedAttendance : undefined,
      trainingRecords:
        Object.keys(trainingRecords).length > 0 ? trainingRecords : undefined,
      challengeStartDate,
      lastSyncedAt,
    };
  });
}
