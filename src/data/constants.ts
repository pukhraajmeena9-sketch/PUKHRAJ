import {
  AppState,
  FunnelStage,
  Prospect,
  SubMasterAccount,
  TraineeRecord,
  TrainingHistoryEntry,
  Zone,
} from '../types/app';

export const STORAGE_KEY = 'PUKHRA_TEAM_PWA_STATE_V4';
export const SUBMASTER_REGISTRY_KEY = 'PUKHRA_SUBMASTER_REGISTRY_V1';
export const getScopedStorageKey = (workspaceId?: string | null): string =>
  workspaceId ? `${STORAGE_KEY}_${workspaceId}` : `${STORAGE_KEY}_guest`;
export const getSubMasterRegistryStorageKey = (
  parentScopeId?: string | null
): string =>
  parentScopeId
    ? `${SUBMASTER_REGISTRY_KEY}_${parentScopeId}`
    : `${SUBMASTER_REGISTRY_KEY}_guest`;

export function loadLocalSubMasterRegistry(
  parentScopeId?: string | null
): SubMasterAccount[] {
  try {
    const raw = localStorage.getItem(
      getSubMasterRegistryStorageKey(parentScopeId)
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SubMasterAccount =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.childPin === 'string'
    );
  } catch {
    return [];
  }
}

export function saveLocalSubMasterRegistry(
  parentScopeId: string | null | undefined,
  items: SubMasterAccount[]
): void {
  try {
    localStorage.setItem(
      getSubMasterRegistryStorageKey(parentScopeId),
      JSON.stringify(items)
    );
  } catch {
    // Ignore storage quota issues
  }
}

export const MASTER_PIN = '237420';
export const DEFAULT_LEADER_PIN = '1234';
export const MASTER_ADMIN_EMAIL = 'mosampukhraj@gmail.com';

export function isMasterAdminEmail(email?: string | null): boolean {
  return Boolean(
    email && email.trim().toLowerCase() === MASTER_ADMIN_EMAIL
  );
}

export const DEFAULT_LEADERS: string[] = [];

export const LEGACY_SEED_LEADERS = new Set<string>([
  'PUKHRAJ',
  'NARENDRA',
  'VISHAMBHAR',
  'BALRAM',
  'VIRENDRA',
  'SURESH',
  'VINEET',
  'JITENDRA',
  'SARITA',
  'CHHAYA',
  'SUNITA',
  'VIJETA',
  'PRASANT',
  'JALDARI',
  'LAXMI',
  'PAPPU',
  'JATAN',
  'SUKHDEV',
  'CHETAN',
  'MANOJ',
]);

export const ZONES: Zone[] = ['Done', 'Pending'];

export const FUNNEL_STAGES: FunnelStage[] = [
  'Name List',
  'Info',
  'Detail',
  'Plan Line',
  'Complete Plan',
  'Follow Up',
  'Signup',
  'Training',
];

export interface TrainerModule {
  id: string;
  titleHi: string;
  titleEn: string;
  subHi: string;
  subEn: string;
  aliases?: string[];
}

