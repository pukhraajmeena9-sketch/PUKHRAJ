import React, { useState } from 'react';
import { Trash2, UserPlus, X } from 'lucide-react';
import { Lang, TraineeRecord, TrainingSubtab } from '../types/app';
import {
  CHECKLIST_20_DAYS,
  SOP_18_ITEMS,
  TRAINER_MODULES,
} from '../data/constants';

interface TrainingPageProps {
  lang: Lang;
  trainees: string[];
  activeTrainee: string;
  subtab: TrainingSubtab;
  record: TraineeRecord;
  onSwitchTrainee: (name: string) => void;
  onSwitchSubtab: (tab: TrainingSubtab) => void;
  onUpdateTrainerName: (modId: string, trainer: string) => void;
  onToggleTrainerModule: (modId: string, done: boolean) => void;
  onToggleChecklist20: (idx: number, done: boolean) => void;
  onToggleSop18: (sl: number, done: boolean) => void;
  onAddTrainee?: (name: string) => void;
  onDeleteTrainee?: (name: string) => void;
}

export const TrainingPage: React.FC<TrainingPageProps> = ({
  lang,
  trainees,
  activeTrainee,
  subtab,
  record,
  onSwitchTrainee,
  onSwitchSubtab,
  onUpdateTrainerName,
  onToggleTrainerModule,
  onToggleChecklist20,
  onToggleSop18,
  onAddTrainee,
  onDeleteTrainee,
}) => {
  const isHi = lang === 'hi';
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newTraineeName, setNewTraineeName] = useState('');

  const c1DoneCount = Object.keys(record.c1 || {}).length;
  const c2DoneCount = Object.keys(record.c2 || {}).length;

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTraineeName.trim();
    if (!clean || !onAddTrainee) return;
    onAddTrainee(clean);
    setNewTraineeName('');
    setIsAddModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col gap-4 rounded-xl border border-rose-300 bg-[#fffdf2] p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-wider text-rose-700">
            PUKHRA TEAM · SYSTEM & INDUCTION
          </p>
          <h2 className="mt-1 text-xl font-bold text-stone-950 md:text-2xl">
            {isHi ? 'Training / ट्रेनिंग सेंटर' : 'Training Center'}
          </h2>
          <p className="mt-1 text-[21px] font-bold text-emerald-700 tabular-nums">
            {activeTrainee} · 20-Day: {c1DoneCount}/20 · SOP: {c2DoneCount}/18
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onAddTrainee && (
            <button
              type="button"
              onClick={() => {
                setNewTraineeName('');
                setIsAddModalOpen(true);
              }}
              className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-rose-500 whitespace-nowrap"
            >
              <UserPlus className="h-4 w-4" />
              <span>{isHi ? '+ ट्रेनिंग मेंबर' : '+ Add Trainee'}</span>
            </button>
          )}

          <select
            value={activeTrainee}
            onChange={(e) => onSwitchTrainee(e.target.value)}
            aria-label="Select Trainee"
            className="min-h-[42px] rounded-lg border border-amber-300 bg-white px-4 py-2 text-sm font-semibold text-stone-900 focus:border-rose-500 focus:outline-none"
          >
            {trainees.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          {onDeleteTrainee && activeTrainee && (
            <button
              type="button"
              onClick={() => onDeleteTrainee(activeTrainee)}
              title={isHi ? 'ट्रेनिंग पूरी - नाम हटाएं' : 'Remove trainee from list'}
              aria-label={`Delete ${activeTrainee} from training`}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-100 px-3.5 py-2 text-xs font-semibold text-rose-800 transition-colors hover:bg-rose-200 whitespace-nowrap cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
              <span className="hidden sm:inline">{isHi ? 'हटाएं' : 'Delete'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="grid grid-cols-3 gap-2 rounded-xl border border-amber-200 bg-[#fffdf2] p-1.5 shadow-sm">
        <button
          type="button"
          onClick={() => onSwitchSubtab('log')}
          className={`min-h-[42px] rounded-lg px-3 py-2 text-xs font-bold transition-colors sm:text-sm whitespace-nowrap ${
            subtab === 'log'
              ? 'bg-rose-600 text-white'
              : 'text-stone-700 hover:bg-yellow-100'
          }`}
        >
          1. Trainer Log
        </button>
        <button
          type="button"
          onClick={() => onSwitchSubtab('c1')}
          className={`min-h-[42px] rounded-lg px-3 py-2 text-xs font-bold transition-colors sm:text-sm whitespace-nowrap ${
            subtab === 'c1'
              ? 'bg-rose-600 text-white'
              : 'text-stone-700 hover:bg-yellow-100'
          }`}
        >
          2. 20 Days Checklist
        </button>
        <button
          type="button"
          onClick={() => onSwitchSubtab('c2')}
          className={`min-h-[42px] rounded-lg px-3 py-2 text-xs font-bold transition-colors sm:text-sm whitespace-nowrap ${
            subtab === 'c2'
              ? 'bg-rose-600 text-white'
              : 'text-stone-700 hover:bg-yellow-100'
          }`}
        >
          3. SOP (18 Points)
        </button>
      </div>

      {/* Panel 1: Trainer Log */}
      {subtab === 'log' && (
        <div className="rounded-xl border border-amber-200 bg-[#fffdf2] p-6 shadow-sm">
          <h3 className="text-lg font-bold text-stone-950">
            {isHi
              ? 'Induction & Financial Trainer Log (किसने ट्रेनिंग कराई)'
              : 'Induction & Financial Trainer Log'}
          </h3>

          <div className="mt-4 space-y-3">
            {TRAINER_MODULES.map((m) => {
              const entry = record.log?.[m.id] || { trainer: '', done: false };
              return (
                <div
                  key={m.id}
                  className="grid grid-cols-1 gap-3 rounded-lg border border-amber-200 bg-yellow-50 p-4 md:grid-cols-12 md:items-center"
                >
                  <div className="md:col-span-5">
                    <div className="text-sm font-bold text-stone-900">
                      {isHi ? m.titleHi : m.titleEn}
                    </div>
                    <div className="mt-0.5 text-xs text-stone-600">
                      {isHi ? m.subHi : m.subEn}
                    </div>
                  </div>

                  <div className="md:col-span-4">
                    <input
                      type="text"
                      value={entry.trainer || ''}
                      onChange={(e) => onUpdateTrainerName(m.id, e.target.value)}
                      placeholder={
                        isHi
                          ? 'ट्रेनर का नाम लिखें...'
                          : 'Enter Trainer Name...'
                      }
                      className="min-h-[40px] w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-rose-500 focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-3 md:flex md:justify-end">
                    <label
                      className={`inline-flex min-h-[40px] cursor-pointer items-center gap-2.5 rounded-lg border px-4 py-2 text-xs font-bold transition-colors select-none ${
                        entry.done
                          ? 'border-emerald-400 bg-emerald-100 text-emerald-800'
                          : 'border-amber-300 bg-white text-stone-700 hover:bg-yellow-100'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(entry.done)}
                        onChange={(e) =>
                          onToggleTrainerModule(m.id, e.target.checked)
                        }
                        className="h-4 w-4 accent-emerald-600"
                      />
                      <span>
                        {isHi
                          ? entry.done
                            ? 'पूर्ण (Done)'
                            : 'पूर्ण करें'
                          : entry.done
                            ? 'Completed'
                            : 'Mark Done'}
                      </span>
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Panel 2: 20 Days Checklist */}
      {subtab === 'c1' && (
        <div className="overflow-hidden rounded-xl border border-amber-200 bg-[#fffdf2] shadow-sm">
          <div className="overflow-x-auto bg-white">
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-amber-200 bg-yellow-100 text-xs font-semibold uppercase tracking-wider text-amber-900">
                  <th className="w-16 px-4 py-3.5 text-center">Done</th>
                  <th className="w-24 px-4 py-3.5 text-left">DAYS</th>
                  <th className="px-4 py-3.5 text-left">BOOK (किताब)</th>
                  <th className="px-4 py-3.5 text-left">VIDEO (वीडियो / ऑडियो)</th>
                  <th className="w-32 px-4 py-3.5 text-right">DATE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-200/80 bg-white">
                {CHECKLIST_20_DAYS.map((row, idx) => {
                  const doneDate = record.c1?.[idx] || '';
                  return (
                    <tr
                      key={row.day}
                      className={
                        doneDate
                          ? 'bg-emerald-50 text-stone-900'
                          : 'text-stone-700 hover:bg-yellow-50'
                      }
                    >
                      <td className="px-4 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(doneDate)}
                          onChange={(e) =>
                            onToggleChecklist20(idx, e.target.checked)
                          }
                          aria-label={`Mark ${row.day} complete`}
                          className="h-4 w-4 cursor-pointer accent-emerald-600"
                        />
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-bold text-stone-900">
                        {row.day}
                      </td>
                      <td className="px-4 py-3 font-medium text-stone-900">{row.book}</td>
                      <td className="px-4 py-3 text-stone-600">{row.video}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-emerald-700">
                        {doneDate || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Panel 3: SOP (18 Points) */}
      {subtab === 'c2' && (
        <div className="overflow-hidden rounded-xl border border-amber-200 bg-[#fffdf2] shadow-sm">
          <div className="overflow-x-auto bg-white">
            <table className="w-full min-w-[680px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-amber-200 bg-yellow-100 text-xs font-semibold uppercase tracking-wider text-amber-900">
                  <th className="w-16 px-4 py-3.5 text-center">Done</th>
                  <th className="w-16 px-4 py-3.5 text-center">SL NO</th>
                  <th className="px-4 py-3.5 text-left">
                    PARTICULARS (SOP — RIGHT WAY TO START)
                  </th>
                  <th className="w-48 px-4 py-3.5 text-left">TIMELINE</th>
                  <th className="w-36 px-4 py-3.5 text-right">COMPLETION DATE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-200/80 bg-white">
                {SOP_18_ITEMS.map((item) => {
                  const doneDate = record.c2?.[item.sl] || '';
                  return (
                    <tr
                      key={item.sl}
                      className={
                        doneDate
                          ? 'bg-emerald-50 text-stone-900'
                          : 'text-stone-700 hover:bg-yellow-50'
                      }
                    >
                      <td className="px-4 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(doneDate)}
                          onChange={(e) =>
                            onToggleSop18(item.sl, e.target.checked)
                          }
                          aria-label={`Mark SOP item ${item.sl} complete`}
                          className="h-4 w-4 cursor-pointer accent-emerald-600"
                        />
                      </td>
                      <td className="px-4 py-3 text-center font-mono text-xs font-bold tabular-nums text-stone-800">
                        {item.sl}
                      </td>
                      <td className="px-4 py-3 font-medium text-stone-900">{item.text}</td>
                      <td className="px-4 py-3 text-xs font-semibold text-amber-800">
                        {item.timeline}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-emerald-700">
                        {doneDate || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="border-t border-amber-200 bg-yellow-100 px-4 py-3.5 text-center text-xs font-bold tracking-wider text-amber-900">
            TO BUILD YOUR ORGANIZATION YOU HAVE TO CONTINUOUSLY BUILD YOURSELF,
            EVERYTHING STARTS WITH YOU
          </div>
        </div>
      )}
      {/* Add Training Member Modal */}
      {isAddModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-trainee-modal-title"
          onClick={() => setIsAddModalOpen(false)}
        >
          <form
            onSubmit={handleAddSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-rose-300 bg-[#fffdf2] p-6 text-stone-900 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-rose-700">
                  Training Center
                </p>
                <h3
                  id="add-trainee-modal-title"
                  className="mt-1 text-lg font-bold text-stone-950"
                >
                  {isHi ? 'नया ट्रेनिंग मेंबर जोड़ें' : 'Add Training Member'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-stone-500 hover:bg-yellow-100 hover:text-stone-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4">
              <label
                htmlFor="new-trainee-name"
                className="block text-xs font-semibold text-stone-700"
              >
                {isHi ? 'ट्रेनिंग मेंबर का नाम *' : 'Training Member Name *'}
              </label>
              <input
                id="new-trainee-name"
                type="text"
                required
                autoFocus
                value={newTraineeName}
                onChange={(e) => setNewTraineeName(e.target.value)}
                placeholder={isHi ? 'उदा. राहुल वर्मा' : 'Enter member name...'}
                className="mt-1.5 min-h-[42px] w-full rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="min-h-[40px] rounded-lg border border-amber-300 bg-yellow-100 px-4 py-2 text-sm font-semibold text-stone-800 hover:bg-amber-200"
              >
                {isHi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={!newTraineeName.trim()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-rose-500 disabled:opacity-50"
              >
                <UserPlus className="h-4 w-4" />
                <span>{isHi ? 'जोड़ें' : 'Add Member'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
