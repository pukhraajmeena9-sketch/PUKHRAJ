import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Users,
  LogIn,
  LogOut,
  CheckCircle2,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import { EmailApprovalStatus, Lang, SubMasterAccount } from '../types/app';
import { CountdownHero } from './CountdownHero';

interface HomePageProps {
  lang: Lang;
  challengeStartDate: string;
  leaders: string[];
  activeLeader: string;
  isCloudSignedIn?: boolean;
  userEmail?: string | null;
  workspaceId?: string | null;
  isLoggingIn?: boolean;
  emailApprovalStatus?: EmailApprovalStatus | 'none';
  isMasterEmailAdmin?: boolean;
  pendingApprovalCount?: number;
  subMasters?: SubMasterAccount[];
  activeChildMaster?: {
    id: string;
    name: string;
    childPin: string;
    isEmailIsolated: boolean;
  } | null;
  onMasterLogin: (pin: string, selectedChildMasterId?: string) => void;
  onLeaderLogin: (leader: string, pin: string) => void;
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
  workspaceId,
  isLoggingIn,
  emailApprovalStatus = 'none',
  isMasterEmailAdmin = false,
  pendingApprovalCount = 0,
  subMasters = [],
  activeChildMaster = null,
  onMasterLogin,
  onLeaderLogin,
  onFirebaseSignIn,
  onGoogleLogout,
}) => {
  const isHi = lang === 'hi';
  const isPendingApproval = Boolean(
    isCloudSignedIn && emailApprovalStatus === 'pending'
  );
  const isRejectedApproval = Boolean(
    isCloudSignedIn && emailApprovalStatus === 'rejected'
  );
  const isApprovedCloudUser = Boolean(
    isCloudSignedIn && emailApprovalStatus === 'approved'
  );
  const [pin, setPin] = useState('');
  const [selectedMasterScope, setSelectedMasterScope] = useState<string>(
    activeChildMaster ? activeChildMaster.id : '__parent__'
  );
  const [selectedLeader, setSelectedLeader] = useState(
    leaders.includes(activeLeader) ? activeLeader : leaders[0] || ''
  );
  const [leaderPin, setLeaderPin] = useState('');

  const switchableChildMasters = subMasters.filter(
    (s) => s.status === 'active' && !s.designatedEmail
  );

  useEffect(() => {
    if (activeChildMaster) {
      setSelectedMasterScope(activeChildMaster.id);
    } else if (
      selectedMasterScope !== '__parent__' &&
      !switchableChildMasters.some((s) => s.id === selectedMasterScope)
    ) {
      setSelectedMasterScope('__parent__');
    }
  }, [activeChildMaster, switchableChildMasters, selectedMasterScope]);

  useEffect(() => {
    setSelectedLeader((prev) => {
      if (prev && leaders.includes(prev)) return prev;
      if (activeLeader && leaders.includes(activeLeader)) return activeLeader;
      return leaders[0] || '';
    });
  }, [leaders, activeLeader]);

  const handleMasterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeChildMaster?.isEmailIsolated) {
      onMasterLogin(pin, activeChildMaster.id);
    } else {
      onMasterLogin(
        pin,
        selectedMasterScope !== '__parent__' ? selectedMasterScope : undefined
      );
    }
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

      {/* Verified Google Account & Approval Status Banner */}
      {onFirebaseSignIn && (
        <div
          className={`flex flex-col justify-between gap-3 rounded-xl border px-5 py-3.5 shadow-sm sm:flex-row sm:items-center ${
            isApprovedCloudUser
              ? 'border-emerald-300 bg-[#fffdf2]'
              : isRejectedApproval
                ? 'border-rose-300 bg-rose-50'
                : 'border-amber-400 bg-amber-50'
          }`}
        >
          <div className="flex items-center gap-3">
            {isApprovedCloudUser ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />
            ) : isRejectedApproval ? (
              <ShieldAlert className="h-5 w-5 shrink-0 text-rose-700" />
            ) : isPendingApproval ? (
              <Clock className="h-5 w-5 shrink-0 text-amber-800" />
            ) : (
              <LogIn className="h-5 w-5 shrink-0 text-amber-800" />
            )}
            <div>
              <h2 className="text-sm font-bold text-stone-900">
                {isApprovedCloudUser
                  ? activeChildMaster
                    ? isHi
                      ? `सत्यापित Google खाता: ${userEmail || ''} · Child Master (${activeChildMaster.name})`
                      : `Verified Google Account: ${userEmail || ''} · Child Master (${activeChildMaster.name})`
                    : isHi
                      ? `सत्यापित व स्वीकृत Google खाता: ${userEmail || ''}`
                      : `Verified & Approved Account: ${userEmail || ''}`
                  : isRejectedApproval
                    ? isHi
                      ? `ईमेल स्वीकृत नहीं है: ${userEmail || ''}`
                      : `Access Not Approved: ${userEmail || ''}`
                    : isPendingApproval
                      ? isHi
                        ? `Master Leader स्वीकृति लंबित: ${userEmail || ''}`
                        : `Pending Master Leader Approval: ${userEmail || ''}`
                      : isHi
                        ? 'सुरक्षित क्लाउड सिंक के लिए Google Sign-In आवश्यक है'
                        : 'Sign in with Verified Google Account for Isolated Cloud Sync'}
              </h2>
              <p className="text-xs text-stone-600">
                {isApprovedCloudUser
                  ? activeChildMaster
                    ? isHi
                      ? `यह पूरी तरह अलग Child Master वर्कस्पेस है (${workspaceId ? workspaceId.slice(0, 12) : ''}) — पैरेंट एडमिन से कोई डेटा साझा नहीं होता।`
                      : `Strictly siloed Child Master workspace (${workspaceId ? workspaceId.slice(0, 12) : ''}) with zero cross-access to Parent Admin data.`
                    : isHi
                      ? `आपका अलग व्यक्तिगत क्लाउड वर्कस्पेस सक्रिय है${workspaceId ? ` (${workspaceId.slice(0, 8)}…)` : ''}। आपका डेटा पूरी तरह सुरक्षित और पृथक है।`
                      : `Your isolated cloud workspace is active${workspaceId ? ` (${workspaceId.slice(0, 8)}…)` : ''}. Your data is strictly scoped to your account.`
                  : isRejectedApproval
                    ? isHi
                      ? 'Master Leader ने इस ईमेल के लिए क्लाउड एक्सेस बंद किया है। Firestore सिंक पूर्णतः प्रतिबंधित है।'
                      : 'Master Leader has not authorized this email. Firestore sync is strictly blocked.'
                    : isPendingApproval
                      ? isHi
                        ? 'आपका अनुरोध Pending Dashboard में भेज दिया गया है। Master Leader द्वारा आपके ईमेल को स्वीकृत किए बिना Firestore सिंक चालू नहीं होगा।'
                        : 'Your account landed in Pending state. Firestore cloud sync is strictly disabled until Master Leader manually approves your email.'
                      : isHi
                        ? 'नए Google ईमेल पहले Pending अवस्था में जाते हैं — Master Leader की स्वीकृति के बाद ही क्लाउड सिंक शुरू होगा।'
                        : 'New Google accounts land in Pending state until Master Leader approves them for Firestore sync.'}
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

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Master / Child Master Login Card */}
        <form
          onSubmit={handleMasterSubmit}
          className="flex flex-col justify-between rounded-xl border border-amber-300 bg-[#fffdf2] p-6 shadow-sm"
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-amber-800">
                <ShieldCheck className="h-4 w-4" />
                <span>
                  {activeChildMaster?.isEmailIsolated
                    ? 'CHILD MASTER ACCESS'
                    : 'MASTER ADMIN ACCESS'}
                </span>
              </div>
              {isMasterEmailAdmin && pendingApprovalCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded border border-amber-400 bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-950">
                  <Clock className="h-3 w-3" />
                  {isHi
                    ? `${pendingApprovalCount} ईमेल स्वीकृति लंबित`
                    : `${pendingApprovalCount} Pending Approval${pendingApprovalCount > 1 ? 's' : ''}`}
                </span>
              )}
            </div>
            <h2 className="mt-2 text-xl font-bold text-stone-950">
              {activeChildMaster?.isEmailIsolated
                ? `Child Master Login — ${activeChildMaster.name}`
                : isHi
                  ? 'Master Login (मास्टर लॉगिन)'
                  : 'Master Login'}
            </h2>
            {!activeChildMaster?.isEmailIsolated && (
              <p className="mt-1 text-xs text-stone-600">
                {isHi
                  ? 'मास्टर पोर्टल में लंबित ईमेल स्वीकृति डैशबोर्ड और टीम नियंत्रण उपलब्ध हैं।'
                  : 'Includes Pending Email Approval dashboard & Master team controls.'}
              </p>
            )}

            {!activeChildMaster?.isEmailIsolated &&
              switchableChildMasters.length > 0 && (
                <div className="mt-4">
                  <select
                    value={selectedMasterScope}
                    onChange={(e) => setSelectedMasterScope(e.target.value)}
                    aria-label="Select Master Account"
                    className="min-h-[44px] w-full rounded-lg border border-amber-300 bg-white px-3.5 py-2.5 text-sm font-medium text-stone-900 focus:border-amber-600 focus:outline-none"
                  >
                    <option value="__parent__">
                      {isHi
                        ? 'Parent Master Admin (मुख्य वर्कस्पेस)'
                        : 'Parent Master Admin (Main Workspace)'}
                    </option>
                    {switchableChildMasters.map((child) => (
                      <option key={child.id} value={child.id}>
                        {isHi
                          ? `Child Master: ${child.name} (अलग वर्कस्पेस)`
                          : `Child Master: ${child.name} (Isolated)`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

            <div className="mt-3">
              <input
                type="password"
                inputMode="numeric"
                maxLength={20}
                autoComplete="off"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder={
                  activeChildMaster?.isEmailIsolated ||
                  selectedMasterScope !== '__parent__'
                    ? isHi
                      ? 'Child Master PIN दर्ज करें'
                      : 'Enter Child Master PIN'
                    : isHi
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
            {activeChildMaster?.isEmailIsolated ||
            selectedMasterScope !== '__parent__'
              ? isHi
                ? 'Child Master वर्कस्पेस खोलें'
                : 'Open Child Master Workspace'
              : isHi
                ? 'Master Dashboard खोलें'
                : 'Open Master Dashboard'}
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
                disabled={leaders.length === 0}
                aria-label="Select Team Leader"
                className="min-h-[44px] w-full rounded-lg border border-amber-300 bg-white px-3.5 py-2.5 text-sm font-medium text-stone-900 focus:border-sky-600 focus:outline-none disabled:bg-amber-50 disabled:text-stone-500"
              >
                {leaders.length === 0 ? (
                  <option value="">
                    {isHi
                      ? 'पहले Master Dashboard से लीडर जोड़ें'
                      : 'Add a leader from Master Dashboard first'}
                  </option>
                ) : (
                  leaders.map((leader) => (
                    <option key={leader} value={leader}>
                      {leader}
                    </option>
                  ))
                )}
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
              disabled={!selectedLeader}
              className="min-h-[44px] w-full rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
            >
              {isHi ? 'Team Leader Login करें' : 'Login as Team Leader'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
