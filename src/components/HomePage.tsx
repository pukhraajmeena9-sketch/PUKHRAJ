import React, { useState } from 'react';
import { ShieldCheck, Users, Sparkles } from 'lucide-react';
import { Lang } from '../types/app';
import { CountdownHero } from './CountdownHero';

interface HomePageProps {
  lang: Lang;
  challengeStartDate: string;
  leaders: string[];
  activeLeader: string;
  onMasterLogin: (pin: string) => void;
  onLeaderLogin: (leader: string, pin: string) => void;
  onOpenGemini: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  lang,
  challengeStartDate,
  leaders,
  activeLeader,
  onMasterLogin,
  onLeaderLogin,
  onOpenGemini,
}) => {
  const isHi = lang === 'hi';
  const [pin, setPin] = useState('');
  const [selectedLeader, setSelectedLeader] = useState(
    leaders.includes(activeLeader) ? activeLeader : leaders[0] || ''
  );
  const [leaderPin, setLeaderPin] = useState('');

  const handleMasterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onMasterLogin(pin);
    setPin('');
  };

  const handleLeaderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLeader) return;
    onLeaderLogin(selectedLeader, leaderPin);
    setLeaderPin('');
  };

  return (
    <div className="space-y-6">
      <CountdownHero lang={lang} challengeStartDate={challengeStartDate} />

      <div className="flex flex-col gap-3 rounded-xl border border-sky-500/30 bg-slate-900 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Sparkles className="h-5 w-5 shrink-0 text-sky-400" />
          <div>
            <h2 className="text-sm font-bold text-slate-100">
              {isHi
                ? 'Gemini AI कोच — कॉल स्क्रिप्ट व फ़नल सलाह'
                : 'Gemini AI Coach — Call Scripts & Funnel Guidance'}
            </h2>
            <p className="text-xs text-slate-400">
              {isHi
                ? '100 Name List, Connectup कॉल, Normal/Positive Info और Training प्लान के लिए Gemini से तुरंत मदद लें।'
                : 'Get instant Gemini guidance for your 100 Name List, Connectup calls, and Training plan.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenGemini}
          className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-sky-500 whitespace-nowrap shrink-0"
        >
          <Sparkles className="h-4 w-4" />
          <span>{isHi ? 'Gemini AI खोलें' : 'Open Gemini AI'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Master Login Card */}
        <form
          onSubmit={handleMasterSubmit}
          className="flex flex-col justify-between rounded-xl border border-amber-500/30 bg-slate-900 p-6"
        >
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-amber-400">
              <ShieldCheck className="h-4 w-4" />
              <span>ADMIN ACCESS</span>
            </div>
            <h2 className="mt-2 text-xl font-bold text-slate-50">
              {isHi ? 'Master Login (मास्टर लॉगिन)' : 'Master Login'}
            </h2>

            <div className="mt-4">
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                autoComplete="off"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder={
                  isHi
                    ? 'Master PIN दर्ज करें'
                    : 'Enter Master PIN'
                }
                className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm font-medium text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            className="mt-4 min-h-[44px] w-full rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap"
          >
            {isHi ? 'Master Dashboard खोलें' : 'Open Master Dashboard'}
          </button>
        </form>

        {/* Team Leader Login Card */}
        <div className="flex flex-col justify-between rounded-xl border border-sky-500/30 bg-slate-900 p-6">
          <form onSubmit={handleLeaderSubmit} className="space-y-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-sky-400">
                <Users className="h-4 w-4" />
                <span>TEAM LEADER ACCESS</span>
              </div>
              <h2 className="mt-2 text-xl font-bold text-slate-50">
                {isHi
                  ? 'Team Leader Login (टीम लीडर लॉगिन)'
                  : 'Team Leader Login'}
              </h2>
            </div>

            <div className="space-y-3">
              <select
                value={selectedLeader}
                onChange={(e) => setSelectedLeader(e.target.value)}
                aria-label="Select Team Leader"
                className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm font-medium text-slate-100 focus:border-sky-400 focus:outline-none"
              >
                {leaders.map((leader) => (
                  <option key={leader} value={leader}>
                    {leader}
                  </option>
                ))}
              </select>

              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                autoComplete="off"
                value={leaderPin}
                onChange={(e) => setLeaderPin(e.target.value)}
                aria-label="Leader PIN"
                placeholder={
                  isHi
                    ? 'Leader PIN दर्ज करें'
                    : 'Enter Leader PIN'
                }
                className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm font-medium text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="min-h-[44px] w-full rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-sky-500 whitespace-nowrap"
            >
              {isHi ? 'Team Leader Login करें' : 'Login as Team Leader'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
