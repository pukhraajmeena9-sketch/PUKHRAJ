import React, { useMemo } from 'react';
import { ExternalLink } from 'lucide-react';
import { FunnelStage, Lang, Prospect } from '../../types/app';

const SIX_STAGE_BOXES: FunnelStage[] = [
  'Info',
  'Detail',
  'Plan Line',
  'Complete Plan',
  'Follow Up',
  'Training',
];

interface FunnelStagesGridProps {
  lang: Lang;
  currentStage: FunnelStage | 'ALL';
  leaderProspects: Prospect[];
  onSetStageFilter: (stage: FunnelStage | 'ALL') => void;
  onOpenTraining?: (traineeName?: string) => void;
}

export const FunnelStagesGrid: React.FC<FunnelStagesGridProps> = React.memo(
  ({
    lang,
    currentStage,
    leaderProspects,
    onSetStageFilter,
    onOpenTraining,
  }) => {
    const isHi = lang === 'hi';

    const stageCounts = useMemo(() => {
      const counts: Record<string, number> = {};
      for (const st of SIX_STAGE_BOXES) {
        counts[st] = 0;
      }
      for (const p of leaderProspects) {
        counts[p.stage] = (counts[p.stage] || 0) + 1;
      }
      return counts;
    }, [leaderProspects]);

    return (
      <div className="space-y-4 rounded-xl border border-amber-200 bg-[#fffdf2] p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSetStageFilter('ALL')}
              className={`min-h-[40px] rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                currentStage === 'ALL'
                  ? 'border-sky-600 bg-sky-600 text-white'
                  : 'border-amber-300 bg-white text-stone-700 hover:bg-yellow-100 hover:text-stone-900'
              }`}
            >
              {isHi ? 'सभी देखें' : 'All'} ({leaderProspects.length})
            </button>
          </div>
        </div>

        {/* 2x3 Grid of the 6 Stage Boxes */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {SIX_STAGE_BOXES.map((boxStage, idx) => {
            const isSelected = currentStage === boxStage;
            const cnt = stageCounts[boxStage] || 0;
            return (
              <button
                key={boxStage}
                type="button"
                onClick={() => {
                  if (boxStage === 'Training') {
                    if (onOpenTraining) {
                      onOpenTraining();
                    } else {
                      onSetStageFilter('Training');
                    }
                  } else {
                    onSetStageFilter(boxStage);
                  }
                }}
                className={`flex items-center justify-between rounded-lg border px-4 py-3 text-left transition-colors ${
                  isSelected
                    ? 'border-amber-500 bg-amber-100 text-amber-950'
                    : 'border-amber-200 bg-white text-stone-800 hover:border-amber-300 hover:bg-yellow-50'
                }`}
              >
                <span className="flex items-center gap-1.5 text-sm font-bold whitespace-nowrap">
                  <span>
                    {idx + 1}.{' '}
                    {boxStage === 'Plan Line'
                      ? 'Plan Lineup'
                      : boxStage === 'Signup'
                        ? 'Signup / Followup'
                        : boxStage}
                  </span>
                  {boxStage === 'Training' && (
                    <ExternalLink className="inline h-3.5 w-3.5 shrink-0 text-rose-600" />
                  )}
                </span>
                <span
                  className={`font-mono text-base font-extrabold tabular-nums ${
                    isSelected ? 'text-amber-800' : 'text-stone-600'
                  }`}
                >
                  {cnt}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }
);

FunnelStagesGrid.displayName = 'FunnelStagesGrid';