export const TRAINER_MODULES: TrainerModule[] = [
  {
    id: 'esbi',
    titleHi: 'ESBI Training',
    titleEn: 'ESBI Training',
    subHi: 'किसने कराई — ट्रेनर का नाम दर्ज करें',
    subEn: 'Conducted by — Enter Trainer Name',
  },
  {
    id: 'esbi_fin',
    titleHi: 'ESBI + Financial',
    titleEn: 'ESBI + Financial',
    subHi: 'किसने कराई — ट्रेनर का नाम दर्ज करें',
    subEn: 'Conducted by — Enter Trainer Name',
  },
  {
    id: 'uv_financial',
    titleHi: '1UV Financial Training',
    titleEn: '1UV Financial Training',
    subHi: 'किसने कराई — ट्रेनर का नाम दर्ज करें',
    subEn: 'Conducted by — Enter Trainer Name',
  },
  {
    id: 'fin_100',
    titleHi: '7UV Financial',
    titleEn: '7UV Financial',
    subHi: 'किसने कराया — ट्रेनर का नाम दर्ज करें',
    subEn: 'Conducted by — Enter Trainer Name',
    aliases: ['100 Financial'],
  },
  {
    id: 'chk_1',
    titleHi: 'Checklist - 1 (20 Days Books & Videos)',
    titleEn: 'Checklist - 1 (20 Days Books & Videos)',
    subHi: 'ट्रेनिंग किसने कराई — नाम लिखें',
    subEn: 'Conducted by — Enter Trainer Name',
  },
  {
    id: 'chk_2',
    titleHi: 'Checklist - 2 (Right Way To Start SOP)',
    titleEn: 'Checklist - 2 (Right Way To Start SOP)',
    subHi: 'किसने कराई — ट्रेनर का नाम दर्ज करें',
    subEn: 'Conducted by — Enter Trainer Name',
  },
];

export const HISTORICAL_TRAINING_MODULE_IDS = new Set<string>([
  'esbi',
  'esbi_fin',
  'uv_financial',
  'fin_100',
]);

export function isHistoricalTrainingModule(modId: string): boolean {
  return HISTORICAL_TRAINING_MODULE_IDS.has(modId);
}

export function findTrainerModule(nameOrId: string): TrainerModule | undefined {
  const needle = nameOrId.trim().toLowerCase();
  if (!needle) return undefined;
  return TRAINER_MODULES.find(
    (m) =>
      m.id.toLowerCase() === needle ||
      m.titleEn.toLowerCase() === needle ||
      (m.aliases || []).some((a) => a.toLowerCase() === needle)
  );
}

export function getTrainerModuleTitle(modId: string): string {
  return findTrainerModule(modId)?.titleEn || modId;
}

export const CHECKLIST_20_DAYS = [
  { day: 'DAY 1', book: 'PARABLE OF PIPELINE (20 Pages)', video: 'THE SECRET' },
  { day: 'DAY 2', book: 'PARABLE OF PIPELINE (20 to 60 Pages)', video: 'EMPTY YOUR CUP' },
  { day: 'DAY 3', book: 'PARABLE OF PIPELINE (COMPLETE)', video: 'WELCOME' },
  { day: 'DAY 4', book: 'BUSINESS SCHOOL (20 Pages)', video: '8 BBB (4 BBB)' },
  { day: 'DAY 5', book: 'BUSINESS SCHOOL (20 to 40 Pages)', video: '8 BBB (COMPLETE)' },
  { day: 'DAY 6', book: 'BUSINESS SCHOOL (40 to 70 Pages)', video: 'INFINITI FORTNIGHT MSG 1' },
  { day: 'DAY 7', book: 'BUSINESS SCHOOL (COMPLETE)', video: 'BASIC TRAINING COURSE 1' },
  { day: 'DAY 8', book: 'COPYCAT MARKETING (20 Pages)', video: 'BASIC TRAINING COURSE 2' },
  { day: 'DAY 9', book: 'COPYCAT MARKETING (20 to 40 Pages)', video: 'BASIC TRAINING COURSE 3 & 4' },
  { day: 'DAY 10', book: 'COPYCAT MARKETING (COMPLETE)', video: 'ACT 48' },
  { day: 'DAY 11', book: 'WHO STOLE AMERICAN DREAMS (20 Pages)', video: 'LEGALITY & ETHICS' },
  { day: 'DAY 12', book: 'WHO STOLE AMERICAN DREAMS (20 to 40 Pages)', video: 'TIME & MONEY 1' },
  { day: 'DAY 13', book: 'WHO STOLE AMERICAN DREAMS (40 to 70 Pages)', video: 'TIME & MONEY 2 & 3' },
  { day: 'DAY 14', book: 'WHO STOLE AMERICAN DREAMS (COMPLETE)', video: 'EDIFICATION' },
  { day: 'DAY 15', book: 'QUESTIONS ARE THE ANSWERS (30 Pages)', video: 'PROSPECTING' },
  { day: 'DAY 16', book: 'QUESTIONS ARE THE ANSWERS (30 to 80 Pages)', video: '5+3 BY SACHIN GUPTA' },
  { day: 'DAY 17', book: 'QUESTIONS ARE THE ANSWERS (COMPLETE)', video: 'CLOSING AUDIO BY SACHIN GUPTA' },
  { day: 'DAY 18', book: 'TALK THE TALK (30 Pages)', video: 'RULE 3 & F2' },
  { day: 'DAY 19', book: 'TALK THE TALK (30 to 80 Pages)', video: 'SHUT UP, LISTEN & DO' },
  { day: 'DAY 20', book: 'TALK THE TALK (COMPLETE)', video: '8 BBB (EVERY 15th DAY)' },
];

