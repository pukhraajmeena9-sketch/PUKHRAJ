import { AppState, FunnelStage, Prospect, TraineeRecord, Zone } from '../types/app';
import { FUNNEL_STAGES, ZONES, getLocalDateKey } from '../data/constants';

const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';

export const TAB_LEADERS = 'Leaders';
export const TAB_PARTNER_NAME_LIST = 'Partner_Name_List';
export const TAB_PROSPECTS = 'Prospects';
export const TAB_TRAINING_LOG = 'Training_Log';
export const TAB_TRAINING_CHECKLISTS = 'Training_Checklists';
export const TAB_SETTINGS = 'Settings';

export const REQUIRED_TABS = [
  TAB_LEADERS,
  TAB_PARTNER_NAME_LIST,
  TAB_PROSPECTS,
  TAB_TRAINING_LOG,
  TAB_TRAINING_CHECKLISTS,
  TAB_SETTINGS,
];

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  sheets: string[];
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
  const res = await fetch(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const data = await handleSheetsResponse<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(res);

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'PUKHRA Team Sheet',
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheets: (data.sheets || [])
      .map((s) => s.properties?.title)
      .filter((t): t is string => Boolean(t)),
  };
}

export async function createPukhraSpreadsheet(
  accessToken: string,
  state: AppState
): Promise<SpreadsheetMetadata> {
  const res = await fetch(SHEETS_API, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title: `PUKHRAJ TEAM`,
      },
      sheets: REQUIRED_TABS.map((title) => ({
        properties: { title },
      })),
    }),
  });

  const created = await handleSheetsResponse<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(res);

  const meta: SpreadsheetMetadata = {
    spreadsheetId: created.spreadsheetId,
    title: created.properties?.title || 'PUKHRAJ TEAM',
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    sheets: REQUIRED_TABS,
  };

  await syncToGoogleSheet(meta.spreadsheetId, accessToken, state, meta.sheets);
  return meta;
}

export async function ensurePukhraTabs(
  spreadsheetId: string,
  existingTabs: string[],
  accessToken: string
): Promise<string[]> {
  const missing = REQUIRED_TABS.filter((t) => !existingTabs.includes(t));
  if (missing.length === 0) return existingTabs;

  const res = await fetch(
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
  await handleSheetsResponse(res);
  return [...existingTabs, ...missing];
}

function buildValuesPayload(state: AppState) {
  const leadersRows: string[][] = [
    ['Leader Name', 'Team Members'],
    ...state.leaders.map((name) => [
      name,
      JSON.stringify(state.leaderMembers?.[name] || [name]),
    ]),
  ];

  const prospectsRows: string[][] = [
    ['ID', 'Leader', 'Name', 'Phone', 'Zone', 'Stage', 'Note', 'Updated At', 'Connectup Date & Time', 'Team Member'],
    ...state.prospects.map((p) => [
      p.id,
      p.leader,
      p.name,
      p.phone,
      p.zone,
      p.stage,
      p.note,
      p.updatedAt,
      p.connectupAt || p.updatedAt,
      p.member || p.leader,
    ]),
  ];

  const trainingLogRows: string[][] = [
    ['Trainee', 'Module ID', 'Trainer', 'Done'],
  ];
  const trainingChecklistsRows: string[][] = [
    ['Trainee', 'Type', 'Item Key', 'Completed Date'],
  ];

  Object.entries(state.trainingRecords).forEach(([trainee, rec]) => {
    Object.entries(rec.log || {}).forEach(([modId, entry]) => {
      if (entry.trainer || entry.done) {
        trainingLogRows.push([
          trainee,
          modId,
          entry.trainer || '',
          entry.done ? 'TRUE' : 'FALSE',
        ]);
      }
    });
    Object.entries(rec.c1 || {}).forEach(([idx, date]) => {
      if (date) {
        trainingChecklistsRows.push([trainee, 'C1', String(idx), date]);
      }
    });
    Object.entries(rec.c2 || {}).forEach(([sl, date]) => {
      if (date) {
        trainingChecklistsRows.push([trainee, 'C2', String(sl), date]);
      }
    });
  });

  const partnerNameListRows: string[][] = [
    ['SL No', 'Partner Name', 'Mobile', 'Leader', 'Team Member', 'Connectup', 'Connectup Date & Time', 'Stage', 'Info / Note', 'Updated At'],
    ...state.prospects.map((p, idx) => [
      String(idx + 1),
      p.name,
      p.phone,
      p.leader,
      p.member || p.leader,
      p.zone,
      p.connectupAt || p.updatedAt,
      p.stage,
      p.note,
      p.updatedAt,
    ]),
  ];

  const settingsRows: string[][] = [
    ['Key', 'Value'],
    ['challengeStartDate', state.challengeStartDate],
    ['lastSyncedAt', new Date().toISOString()],
  ];

  return [
    { range: `${TAB_LEADERS}!A1`, values: leadersRows },
    { range: `${TAB_PARTNER_NAME_LIST}!A1`, values: partnerNameListRows },
    { range: `${TAB_PROSPECTS}!A1`, values: prospectsRows },
    { range: `${TAB_TRAINING_LOG}!A1`, values: trainingLogRows },
    { range: `${TAB_TRAINING_CHECKLISTS}!A1`, values: trainingChecklistsRows },
    { range: `${TAB_SETTINGS}!A1`, values: settingsRows },
  ];
}

export async function readSheetTabRows(
  spreadsheetId: string,
  tabName: string,
  accessToken: string
): Promise<string[][]> {
  const safeTab = `'${tabName.replace(/'/g, "''")}'!A:Z`;
  const res = await fetch(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(safeTab)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const data = await handleSheetsResponse<{ values?: string[][] }>(res);
  return data.values || [];
}

export async function syncToGoogleSheet(
  spreadsheetId: string,
  accessToken: string,
  state: AppState,
  knownTabs?: string[]
): Promise<{ title: string; syncedAt: string }> {
  const meta = knownTabs
    ? { title: state.spreadsheetTitle || 'PUKHRAJ TEAM', sheets: knownTabs }
    : await getSpreadsheetMetadata(spreadsheetId, accessToken);

  await ensurePukhraTabs(spreadsheetId, meta.sheets, accessToken);

  // Clear existing ranges first so deleted prospects don't leave stale rows behind
  const clearRes = await fetch(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ranges: REQUIRED_TABS.map((t) => `${t}!A:Z`),
      }),
    }
  );
  await handleSheetsResponse(clearRes);

  const data = buildValuesPayload(state);
  const updateRes = await fetch(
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

  return {
    title: meta.title,
    syncedAt: new Date().toISOString(),
  };
}

