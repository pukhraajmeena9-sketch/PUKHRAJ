import React, { useState } from 'react';
import {
  ShieldCheck,
  Users,
  Sparkles,
  LogIn,
  LogOut,
  CheckCircle2,
} from 'lucide-react';
import { Lang } from '../types/app';
import { CountdownHero } from './CountdownHero';

interface HomePageProps {
  lang: Lang;
  challengeStartDate: string;
  leaders: string[];
  activeLeader: string;
  isCloudSignedIn?: boolean;
  userEmail?: string | null;
  isCentralAuthorized?: boolean;
  isLoggingIn?: boolean;
  onMasterLogin: (pin: string) => void;
  onLeaderLogin: (leader: string, pin: string) => void;
  onOpenGemini: () => void;
  onFirebaseSignIn?: () => void;
  onGoogleLogout?: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  lang,
  challengeStartDate,
  leaders,
  activeLeader,
  isCloudSignedIn,
  userEmail,
  isCentralAuthorized,
  isLoggingIn,
  onMasterLogin,
  onLeaderLogin,
  onOpenGemini,
  onFirebaseSignIn,
  onGoogleLogout,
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

      {/* Verified Google Account & Cloud Sync Banner */}
      {onFirebaseSignIn && (
        <div
          className={`flex flex-col justify-between gap-3 rounded-xl border px-5 py-3.5 shadow-sm sm:flex-row sm:items-center ${
            isCloudSignedIn
              ? 'border-emerald-300 bg-[#fffdf2]'
              : 'border-amber-400 bg-amber-50'
          }`}
        >
          <div className="flex items-center gap-3">
            {isCloudSignedIn ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />
            ) : (
              <LogIn className="h-5 w-5 shrink-0 text-amber-800" />
            )}
            <div>
              <h2 className="text-sm font-bold text-stone-900">
                {isCloudSignedIn
                  ? isHi
                    ? `सत्यापित Google खाता सक्रिय: ${userEmail || ''}`
                    : `Verified Google Account: ${userEmail || ''}`
                  : isHi
                    ? 'सुरक्षित टीम क्लाउड सिंक के लिए Google Sign-In आवश्यक है'
                    : 'Sign in with Verified Google Account for Team Cloud Sync'}
              </h2>
              <p className="text-xs text-stone-600">
                {isCloudSignedIn
                  ? isCentralAuthorized
                    ? isHi
                      ? 'PUKHRAJ Team क्लाउड डेटाबेस से सुरक्षित रीयल-टाइम सिंक चालू है।'
                      : 'Secure real-time sync active with the PUKHRAJ Team workspace.'
                    : isHi
                      ? 'व्यक्तिगत क्लाउड वर्कस्पेस सक्रिय है। केंद्रीय टीम डेटा के लिए Master Admin से अपनी ईमेल जोड़ने को कहें।'
                      : 'Personal cloud workspace active. Ask Master Admin to grant access for central team sync.'
                  : isHi
                    ? 'बिना सत्यापित Google ईमेल के टीम डेटा सर्वर पर सिंक नहीं होगा। अभी केवल लोकल मोड सक्रिय है।'
                    : 'Team database sync requires verified Google email sign-in. Local browser mode is active.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isCloudSignedIn ? (
              onGoogleLogout && (
                <button
                  type="button"
                  onClick={onGoogleLogout}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-800 transition-colors hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700 whitespace-nowrap shrink-0"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{isHi ? 'साइन आउट' : 'Sign Out'}</span>
                </button>
              )
            ) : (
              <button
                type="button"
                disabled={isLoggingIn}
                onClick={onFirebaseSignIn}
                className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-bold text-white transition-colors hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>
                  {isLoggingIn
                    ? isHi
                      ? 'साइन इन हो रहा है...'
                      : 'Signing in...'
                    : isHi
                      ? 'Google से साइन इन करें'
                      : 'Sign in with Google'}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4">
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-sky-300 bg-[#fffdf2] px-5 py-4 shadow-sm sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <Sparkles className="h-5 w-5 shrink-0 text-sky-700" />
            <div>
              <h2 className="text-sm font-bold text-stone-900">
                {isHi
                  ? 'Gemini AI कोच — कॉल स्क्रिप्ट व फ़नल सलाह'
                  : 'Gemini AI Coach — Call Scripts & Funnel Guidance'}
              </h2>
              <p className="text-xs text-stone-600">
                {isHi
                  ? '100 Name List, Connectup कॉल और Training प्लान के लिए तुरंत मदद लें।'
                  : 'Get instant guidance for 100 Name List, Connectup calls, and Training.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenGemini}
            className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-sky-700 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-4 w-4" />
            <span>{isHi ? 'Gemini AI खोलें' : 'Open Gemini AI'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Master Login Card */}
        <form
          onSubmit={handleMasterSubmit}
          className="flex flex-col justify-between rounded-xl border border-amber-300 bg-[#fffdf2] p-6 shadow-sm"
        >
          <div>
            <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-amber-800">
              <ShieldCheck className="h-4 w-4" />
              <span>ADMIN ACCESS</span>
            </div>
            <h2 className="mt-2 text-xl font-bold text-stone-950">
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
                className="min-h-[44px] w-full rounded-lg border border-amber-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-900 placeholder:text-stone-400 focus:border-amber-600 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            className="mt-4 min-h-[44px] w-full rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-bold text-stone-950 transition-colors hover:bg-amber-500 whitespace-nowrap"
          >
            {isHi ? 'Master Dashboard खोलें' : 'Open Master Dashboard'}
          </button>
        </form>

        {/* Team Leader Login Card */}
        <div className="flex flex-col justify-between rounded-xl border border-sky-300 bg-[#fffdf2] p-6 shadow-sm">
          <form onSubmit={handleLeaderSubmit} className="space-y-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-sky-800">
                <Users className="h-4 w-4" />
                <span>TEAM LEADER ACCESS</span>
              </div>
              <h2 className="mt-2 text-xl font-bold text-stone-950">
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
                className="min-h-[44px] w-full rounded-lg border border-amber-300 bg-white px-3.5 py-2.5 text-sm font-medium text-stone-900 focus:border-sky-600 focus:outline-none"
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
                className="min-h-[44px] w-full rounded-lg border border-amber-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-900 placeholder:text-stone-400 focus:border-sky-600 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="min-h-[44px] w-full rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-sky-700 whitespace-nowrap"
            >
              {isHi ? 'Team Leader Login करें' : 'Login as Team Leader'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