export const SOP_18_ITEMS = [
  { sl: 1, text: 'WELCOME MODULE - ONE ON ONE WELCOME - IMMEDIATE', timeline: 'WITHIN 48 HRS OF SIGNUP' },
  { sl: 2, text: 'WELCOME MODULE - GROUP WELCOME', timeline: '1ST WEEK OF SIGNUP' },
  { sl: 3, text: 'BOOKS & VIDEOS - TO BE HANDED OVER WITH SEQUENCE', timeline: 'AT THE TIME OF 1ST WELCOME' },
  { sl: 4, text: 'SYSTEM - PLUGGED INTO WEEKLY SYSTEM', timeline: 'FIRST 4 SYSTEMS' },
  { sl: 5, text: 'VCELL - PLUGGED INTO WEEKDAY VCELL', timeline: 'FIRST 4 VCELL' },
  { sl: 6, text: 'DREAM LIST - SMART DREAMS (SHORT/MID/LONG TERM - MIN 20)', timeline: 'WITHIN 24 HRS OF WELCOME' },
  { sl: 7, text: 'NAME LIST - HOT-OB-WARM-COLD ZONES (MIN 500 NAMES)', timeline: 'WITHIN 48 HRS OF WELCOME' },
  { sl: 8, text: 'ACT 48 - HOT POSITIONS (MIN 1 LEFT & 1 RIGHT)', timeline: 'WITHIN 48 HRS OF WELCOME' },
  { sl: 9, text: 'INDUCTION TRAININGS (INDUSTRY, ESBI, FINANCIALS, CREDENTIALS)', timeline: '1ST WEEK OF SIGNUP' },
  { sl: 10, text: 'MOST IMP - MEET CTC/ISB UPLINES FOR MINDSET & BIG PICTURE', timeline: '15 DAYS OF SIGNUP' },
  { sl: 11, text: 'SIT IN 7 PLANS MINIMUM', timeline: '15 DAYS OF SIGNUP' },
  { sl: 12, text: 'PORTAL TRAINING (PORTAL AND PRODUCTS)', timeline: '15 DAYS OF SIGNUP' },
  { sl: 13, text: 'ROADMAP TO SUCCESS (INCOME, CAMP AND RULE 3)', timeline: 'AFTER 1 MONTH' },
  { sl: 14, text: '1ST PLAYER OF THE WEEK MESSAGE', timeline: 'TO BE ACCOMPLISHED ASAP' },
  { sl: 15, text: 'F - 2 MESSAGE', timeline: 'TO BE ACCOMPLISHED ASAP' },
  { sl: 16, text: '1ST GOLD STAR MESSAGE', timeline: 'TO BE ACCOMPLISHED ASAP' },
  { sl: 17, text: 'L1 MESSAGE - ACHIEVERS CALL QUALIFICATION', timeline: 'TO BE ACCOMPLISHED ASAP' },
  { sl: 18, text: 'WATCH DVDS (8BBB / RULE 3 MUST)', timeline: 'REPEAT EVERY 15TH DAY' },
];

