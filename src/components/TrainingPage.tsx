import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  History,
  Pencil,
  PlusCircle,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { Lang, TraineeRecord, TrainingSubtab } from '../types/app';
import {
  CHECKLIST_20_DAYS,
  SOP_18_ITEMS,
  TRAINER_MODULES,
  findTrainerModule,
  isHistoricalTrainingModule,
} from '../data/constants';

interface TrainingPageProps {
  lang: Lang;
  leaders?: string[];
  trainees: string[];
  activeTrainee: string;
  subtab: TrainingSubtab;
  record: TraineeRecord;
  onSwitchTrainee: (name: string) => void;
  onSwitchSubtab: (tab: TrainingSubtab) => void;
  onUpdateTrainerName: (modId: string, trainer: string) => void;
  onLogEsbiCompletion: (modId: string) => void;
  onUpdateTrainingHistoryEntry?: (
    historyIndex: number,
    updates: { trainerName: string; date: string }
  ) => void;
  onRemoveTrainingHistoryEntry: (historyIndex: number) => void;
  onToggleSingleModule: (modId: string, done: boolean) => void;
  onToggleChecklist20: (idx: number, done: boolean) => void;
  onToggleSop18: (sl: number, done: boolean) => void;
  onAddTrainee?: (name: string) => void;
  onDeleteTrainee?: (name: string) => void;
}

