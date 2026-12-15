import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  ExternalLink,
  GraduationCap,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { FunnelStage, Lang, Prospect, Zone } from '../../types/app';
import { FUNNEL_STAGES } from '../../data/constants';

export const NEXT_STAGE_MAP: Record<FunnelStage, FunnelStage | null> = {
  'Name List': 'Info',
  Info: 'Detail',
  Detail: 'Plan Line',
  'Plan Line': 'Complete Plan',
  'Complete Plan': 'Follow Up',
  'Follow Up': 'Training',
  Signup: 'Training',
  Training: null,
};

interface StageProspectRowProps {
  prospect: Prospect;
  index: number;
  isHi: boolean;
  currentStage: FunnelStage | 'ALL';
  onUpdateProspectDetails: (
    prospectId: string,
    updates: { name?: string; phone?: string; note?: string }
  ) => void;
  onUpdateConnectup: (prospectId: string, zone: Zone) => void;
  onPromotePositive: (prospectId: string) => void;
  onMoveProspectStage: (prospectId: string, targetStage: FunnelStage) => void;
  onOpenNoteDialog: (prospect: Prospect) => void;
  onOpenGemini: (prospect: Prospect) => void;
  onDeleteProspect: (prospectId: string) => void;
}

const StageProspectRow: React.FC<StageProspectRowProps> = React.memo(
  ({
    prospect: p,
    index,
    isHi,
    currentStage,
    onUpdateProspectDetails,
    onUpdateConnectup,
    onPromotePositive,
    onMoveProspectStage,
    onOpenNoteDialog,
    onOpenGemini,
    onDeleteProspect,
  }) => {
    const stageIdx = FUNNEL_STAGES.indexOf(p.stage);
    const nextStage =
      stageIdx < FUNNEL_STAGES.length - 1 ? FUNNEL_STAGES[stageIdx + 1] : null;
    const isDone = p.zone === 'Done';

    return (
      <tr className="transition-colors hover:bg-yellow-50">
        <td className="px-0.5 py-2 text-center font-mono text-[10px] font-bold text-stone-500 tabular-nums sm:px-4 sm:py-3 sm:text-xs">
          {index + 1}
        </td>
        <td className="px-1 py-2 sm:px-4 sm:py-3">
          <input
            type="text"
            value={p.name}
            onChange={(e) =>
              onUpdateProspectDetails(p.id, { name: e.target.value })
            }
            aria-label={`Name for row ${index + 1}`}
            className="w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-[11px] font-bold text-stone-900 hover:border-amber-300 focus:border-sky-600 focus:bg-white focus:outline-none sm:px-1.5 sm:text-sm"
          />
        </td>
        <td className="px-1 py-2 sm:px-4 sm:py-3">
          <button
            type="button"
            onClick={() => onUpdateConnectup(p.id, 'Done')}
            aria-label={`Mark ${
              currentStage === 'ALL'
                ? p.stage
                : currentStage === 'Plan Line'
                  ? 'Plan Lineup'
                  : currentStage === 'Signup'
                    ? 'Signup / Followup'
                    : currentStage
            } Done for ${p.name}`}
            className={`inline-flex min-h-[26px] w-full items-center justify-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold transition-colors sm:min-h-[30px] sm:w-auto sm:rounded-md sm:px-2.5 sm:text-xs ${
              isDone
                ? 'border-emerald-400 bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                : 'border-amber-300 bg-white text-stone-800 hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-800'
            }`}
          >
            <Check className="h-3 w-3 shrink-0" />
            <span>Done</span>
          </button>
          {isDone && (
            <div className="mt-0.5 font-mono text-[9px] leading-tight text-stone-600 tabular-nums sm:mt-1 sm:text-[11px] sm:whitespace-nowrap">
              {p.connectupAt || p.updatedAt}
            </div>
          )}
        </td>
        <td className="px-1 py-2 sm:px-4 sm:py-3">
          <button
            type="button"
            onClick={() => onOpenNoteDialog(p)}
            className="w-full break-words text-left text-[10px] leading-tight text-stone-700 hover:text-amber-800 sm:text-xs"
          >
            {currentStage === 'ALL' && (
              <span className="mr-1 font-semibold text-amber-800 sm:mr-2">
                {p.stage}
              </span>
            )}
            <span>{p.note || (isHi ? 'रिमार्क...' : 'Add remark...')}</span>
          </button>
        </td>
        {currentStage === 'Complete Plan' ? (
          <>
            <td className="px-0.5 py-2 text-center sm:px-2 sm:py-3">
              <button
                type="button"
                onClick={() => onMoveProspectStage(p.id, 'Training')}
                className="inline-flex min-h-[30px] cursor-pointer items-center justify-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white shadow transition-colors hover:bg-emerald-500 whitespace-nowrap"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Sign Up</span>
              </button>
            </td>
            <td className="px-0.5 py-2 text-center sm:px-2 sm:py-3">
              <button
                type="button"
                onClick={() => onMoveProspectStage(p.id, 'Follow Up')}
                className="inline-flex min-h-[30px] cursor-pointer items-center justify-center gap-1 rounded bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white shadow transition-colors hover:bg-sky-500 whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Follow Up</span>
              </button>
            </td>
          </>
        ) : (
          <>
            <td className="px-0.5 py-2 text-center sm:px-2 sm:py-3">
              <label
                title="Normal Detail"
                className="inline-flex cursor-pointer items-center justify-center gap-0.5 text-[10px] font-bold text-amber-800 sm:gap-1 sm:text-xs"
              >
                <input
                  type="checkbox"
                  checked={Boolean(p.note)}
                  onChange={() => onOpenNoteDialog(p)}
                  aria-label={`Normal Detail for ${p.name}`}
                  className="h-3.5 w-3.5 cursor-pointer accent-amber-600 sm:h-4 sm:w-4"
                />
                <span className="hidden sm:inline">NP</span>
              </label>
            </td>
            <td className="px-0.5 py-2 text-center sm:px-2 sm:py-3">
              {nextStage ? (
                <label
                  title={`Positive Detail -> ${
                    nextStage === 'Plan Line'
                      ? 'Plan Lineup'
                      : nextStage === 'Signup'
                        ? 'Signup / Followup'
                        : nextStage
                  }`}
                  className="inline-flex cursor-pointer items-center justify-center gap-0.5 text-[10px] font-bold text-emerald-700 sm:gap-1 sm:text-xs"
                >
                  <input
                    type="checkbox"
                    checked={false}
                    onChange={(e) => {
                      if (e.target.checked) {
                        onPromotePositive(p.id);
                      }
                    }}
                    aria-label={`Positive Detail for ${p.name}`}
                    className="h-3.5 w-3.5 cursor-pointer accent-emerald-600 sm:h-4 sm:w-4"
                  />
                  <span className="hidden sm:inline">PL</span>
                </label>
              ) : (
                <button
                  type="button"
                  onClick={() => onPromotePositive(p.id)}
                  aria-label={`Training for ${p.name}`}
                  className="inline-flex min-h-[24px] items-center justify-center gap-1 rounded bg-rose-600 p-1 text-[10px] font-bold text-white transition-colors hover:bg-rose-500 sm:min-h-[32px] sm:rounded-md sm:px-2.5 sm:py-1 sm:text-xs whitespace-nowrap"
                >
                  <GraduationCap className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                  <span className="hidden sm:inline">Training</span>
                </button>
              )}
            </td>
          </>
        )}
        <td className="px-0.5 py-2 text-center sm:px-3 sm:py-3">
          <div className="flex flex-col items-center justify-center gap-1 sm:inline-flex sm:flex-row sm:gap-1.5">
            <button
              type="button"
              onClick={() => onOpenGemini(p)}
              title={
                isHi
                  ? 'Gemini AI से फॉलो-अप स्क्रिप्ट लें'
                  : 'Get Gemini AI follow-up script'
              }
              aria-label={`Gemini AI script for ${p.name}`}
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border border-amber-200 bg-yellow-50 text-sky-700 transition-colors hover:border-sky-400 hover:bg-sky-100 sm:h-8 sm:w-8 sm:rounded-md"
            >
              <Sparkles className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDeleteProspect(p.id)}
              aria-label={`Remove ${p.name}`}
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border border-amber-200 bg-yellow-50 text-stone-500 transition-colors hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700 sm:h-8 sm:w-8 sm:rounded-md"
            >
              <Trash2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            </button>
          </div>
        </td>
      </tr>
    );
  }
);

