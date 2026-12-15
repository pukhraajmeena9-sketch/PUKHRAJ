export type Lang = 'hi' | 'en';

export type PageKey = 'home' | 'leader' | 'master' | 'training';

export type TrainingSubtab = 'log' | 'c1' | 'c2';

export type Zone = 'Done' | 'Pending';

export type FunnelStage =
  | 'Name List'
  | 'Info'
  | 'Detail'
  | 'Plan Line'
  | 'Complete Plan'
  | 'Follow Up'
  | 'Signup'
  | 'Training';

export type SyncStatus =
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'error'
  | 'auth_required';

export interface Prospect {
  id: string;
  leader: string;
  member?: string;
  name: string;
  phone: string;
  zone: Zone;
  stage: FunnelStage;
  note: string;
  updatedAt: string;
  connectupAt?: string;
  slotNumber?: number;
  editedAt?: number;
}

export interface TeamMember {
  id: string;
  leaderId: string;
  leaderName: string;
  name: string;
  phone?: string;
  addedDate: string;
}

export interface TrainerLogEntry {
  trainer: string;
  done: boolean;
}

export interface TraineeRecord {
  log: Record<string, TrainerLogEntry>;
  c1: Record<number, string>;
  c2: Record<number, string>;
  editedAt?: number;
}

export interface DailyActivityLog {
  id: string;
  leader: string;
  member?: string;
  date: string;
  callsDone: number;
  infoGiven: number;
  detailGiven?: number;
  plansShown: number;
  signups: number;
  note: string;
  createdAt: string;
  editedAt?: number;
}

export type MemberAttendanceStatus = 'Absent' | 'Present';

export interface MemberAttendanceRecord {
  id: string;
  date: string;
  leader: string;
  memberName: string;
  status: MemberAttendanceStatus;
  note?: string;
  markedAt: string;
  editedAt?: number;
}

export interface AttendanceBatchItem {
  memberName: string;
  status: MemberAttendanceStatus | null;
}

export interface AuthorizedMemberEntry {
  key: string;
  email: string;
  label: string;
}

export interface AppState {
  lang: Lang;
  isMasterAuthenticated: boolean;
  isLeaderAuthenticated: boolean;
  leaderPins: Record<string, string>;
  activeLeader: string;
  activeMember?: string;
  leaderMembers?: Record<string, string[]>;
  activeTrainee: string;
  trainingSubtab: TrainingSubtab;
  stageFilter: FunnelStage | 'ALL';
  challengeStartDate: string;
  leaders: string[];
  prospects: Prospect[];
  dailyLogs: DailyActivityLog[];
  memberAttendance?: MemberAttendanceRecord[];
  trainingRecords: Record<string, TraineeRecord>;
  spreadsheetId: string;
  spreadsheetTitle: string;
  lastSyncedAt: string | null;
  completedTrainees?: string[];
  teamEmails?: string[];
}

export interface ConfirmDialogState {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  variant?: 'primary' | 'danger';
  onConfirm: () => void;
}
