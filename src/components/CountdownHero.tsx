import React from 'react';
import { Lang } from '../types/app';
import { getLocalDateKey } from '../data/constants';

interface CountdownHeroProps {
  lang: Lang;
  challengeStartDate: string;
}

export const CountdownHero: React.FC<CountdownHeroProps> = ({
  lang,
  challengeStartDate,
}) => {
  const isHi = lang === 'hi';
  const todayKey = getLocalDateKey();
  const startMs = new Date(`${challengeStartDate}T00:00:00`).getTime();
  const todayMs = new Date(`${todayKey}T00:00:00`).getTime();
  const elapsedDays = Number.isNaN(startMs)
    ? 0
    : Math.max(0, Math.floor((todayMs - startMs) / (1000 * 60 * 60 * 24)));

  const remaining = Math.max(0, Math.min(100, 100 - elapsedDays));
  const completed = 100 - remaining;
  const pct = Math.round((completed / 100) * 100);

  return (
    <section className="rounded-xl border border-amber-200 bg-[#fffdf2] p-6 shadow-sm md:p-8">
      <div className="flex flex-col items-center text-center">
        <p className="text-xs font-bold tracking-wider text-amber-800">
          {isHi ? '100 DAY CHALLENGE (100 → 0)' : '100 DAY CHALLENGE (100 → 0)'}
        </p>

        <div className="mt-4 rounded-xl border border-amber-300 bg-yellow-100/80 px-10 py-6 shadow-inner">
          <div className="font-mono text-6xl font-extrabold tracking-tight text-amber-800 tabular-nums md:text-7xl">
            {remaining}
          </div>
          <p className="mt-2 text-xs font-semibold tracking-wider text-stone-700">
            {isHi ? 'शेष दिन (DAYS LEFT)' : 'DAYS REMAINING'}
          </p>
        </div>

        <div className="mt-6 grid w-full max-w-2xl grid-cols-3 divide-x divide-amber-200 rounded-lg border border-amber-200 bg-yellow-50 py-3">
          <div className="px-3">
            <div className="font-mono text-lg font-bold text-stone-900 tabular-nums md:text-xl">
              {completed} / 100
            </div>
            <div className="mt-0.5 text-xs font-medium text-stone-600">
              {isHi ? 'पूर्ण दिन' : 'Days Done'}
            </div>
          </div>
          <div className="px-3">
            <div className="font-mono text-lg font-bold text-stone-900 tabular-nums md:text-xl">
              {remaining}
            </div>
            <div className="mt-0.5 text-xs font-medium text-stone-600">
              {isHi ? 'आज का काउंट' : 'Current Count'}
            </div>
          </div>
          <div className="px-3">
            <div className="font-mono text-lg font-bold text-emerald-700 tabular-nums md:text-xl">
              {pct}%
            </div>
            <div className="mt-0.5 text-xs font-medium text-stone-600">
              {isHi ? 'प्रगति' : 'Progress'}
            </div>
          </div>
        </div>

        <div className="mt-4 h-3 w-full max-w-2xl overflow-hidden rounded-full border border-amber-200 bg-yellow-100">
          <div
            className="h-full rounded-full bg-emerald-600 transition-[width] duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </section>
  );
};