StageProspectRow.displayName = 'StageProspectRow';

interface StageProspectsTableProps {
  lang: Lang;
  currentStage: FunnelStage | 'ALL';
  leaderProspects: Prospect[];
  onUpdateProspectDetails: (
    prospectId: string,
    updates: { name?: string; phone?: string; note?: string }
  ) => void;
  onUpdateConnectup: (prospectId: string, zone: Zone) => void;
  onPromotePositive: (prospectId: string) => void;
  onMoveProspectStage: (prospectId: string, targetStage: FunnelStage) => void;
  onOpenNoteDialog: (prospect: Prospect) => void;
  onOpenGemini: (prospect?: Prospect) => void;
  onDeleteProspect: (prospectId: string) => void;
  onOpenTraining?: (traineeName?: string) => void;
  onDeleteTrainee?: (name: string) => void;
}

export const StageProspectsTable: React.FC<StageProspectsTableProps> = React.memo(
  ({
    lang,
    currentStage,
    leaderProspects,
    onUpdateProspectDetails,
    onUpdateConnectup,
    onPromotePositive,
    onMoveProspectStage,
    onOpenNoteDialog,
    onOpenGemini,
    onDeleteProspect,
    onOpenTraining,
    onDeleteTrainee,
  }) => {
    const isHi = lang === 'hi';
    const [searchQuery, setSearchQuery] = useState('');

    const visibleProspects = useMemo(() => {
      const q = searchQuery.trim().toLowerCase();
      return leaderProspects
        .filter((p) => (currentStage === 'ALL' ? true : p.stage === currentStage))
        .filter((p) => {
          if (!q) return true;
          return (
            p.name.toLowerCase().includes(q) || p.phone.toLowerCase().includes(q)
          );
        });
    }, [leaderProspects, currentStage, searchQuery]);

    const nextTargetStage =
      currentStage === 'ALL' ? null : NEXT_STAGE_MAP[currentStage];
    const nextTargetStageLabel =
      nextTargetStage === 'Plan Line'
        ? 'Plan Lineup'
        : nextTargetStage === 'Signup'
          ? 'Signup / Followup'
          : nextTargetStage;

    const actionColLabel =
      currentStage === 'ALL'
        ? isHi
          ? 'अगला चरण ([N] / [P])'
          : 'Next Stage ([N] / [P])'
        : nextTargetStageLabel || (isHi ? 'Training सेंटर' : 'Training Center');

    return (
      <div className="overflow-hidden rounded-xl border border-amber-200 bg-[#fffdf2] shadow-sm">
        <div className="flex flex-col gap-3 border-b border-amber-200 bg-yellow-100/70 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-bold text-stone-950">
              {currentStage === 'Training'
                ? isHi
                  ? 'ट्रेनिंग सेंटर (Training Center)'
                  : 'Training Center'
                : currentStage === 'ALL'
                  ? isHi
                    ? 'सभी पार्टनर नाम सूची (All Stages)'
                    : 'All Partner Names'
                  : currentStage === 'Plan Line'
                    ? 'Plan Lineup'
                    : currentStage === 'Signup'
                      ? 'Signup / Followup'
                      : currentStage}{' '}
              <span className="font-mono text-xs font-normal text-stone-600 tabular-nums">
                ({visibleProspects.length})
              </span>
            </h3>
            <p className="mt-0.5 text-xs text-stone-600">
              {currentStage === 'Training'
                ? isHi
                  ? 'ट्रेनिंग में पहुंचे पार्टनर्स का पूरा डेटा ट्रेनिंग पेज पर प्रबंधित होता है।'
                  : 'Partners who reached Training are managed on the Training Page.'
                : currentStage !== 'ALL'
                  ? isHi
                    ? `[N] Normal Info यहीं रहेगा · [P] Positive Info दबाने पर नाम ${nextTargetStageLabel} में चला जाएगा`
                    : `[N] Normal Info stays here · [P] Positive Info moves the name to ${nextTargetStageLabel}`
                  : isHi
                    ? '[N] Normal Info नोट सेव करता है · [P] Positive Info अगले चरण में भेजता है'
                    : '[N] Normal Info saves note · [P] Positive Info advances stage'}
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label={
                isHi ? 'नाम से फ़िल्टर करें' : 'Filter prospects by name'
              }
              placeholder={isHi ? 'नाम से खोजें...' : 'Filter by name...'}
              className="min-h-[40px] w-full rounded-lg border border-amber-300 bg-white py-1.5 pl-9 pr-8 text-sm text-stone-900 placeholder:text-stone-400 focus:border-sky-600 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear filter"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-stone-500 hover:text-stone-900"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {currentStage === 'Training' ? (
          <div className="space-y-4 p-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-700 ring-1 ring-rose-300">
              <GraduationCap className="h-7 w-7" />
            </div>
            <div className="mx-auto max-w-md space-y-1.5">
              <h4 className="text-base font-bold text-stone-950">
                {isHi ? 'ट्रेनिंग सेंटर पेज' : 'Training Center Portal'}
              </h4>
              <p className="text-xs leading-relaxed text-stone-600">
                {isHi
                  ? 'ट्रेनिंग पर पहुंचने वाले सभी पार्टनर्स सीधे ट्रेनिंग पेज में जुड़ चुके हैं। यहां अलग से डाटा टेबल दिखाने की आवश्यकता नहीं है, नीचे क्लिक करके सीधे ट्रेनिंग पेज पर जाएं।'
                  : 'All partners reaching the Training stage are automatically enrolled in the Training Center. Click below to open their training page directly.'}
              </p>
            </div>
            <div>
              <button
                type="button"
                onClick={() => onOpenTraining?.()}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-rose-600 px-6 py-2.5 text-sm font-bold text-white shadow-lg transition-all hover:bg-rose-500 active:scale-95"
              >
                <BookOpen className="h-4 w-4" />
                <span>
                  {isHi
                    ? 'ट्रेनिंग पेज खोलें (Open Training)'
                    : 'Open Training Center'}
                </span>
                <ExternalLink className="ml-1 h-4 w-4" />
              </button>
            </div>
            {visibleProspects.length > 0 && (
              <div className="mx-auto mt-6 max-w-xl border-t border-amber-200 pt-6">
                <p className="mb-3 text-left text-xs font-semibold text-stone-700">
                  {isHi
                    ? `ट्रेनिंग में पंजीकृत पार्टनर्स (${visibleProspects.length}):`
                    : `Partners in Training (${visibleProspects.length}):`}
                </p>
                <div className="grid grid-cols-1 gap-2 text-left sm:grid-cols-2">
                  {visibleProspects.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-lg border border-amber-200 bg-yellow-50 px-3.5 py-2.5"
                    >
                      <div>
                        <p className="text-xs font-bold text-stone-900">
                          {p.name}
                        </p>
                        <p className="font-mono text-[10px] text-stone-600">
                          {p.phone || p.updatedAt}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenTraining?.(p.name)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded border border-rose-300 bg-rose-100 px-2 py-1 text-[11px] font-semibold text-rose-800 transition-colors hover:bg-rose-200"
                        >
                          <span>{isHi ? 'ट्रेनिंग देखें' : 'View'}</span>
                          <ExternalLink className="h-3 w-3" />
                        </button>
                        {onDeleteTrainee && (
                          <button
                            type="button"
                            onClick={() => onDeleteTrainee(p.name)}
                            title={
                              isHi
                                ? 'ट्रेनिंग पूरी - नाम हटाएं'
                                : 'Remove from training'
                            }
                            aria-label={`Remove ${p.name} from training`}
                            className="cursor-pointer rounded p-1 text-stone-500 transition-colors hover:bg-rose-100 hover:text-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : visibleProspects.length === 0 ? (
          <div className="p-10 text-center text-sm text-stone-600">
            {isHi
              ? `इस "${currentStage === 'ALL' ? 'सूची' : currentStage}" में अभी कोई नाम नहीं है।`
              : `No names currently in ${currentStage}.`}
          </div>
        ) : (
          <div className="overflow-x-hidden bg-white sm:overflow-x-auto">
            <table className="w-full table-fixed border-collapse text-[11px] sm:table-auto sm:text-sm">
              <thead>
                <tr className="border-b border-amber-200 bg-yellow-100 text-[10px] font-semibold uppercase tracking-wide text-amber-900 sm:text-xs sm:tracking-wider">
                  <th className="w-[8%] px-0.5 py-2 text-center sm:w-12 sm:px-4 sm:py-3">
                    SN
                  </th>
                  <th className="w-[26%] px-1 py-2 text-left sm:w-auto sm:px-4 sm:py-3">
                    NAME
                  </th>
                  <th className="w-[22%] px-1 py-2 text-left sm:w-40 sm:px-4 sm:py-3">
                    {currentStage === 'ALL'
                      ? 'STAGE'
                      : (currentStage === 'Plan Line'
                          ? 'Plan Lineup'
                          : currentStage === 'Signup'
                            ? 'Signup / Followup'
                            : currentStage
                        ).toUpperCase()}
                  </th>
                  <th className="w-[20%] px-1 py-2 text-left sm:w-auto sm:px-4 sm:py-3">
                    {currentStage === 'ALL'
                      ? 'REMARK / STAGE'
                      : `REMARK (${actionColLabel})`}
                  </th>
                  {currentStage === 'Complete Plan' ? (
                    <>
                      <th className="w-[8%] px-0.5 py-2 text-center sm:w-28 sm:px-2 sm:py-3">
                        <div className="font-bold text-emerald-800">Sign Up</div>
                        <div className="hidden text-[10px] font-medium normal-case tracking-normal text-emerald-700 sm:block">
                          Move to Training
                        </div>
                      </th>
                      <th className="w-[8%] px-0.5 py-2 text-center sm:w-28 sm:px-2 sm:py-3">
                        <div className="font-bold text-sky-800">Follow Up</div>
                        <div className="hidden text-[10px] font-medium normal-case tracking-normal text-sky-700 sm:block">
                          Move to Follow Up
                        </div>
                      </th>
                    </>
                  ) : (
                    <>
                      <th className="w-[8%] px-0.5 py-2 text-center sm:w-28 sm:px-2 sm:py-3">
                        <div>NP</div>
                        <div className="hidden text-[10px] font-medium normal-case tracking-normal text-amber-800 sm:block">
                          NORMAL DETAIL
                        </div>
                      </th>
                      <th className="w-[8%] px-0.5 py-2 text-center sm:w-28 sm:px-2 sm:py-3">
                        <div>PL</div>
                        <div className="hidden text-[10px] font-medium normal-case tracking-normal text-emerald-700 sm:block">
                          POSITIVE LINEUP
                        </div>
                      </th>
                    </>
                  )}
                  <th className="w-[8%] px-0.5 py-2 text-center sm:w-20 sm:px-3 sm:py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-200/80 bg-white">
                {visibleProspects.map((p, index) => (
                  <StageProspectRow
                    key={p.id}
                    prospect={p}
                    index={index}
                    isHi={isHi}
                    currentStage={currentStage}
                    onUpdateProspectDetails={onUpdateProspectDetails}
                    onUpdateConnectup={onUpdateConnectup}
                    onPromotePositive={onPromotePositive}
                    onMoveProspectStage={onMoveProspectStage}
                    onOpenNoteDialog={onOpenNoteDialog}
                    onOpenGemini={onOpenGemini}
                    onDeleteProspect={onDeleteProspect}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }
);

StageProspectsTable.displayName = 'StageProspectsTable';