export function getLocalDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatLocalDateTime(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  let hours = date.getHours();
  const mins = String(date.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  const hh = String(hours).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mins} ${ampm}`;
}

export function formatLocalDateTimeWithSeconds(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  let hours = date.getHours();
  const mins = String(date.getMinutes()).padStart(2, '0');
  const secs = String(date.getSeconds()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  const hh = String(hours).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mins}:${secs} ${ampm}`;
}

export function createSeedProspects(): Prospect[] {
  return [];
}

export function createSeedTrainingRecords(): Record<string, TraineeRecord> {
  return {};
}

export function createEmptyTraineeRecord(editedAt?: number): TraineeRecord {
  return {
    trainingHistory: [],
    trainerNames: {},
    c1: {},
    c2: {},
    ...(editedAt ? { editedAt } : {}),
  };
}

function formatRawCompletedAt(val: unknown): string {
  if (typeof val === 'string') return val.trim();
  if (
    val &&
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate?: unknown }).toDate === 'function'
  ) {
    return formatLocalDateTimeWithSeconds(
      (val as { toDate: () => Date }).toDate()
    );
  }
  return '';
}

export function normalizeTraineeRecord(raw: unknown): TraineeRecord {
  if (!raw || typeof raw !== 'object') {
    return createEmptyTraineeRecord();
  }
  const obj = raw as Record<string, unknown>;

  const c1: Record<number, string> = {};
  if (obj.c1 && typeof obj.c1 === 'object') {
    Object.entries(obj.c1 as Record<string, unknown>).forEach(([k, v]) => {
      const idx = Number(k);
      if (!Number.isNaN(idx) && v) c1[idx] = String(v);
    });
  }

  const c2: Record<number, string> = {};
  if (obj.c2 && typeof obj.c2 === 'object') {
    Object.entries(obj.c2 as Record<string, unknown>).forEach(([k, v]) => {
      const idx = Number(k);
      if (!Number.isNaN(idx) && v) c2[idx] = String(v);
    });
  }

  const trainerNames: Record<string, string> = {};
  if (obj.trainerNames && typeof obj.trainerNames === 'object') {
    Object.entries(obj.trainerNames as Record<string, unknown>).forEach(
      ([k, v]) => {
        const cleanVal = String(v ?? '').trim();
        if (k && cleanVal) trainerNames[k] = cleanVal;
      }
    );
  }

  const trainingHistory: TrainingHistoryEntry[] = [];
  if (Array.isArray(obj.trainingHistory)) {
    for (const item of obj.trainingHistory) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Record<string, unknown>;
      const rawName = String(entry.trainingName ?? '').trim();
      const matched = findTrainerModule(rawName);
      const trainingName = matched?.titleEn || rawName;
      const completedAt = formatRawCompletedAt(entry.completedAt);
      const dateRaw = String(entry.date ?? '').trim();
      const date = dateRaw || (completedAt ? completedAt.slice(0, 10) : '');
      const trainerName = String(entry.trainerName ?? '').trim();
      if (trainingName && completedAt) {
        trainingHistory.push({
          trainingName,
          completedAt,
          ...(date ? { date } : {}),
          ...(trainerName ? { trainerName } : {}),
        });
      }
    }
  }

  // Migrate legacy single-entry `log` map if present
  if (obj.log && typeof obj.log === 'object') {
    const fallbackCompletedAt =
      typeof obj.editedAt === 'number' && obj.editedAt > 0
        ? formatLocalDateTimeWithSeconds(new Date(obj.editedAt))
        : getLocalDateKey();
    Object.entries(obj.log as Record<string, unknown>).forEach(
      ([modId, val]) => {
        if (!val || typeof val !== 'object') return;
        const legacy = val as { trainer?: unknown; done?: unknown };
        const trainer = String(legacy.trainer ?? '').trim();
        if (trainer && !trainerNames[modId]) {
          trainerNames[modId] = trainer;
        }
        if (legacy.done === true) {
          const title = getTrainerModuleTitle(modId);
          const alreadyHas = trainingHistory.some(
            (h) => h.trainingName === title || h.trainingName === modId
          );
          if (!alreadyHas) {
            trainingHistory.push({
              trainingName: title,
              completedAt: fallbackCompletedAt,
              date: fallbackCompletedAt.slice(0, 10),
              ...(trainer ? { trainerName: trainer } : {}),
            });
          }
        }
      }
    );
  }

  const editedAt =
    typeof obj.editedAt === 'number' && Number.isFinite(obj.editedAt)
      ? obj.editedAt
      : undefined;

  return {
    trainingHistory,
    trainerNames,
    c1,
    c2,
    ...(editedAt ? { editedAt } : {}),
  };
}