export interface PulledSheetData {
  title: string;
  sheets: string[];
  hasPukhraTabs: boolean;
  leaders?: string[];
  leaderMembers?: Record<string, string[]>;
  prospects?: Prospect[];
  trainingRecords?: Record<string, TraineeRecord>;
  challengeStartDate?: string;
}

export async function pullFromGoogleSheet(
  spreadsheetId: string,
  accessToken: string
): Promise<PulledSheetData> {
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
    .map((t) => `ranges=${encodeURIComponent(`${t}!A:Z`)}`)
    .join('&');

  const res = await fetch(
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

  // Parse Leaders & Team Members
  const leaderRows = byTab[TAB_LEADERS] || [];
  const parsedLeaders: string[] = [];
  const parsedLeaderMembers: Record<string, string[]> = {};
  leaderRows.slice(1).forEach((r) => {
    const name = (r[0] || '').trim();
    if (!name) return;
    parsedLeaders.push(name);
    const membersRaw = (r[1] || '').trim();
    if (membersRaw) {
      try {
        const arr = JSON.parse(membersRaw);
        if (Array.isArray(arr) && arr.length > 0) {
          parsedLeaderMembers[name] = arr.map((x) => String(x).trim()).filter(Boolean);
        }
      } catch {
        const parts = membersRaw.split(',').map((s) => s.trim()).filter(Boolean);
        if (parts.length > 0) parsedLeaderMembers[name] = parts;
      }
    }
  });

  // Parse Prospects
  const prospectRows = byTab[TAB_PROSPECTS] || [];
  const parsedProspects: Prospect[] = prospectRows
    .slice(1)
    .filter((r) => (r[2] || '').trim())
    .map((r, idx) => {
      const zoneRaw = (r[4] || 'Pending').trim() as Zone;
      const stageRaw = (r[5] || 'Name List').trim() as FunnelStage;
      const leaderName = (r[1] || parsedLeaders[0] || 'Atar Singh').trim();
      const memberName = (r[9] || leaderName).trim() || leaderName;
      return {
        id: (r[0] || `sheet_p_${idx}_${Date.now()}`).trim(),
        leader: leaderName,
        member: memberName,
        name: (r[2] || '').trim(),
        phone: (r[3] || '—').trim(),
        zone: ZONES.includes(zoneRaw) ? zoneRaw : 'Pending',
        stage: FUNNEL_STAGES.includes(stageRaw) ? stageRaw : 'Name List',
        note: (r[6] || '').trim(),
        updatedAt: (r[7] || getLocalDateKey()).trim(),
        connectupAt: (r[8] || r[7] || '').trim() || undefined,
      };
    });

  // Parse Training Records
  const trainingRecords: Record<string, TraineeRecord> = {};
  const ensureRec = (name: string) => {
    if (!trainingRecords[name]) {
      trainingRecords[name] = { log: {}, c1: {}, c2: {} };
    }
    return trainingRecords[name];
  };

  (byTab[TAB_TRAINING_LOG] || []).slice(1).forEach((r) => {
    const trainee = (r[0] || '').trim();
    const modId = (r[1] || '').trim();
    if (!trainee || !modId) return;
    const rec = ensureRec(trainee);
    rec.log[modId] = {
      trainer: (r[2] || '').trim(),
      done: (r[3] || '').trim().toUpperCase() === 'TRUE',
    };
  });

  (byTab[TAB_TRAINING_CHECKLISTS] || []).slice(1).forEach((r) => {
    const trainee = (r[0] || '').trim();
    const type = (r[1] || '').trim().toUpperCase();
    const keyNum = Number((r[2] || '').trim());
    const dateStr = (r[3] || '').trim();
    if (!trainee || Number.isNaN(keyNum) || !dateStr) return;
    const rec = ensureRec(trainee);
    if (type === 'C1') {
      rec.c1[keyNum] = dateStr;
    } else if (type === 'C2') {
      rec.c2[keyNum] = dateStr;
    }
  });

  // Parse Settings
  let challengeStartDate: string | undefined;
  (byTab[TAB_SETTINGS] || []).slice(1).forEach((r) => {
    if ((r[0] || '').trim() === 'challengeStartDate' && (r[1] || '').trim()) {
      challengeStartDate = r[1].trim();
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
    prospects: prospectRows.length > 0 ? parsedProspects : undefined,
    trainingRecords:
      Object.keys(trainingRecords).length > 0 ? trainingRecords : undefined,
    challengeStartDate,
  };
}
