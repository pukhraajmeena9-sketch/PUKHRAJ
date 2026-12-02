import { FunnelStage, Prospect, TraineeRecord, Zone } from '../types/app';

export const STORAGE_KEY = 'PUKHRA_TEAM_PWA_STATE_V4';
export const MASTER_PIN = '237420';
export const DEFAULT_LEADER_PIN = '1234';

export const DEFAULT_LEADERS: string[] = [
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
];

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
    titleHi: '100 Financial',
    titleEn: '100 Financial',
    subHi: 'किसने कराया — ट्रेनर का नाम दर्ज करें',
    subEn: 'Conducted by — Enter Trainer Name',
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

export function createSeedProspects(): Prospect[] {
  return [];
}

export function createSeedTrainingRecords(): Record<string, TraineeRecord> {
  const today = getLocalDateKey();
  return {
    'Neha Gupta': {
      log: {
        esbi: { trainer: 'PUKHRAJ', done: true },
        esbi_fin: { trainer: 'JITENDRA', done: true },
        fin_100: { trainer: 'NARENDRA', done: true },
        chk_1: { trainer: 'VIJETA', done: true },
        chk_2: { trainer: 'SARITA', done: true },
      },
      c1: { 1: today, 2: today, 3: today },
      c2: { 1: today, 2: today },
    },
  };
}