export const TrainingPage: React.FC<TrainingPageProps> = ({
  lang,
  leaders = [],
  trainees,
  activeTrainee,
  subtab,
  record,
  onSwitchTrainee,
  onSwitchSubtab,
  onUpdateTrainerName,
  onLogEsbiCompletion,
  onUpdateTrainingHistoryEntry,
  onRemoveTrainingHistoryEntry,
  onToggleSingleModule,
  onToggleChecklist20,
  onToggleSop18,
  onAddTrainee,
  onDeleteTrainee,
}) => {
  const isHi = lang === 'hi';
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newTraineeName, setNewTraineeName] = useState('');
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({
    esbi: true,
    esbi_fin: true,
    uv_financial: true,
    fin_100: true,
  });
  const [editingHistoryIndex, setEditingHistoryIndex] = useState<number | null>(
    null
  );
  const [editTrainerValue, setEditTrainerValue] = useState('');
  const [editDateValue, setEditDateValue] = useState('');

  const c1DoneCount = Object.keys(record.c1 || {}).length;
  const c2DoneCount = Object.keys(record.c2 || {}).length;

  const historyByModuleId = useMemo(() => {
    const grouped: Record<
      string,
      Array<{
        trainingName: string;
        completedAt: string;
        date: string;
        trainerName: string;
        historyIndex: number;
      }>
    > = {};
    TRAINER_MODULES.forEach((m) => {
      grouped[m.id] = [];
    });

    (record.trainingHistory || []).forEach((item, idx) => {
      const matched = findTrainerModule(item.trainingName);
      if (matched) {
        grouped[matched.id].push({
          trainingName: matched.titleEn,
          completedAt: item.completedAt,
          date: item.date || (item.completedAt ? item.completedAt.slice(0, 10) : ''),
          trainerName: item.trainerName || '',
          historyIndex: idx,
        });
      }
    });

    return grouped;
  }, [record.trainingHistory]);

  const totalEsbiCount =
    (historyByModuleId['esbi']?.length || 0) +
    (historyByModuleId['esbi_fin']?.length || 0);
  const totalFinancialCount =
    (historyByModuleId['uv_financial']?.length || 0) +
    (historyByModuleId['fin_100']?.length || 0);

  const toggleExpanded = (modId: string) => {
    setExpandedModules((prev) => ({ ...prev, [modId]: !prev[modId] }));
  };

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
          <p className="mt-1 text-lg font-bold text-emerald-700 tabular-nums sm:text-[21px]">
            {activeTrainee ? `${activeTrainee} · ` : ''}ESBI: {totalEsbiCount} · Financial: {totalFinancialCount} · 20-Day: {c1DoneCount}/20 · SOP: {c2DoneCount}/18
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
            disabled={trainees.length === 0}
            aria-label="Select Trainee"
            className="min-h-[42px] rounded-lg border border-amber-300 bg-white px-4 py-2 text-sm font-semibold text-stone-900 focus:border-rose-500 focus:outline-none disabled:bg-amber-50 disabled:text-stone-500"
          >
            {trainees.length === 0 ? (
              <option value="">
                {isHi ? 'कोई ट्रेनिंग मेंबर नहीं' : 'No trainees yet'}
              </option>
            ) : (
              trainees.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))
            )}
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-bold text-stone-950">
              {isHi
                ? 'Induction & Financial Trainer Log (किसने ट्रेनिंग कराई)'
                : 'Induction & Financial Trainer Log'}
            </h3>
            <span className="text-xs font-semibold text-stone-600">
              {isHi
                ? 'ESBI, 1UV और 7UV Financial मॉड्यूल में हर बार पूर्ण होने पर तारीख सहित इतिहास सेव होता है'
                : 'ESBI, 1UV & 7UV Financial modules log every completion with date & count'}
            </span>
          </div>

          <datalist id="training-leaders-datalist">
            {leaders.map((leader) => (
              <option key={leader} value={leader} />
            ))}
          </datalist>

          <div className="mt-4 space-y-3">
            {TRAINER_MODULES.map((m) => {
              const trainerName = record.trainerNames?.[m.id] || '';
              const modHistory = historyByModuleId[m.id] || [];
              const isHistoricalMode = isHistoricalTrainingModule(m.id);
              const count = modHistory.length;
              const latestEntry = count > 0 ? modHistory[count - 1] : null;
              const isExpanded = Boolean(expandedModules[m.id]);

              return (
                <div
                  key={m.id}
                  className="rounded-lg border border-amber-200 bg-yellow-50 p-4"
                >
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-center">
                    <div className="md:col-span-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-stone-900">
                          {isHi ? m.titleHi : m.titleEn}
                        </span>
                        {isHistoricalMode && (
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                              count > 0
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                : 'bg-amber-100 text-amber-900 border border-amber-300'
                            }`}
                          >
                            {count}x {isHi ? 'पूर्ण' : 'Completed'}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs text-stone-600">
                        {isHi ? m.subHi : m.subEn}
                      </div>
                      {isHistoricalMode && latestEntry && (
                        <div className="mt-1 font-mono text-[11px] font-semibold text-emerald-700 tabular-nums">
                          {isHi ? 'आख़िरी: ' : 'Last: '}
                          {latestEntry.date || latestEntry.completedAt}
                          {(latestEntry.trainerName || trainerName) && (
                            <span className="ml-1.5 font-sans text-amber-900">
                              · {isHi ? 'ट्रेनर:' : 'Trainer:'}{' '}
                              {latestEntry.trainerName || trainerName}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="md:col-span-4">
                      <input
                        type="text"
                        list="training-leaders-datalist"
                        value={trainerName}
                        onChange={(e) => onUpdateTrainerName(m.id, e.target.value)}
                        disabled={!activeTrainee}
                        placeholder={
                          isHi
                            ? 'ट्रेनर का नाम लिखें...'
                            : 'Enter Trainer Name...'
                        }
                        className="min-h-[40px] w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-rose-500 focus:outline-none disabled:bg-amber-50 disabled:text-stone-400"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 md:col-span-4 md:justify-end">
                      {isHistoricalMode ? (
                        <>
                          <button
                            type="button"
                            disabled={!activeTrainee}
                            onClick={() => {
                              setExpandedModules((prev) => ({
                                ...prev,
                                [m.id]: true,
                              }));
                              onLogEsbiCompletion(m.id);
                            }}
                            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                          >
                            <PlusCircle className="h-4 w-4" />
                            <span>
                              {isHi ? '+ पूर्ण दर्ज करें' : '+ Log Completion'}
                            </span>
                          </button>

                          {count > 0 && (
                            <button
                              type="button"
                              onClick={() => toggleExpanded(m.id)}
                              aria-expanded={isExpanded}
                              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-bold text-stone-800 transition-colors hover:bg-amber-100 whitespace-nowrap"
                            >
                              <History className="h-3.5 w-3.5 text-amber-700" />
                              <span>
                                {isHi ? 'इतिहास' : 'History'} ({count})
                              </span>
                              {isExpanded ? (
                                <ChevronUp className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}
                        </>
                      ) : (
                        <div className="flex flex-col items-end gap-1">
                          <label
                            className={`inline-flex min-h-[40px] cursor-pointer items-center gap-2.5 rounded-lg border px-4 py-2 text-xs font-bold transition-colors select-none ${
                              count > 0
                                ? 'border-emerald-400 bg-emerald-100 text-emerald-800'
                                : 'border-amber-300 bg-white text-stone-700 hover:bg-yellow-100'
                            }`}
                          >
                            <input
                              type="checkbox"
                              disabled={!activeTrainee}
                              checked={count > 0}
                              onChange={(e) =>
                                onToggleSingleModule(m.id, e.target.checked)
                              }
                              className="h-4 w-4 accent-emerald-600"
                            />
                            <span>
                              {isHi
                                ? count > 0
                                  ? 'पूर्ण (Done)'
                                  : 'पूर्ण करें'
                                : count > 0
                                  ? 'Completed'
                                  : 'Mark Done'}
                            </span>
                          </label>
                          {latestEntry && (
                            <span className="font-mono text-[11px] font-semibold text-emerald-700 tabular-nums">
                              {latestEntry.completedAt}
                              {(latestEntry.trainerName || trainerName) && (
                                <span className="ml-1.5 font-sans text-amber-900">
                                  · {latestEntry.trainerName || trainerName}
                                </span>
                              )}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Expandable Chronological History List for Historical Modules */}
                  {isHistoricalMode && isExpanded && count > 0 && (
                    <div className="mt-3 rounded-lg border border-amber-200 bg-white p-3">
                      <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-stone-500">
                        <span>
                          {isHi
                            ? 'पूर्ण होने का तारीख़वार इतिहास (नया ऊपर)'
                            : 'Completion History Log (Newest First)'}
                        </span>
                        <span className="tabular-nums text-emerald-700">
                          {count} {isHi ? 'बार' : count === 1 ? 'time' : 'times'}
                        </span>
                      </div>
                      <ul className="divide-y divide-amber-100">
                        {modHistory
                          .slice()
                          .reverse()
                          .map((entry, revIdx) => {
                            const serial = count - revIdx;
                            const isEditing =
                              editingHistoryIndex === entry.historyIndex;
                            const displayTrainer = entry.trainerName.trim();
                            return (
                              <li
                                key={`${entry.historyIndex}-${entry.completedAt}`}
                                className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                              >
                                {isEditing ? (
                                  <div className="flex w-full flex-wrap items-center gap-2">
                                    <span className="inline-flex h-5 min-w-[24px] items-center justify-center rounded bg-emerald-100 px-1.5 font-mono text-[11px] font-bold text-emerald-800 tabular-nums">
                                      #{serial}
                                    </span>
                                    <input
                                      type="date"
                                      value={editDateValue}
                                      onChange={(e) =>
                                        setEditDateValue(e.target.value)
                                      }
                                      aria-label="Edit session date"
                                      className="min-h-[32px] rounded border border-amber-300 bg-white px-2 py-1 font-mono text-xs text-stone-900 focus:border-rose-500 focus:outline-none"
                                    />
                                    <input
                                      type="text"
                                      list="training-leaders-datalist"
                                      value={editTrainerValue}
                                      onChange={(e) =>
                                        setEditTrainerValue(e.target.value)
                                      }
                                      placeholder={
                                        isHi
                                          ? 'ट्रेनर का नाम...'
                                          : 'Trainer Name...'
                                      }
                                      aria-label="Edit session trainer name"
                                      className="min-h-[32px] min-w-[140px] flex-1 rounded border border-amber-300 bg-white px-2.5 py-1 text-xs text-stone-900 focus:border-rose-500 focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onUpdateTrainingHistoryEntry?.(
                                          entry.historyIndex,
                                          {
                                            trainerName: editTrainerValue.trim(),
                                            date:
                                              editDateValue.trim() ||
                                              entry.date,
                                          }
                                        );
                                        setEditingHistoryIndex(null);
                                      }}
                                      className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                      <span>{isHi ? 'सेव' : 'Save'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditingHistoryIndex(null)
                                      }
                                      className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded border border-amber-300 bg-white px-2 py-1 text-[11px] font-semibold text-stone-700 hover:bg-amber-50"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                      <span>{isHi ? 'रद्द' : 'Cancel'}</span>
                                    </button>
                                  </div>
                                ) : (
                                  <>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="inline-flex h-5 min-w-[24px] items-center justify-center rounded bg-emerald-100 px-1.5 font-mono text-[11px] font-bold text-emerald-800 tabular-nums">
                                        #{serial}
                                      </span>
                                      <span
                                        title={entry.completedAt}
                                        className="font-mono font-semibold text-stone-800 tabular-nums"
                                      >
                                        {entry.completedAt}
                                      </span>
                                      <span
                                        className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                                          displayTrainer
                                            ? 'border-amber-300 bg-amber-100 text-amber-950'
                                            : 'border-stone-200 bg-stone-100 text-stone-500'
                                        }`}
                                      >
                                        {isHi ? 'ट्रेनर: ' : 'Trainer: '}
                                        {displayTrainer ||
                                          (isHi ? 'दर्ज नहीं' : 'Not set')}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                      {onUpdateTrainingHistoryEntry && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingHistoryIndex(
                                              entry.historyIndex
                                            );
                                            setEditTrainerValue(
                                              entry.trainerName || trainerName
                                            );
                                            setEditDateValue(
                                              /^\d{4}-\d{2}-\d{2}$/.test(
                                                entry.date
                                              )
                                                ? entry.date
                                                : entry.completedAt.slice(0, 10)
                                            );
                                          }}
                                          title={
                                            isHi
                                              ? 'ट्रेनर / तारीख बदलें'
                                              : 'Edit trainer / date'
                                          }
                                          aria-label={`Edit ${m.titleEn} session #${serial}`}
                                          className="inline-flex cursor-pointer items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900 transition-colors hover:bg-amber-100"
                                        >
                                          <Pencil className="h-3 w-3" />
                                          <span className="hidden sm:inline">
                                            {isHi ? 'बदलें' : 'Edit'}
                                          </span>
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onRemoveTrainingHistoryEntry(
                                            entry.historyIndex
                                          )
                                        }
                                        title={
                                          isHi
                                            ? 'एंट्री हटाएं'
                                            : 'Remove entry'
                                        }
                                        aria-label={`Remove ${m.titleEn} completion #${serial}`}
                                        className="inline-flex cursor-pointer items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 transition-colors hover:bg-rose-100"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                        <span className="hidden sm:inline">
                                          {isHi ? 'हटाएं' : 'Remove'}
                                        </span>
                                      </button>
                                    </div>
                                  </>
                                )}
                              </li>
                            );
                          })}
                      </ul>
                    </div>
                  )}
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
