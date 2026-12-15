import React from 'react';
import { UserPlus, X } from 'lucide-react';
import { FunnelStage, Lang, Prospect } from '../../types/app';
import { FUNNEL_STAGES } from '../../data/constants';

const formatStageDisplay = (stage: FunnelStage): string => {
  if (stage === 'Plan Line') return 'Plan Lineup';
  if (stage === 'Signup') return 'Signup / Followup';
  return stage;
};

interface FollowUpNoteModalProps {
  lang: Lang;
  prospect: Prospect | null;
  noteDraft: string;
  onChangeNote: (val: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export const FollowUpNoteModal: React.FC<FollowUpNoteModalProps> = ({
  lang,
  prospect,
  noteDraft,
  onChangeNote,
  onSubmit,
  onClose,
}) => {
  if (!prospect) return null;
  const isHi = lang === 'hi';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md rounded-xl border border-amber-300 bg-[#fffdf2] p-6 text-stone-900 shadow-2xl"
      >
        <h3 className="text-lg font-bold text-stone-950">
          [N] Normal Info — {prospect.name} ({prospect.stage})
        </h3>
        <input
          type="text"
          autoFocus
          value={noteDraft}
          onChange={(e) => onChangeNote(e.target.value)}
          placeholder={
            isHi
              ? 'फॉलो-अप नोट लिखें (उदा. कल शाम कॉल करना है)...'
              : 'Enter follow-up note...'
          }
          className="mt-4 min-h-[44px] w-full rounded-lg border border-amber-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-600 focus:outline-none"
        />
        <div className="mt-5 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg border border-amber-300 bg-yellow-100 px-4 py-2 text-sm font-semibold text-stone-800 hover:bg-amber-200"
          >
            {isHi ? 'रद्द करें' : 'Cancel'}
          </button>
          <button
            type="submit"
            className="min-h-[40px] rounded-lg bg-amber-400 px-4 py-2 text-sm font-bold text-stone-950 hover:bg-amber-300"
          >
            {isHi ? 'नोट सेव करें' : 'Save Note'}
          </button>
        </div>
      </form>
    </div>
  );
};

interface AddTeamMemberModalProps {
  lang: Lang;
  isOpen: boolean;
  activeLeader: string;
  draft: string;
  onChangeDraft: (val: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export const AddTeamMemberModal: React.FC<AddTeamMemberModalProps> = ({
  lang,
  isOpen,
  activeLeader,
  draft,
  onChangeDraft,
  onSubmit,
  onClose,
}) => {
  if (!isOpen) return null;
  const isHi = lang === 'hi';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-team-member-modal-title"
    >
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md rounded-xl border border-emerald-300 bg-[#fffdf2] p-6 text-stone-900 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Leader: {activeLeader}
            </p>
            <h3
              id="add-team-member-modal-title"
              className="mt-1 text-lg font-bold text-stone-950"
            >
              {isHi ? 'नया टीम सदस्य जोड़ें' : 'Add Team Member'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-stone-500 hover:bg-yellow-100 hover:text-stone-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4">
          <label
            htmlFor="team-member-name"
            className="block text-xs font-semibold text-stone-700"
          >
            {isHi ? 'टीम सदस्य का नाम (Member Name) *' : 'Team Member Name *'}
          </label>
          <input
            id="team-member-name"
            type="text"
            required
            autoFocus
            value={draft}
            onChange={(e) => onChangeDraft(e.target.value)}
            placeholder={isHi ? 'उदा. अमित शर्मा' : 'Enter member name...'}
            className="mt-1.5 min-h-[42px] w-full rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg border border-amber-300 bg-yellow-100 px-4 py-2 text-sm font-semibold text-stone-800 hover:bg-amber-200"
          >
            {isHi ? 'रद्द करें' : 'Cancel'}
          </button>
          <button
            type="submit"
            disabled={!draft.trim()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
          >
            <UserPlus className="h-4 w-4" />
            <span>{isHi ? 'टीम में जोड़ें' : 'Add Team Member'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

interface AddPartnerModalProps {
  lang: Lang;
  isOpen: boolean;
  selectedMember: string;
  name: string;
  phone: string;
  stage: FunnelStage;
  onChangeName: (val: string) => void;
  onChangePhone: (val: string) => void;
  onChangeStage: (val: FunnelStage) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export const AddPartnerModal: React.FC<AddPartnerModalProps> = ({
  lang,
  isOpen,
  selectedMember,
  name,
  phone,
  stage,
  onChangeName,
  onChangePhone,
  onChangeStage,
  onSubmit,
  onClose,
}) => {
  if (!isOpen) return null;
  const isHi = lang === 'hi';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-partner-modal-title"
    >
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md rounded-xl border border-emerald-300 bg-[#fffdf2] p-6 text-stone-900 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              {selectedMember} · Name List
            </p>
            <h3
              id="add-partner-modal-title"
              className="mt-1 text-lg font-bold text-stone-950"
            >
              {isHi ? 'नया पार्टनर जोड़ें' : 'Add Partner to Name List'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-stone-500 hover:bg-yellow-100 hover:text-stone-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="new-partner-name"
              className="block text-xs font-semibold text-stone-700"
            >
              {isHi ? 'पार्टनर का नाम (Name) *' : 'Partner Name *'}
            </label>
            <input
              id="new-partner-name"
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => onChangeName(e.target.value)}
              placeholder={isHi ? 'उदा. रमेश कुमार' : 'Enter full name...'}
              className="mt-1.5 min-h-[42px] w-full rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="new-partner-phone"
              className="block text-xs font-semibold text-stone-700"
            >
              {isHi ? 'फ़ोन नंबर (वैकल्पिक)' : 'Phone Number (Optional)'}
            </label>
            <input
              id="new-partner-phone"
              type="tel"
              value={phone}
              onChange={(e) => onChangePhone(e.target.value)}
              placeholder={isHi ? 'उदा. 9876543210' : 'e.g. 9876543210'}
              className="mt-1.5 min-h-[42px] w-full rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="new-partner-stage"
              className="block text-xs font-semibold text-stone-700"
            >
              {isHi ? 'प्रारंभिक चरण (Initial Stage)' : 'Initial Stage'}
            </label>
            <select
              id="new-partner-stage"
              value={stage}
              onChange={(e) => onChangeStage(e.target.value as FunnelStage)}
              className="mt-1.5 min-h-[42px] w-full rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-sm text-stone-900 focus:border-emerald-600 focus:outline-none"
            >
              {FUNNEL_STAGES.map((st) => (
                <option key={st} value={st}>
                  {formatStageDisplay(st)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg border border-amber-300 bg-yellow-100 px-4 py-2 text-sm font-semibold text-stone-800 hover:bg-amber-200"
          >
            {isHi ? 'रद्द करें' : 'Cancel'}
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
          >
            <UserPlus className="h-4 w-4" />
            <span>{isHi ? 'जोड़ें' : 'Add Partner'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