export function isSeededDemoTrainee(
  name: string,
  rec?: TraineeRecord
): boolean {
  if (name !== 'Neha Gupta' || !rec) return false;
  return (
    rec.trainerNames?.esbi === 'PUKHRAJ' &&
    rec.trainerNames?.esbi_fin === 'JITENDRA' &&
    rec.trainerNames?.fin_100 === 'NARENDRA'
  );
}

export function stripUnusedLegacySeedLeaders(state: AppState): {
  cleaned: AppState;
  changed: boolean;
  removedDemoTrainee: boolean;
} {
  const nextLeaders = (state.leaders || []).filter((leader) => {
    if (!LEGACY_SEED_LEADERS.has(leader)) return true;
    const hasProspect = (state.prospects || []).some((p) => p.leader === leader);
    const hasDailyLog = (state.dailyLogs || []).some((d) => d.leader === leader);
    const hasAttendance = (state.memberAttendance || []).some(
      (a) => a.leader === leader
    );
    const hasCustomPin = Boolean(state.leaderPins?.[leader]);
    const hasCustomMembers = Boolean(state.leaderMembers?.[leader]?.length);
    return (
      hasProspect ||
      hasDailyLog ||
      hasAttendance ||
      hasCustomPin ||
      hasCustomMembers
    );
  });

  const leadersChanged = nextLeaders.length !== (state.leaders || []).length;

  let nextTrainingRecords = state.trainingRecords || {};
  let removedDemoTrainee = false;
  if (
    isSeededDemoTrainee('Neha Gupta', nextTrainingRecords['Neha Gupta']) &&
    !(state.prospects || []).some((p) => p.name === 'Neha Gupta')
  ) {
    const copy = { ...nextTrainingRecords };
    delete copy['Neha Gupta'];
    nextTrainingRecords = copy;
    removedDemoTrainee = true;
  }

  const nextActiveLeader = nextLeaders.includes(state.activeLeader)
    ? state.activeLeader
    : nextLeaders[0] || '';
  const nextMembersForActive = nextActiveLeader
    ? state.leaderMembers?.[nextActiveLeader] || [nextActiveLeader]
    : [];
  const nextActiveMember =
    state.activeMember && nextMembersForActive.includes(state.activeMember)
      ? state.activeMember
      : nextMembersForActive[0] || '';
  const nextActiveTrainee =
    removedDemoTrainee && state.activeTrainee === 'Neha Gupta'
      ? ''
      : state.activeTrainee;

  const activeChanged =
    nextActiveLeader !== state.activeLeader ||
    nextActiveMember !== state.activeMember ||
    nextActiveTrainee !== state.activeTrainee;

  const changed = leadersChanged || removedDemoTrainee || activeChanged;
  if (!changed) {
    return { cleaned: state, changed: false, removedDemoTrainee: false };
  }

  return {
    cleaned: {
      ...state,
      leaders: nextLeaders,
      activeLeader: nextActiveLeader,
      activeMember: nextActiveMember,
      activeTrainee: nextActiveTrainee,
      trainingRecords: nextTrainingRecords,
    },
    changed: true,
    removedDemoTrainee,
  };
}
