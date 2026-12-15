import React, { useEffect, useState } from 'react';
import { Sparkles, Send, X, Copy, Check, Loader2 } from 'lucide-react';
import { Lang, Prospect } from '../types/app';
import { FUNNEL_STAGES } from '../data/constants';
import {
  GeminiAssistMode,
  requestGeminiAssist,
} from '../services/geminiClient';

interface GeminiAssistantModalProps {
  isOpen: boolean;
  lang: Lang;
  activeLeader: string;
  prospects: Prospect[];
  targetProspect?: Prospect | null;
  onClose: () => void;
}

export const GeminiAssistantModal: React.FC<GeminiAssistantModalProps> = ({
  isOpen,
  lang,
  activeLeader,
  prospects,
  targetProspect,
  onClose,
}) => {
  const isHi = lang === 'hi';
  const [prompt, setPrompt] = useState('');
  const [reply, setReply] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const leaderProspects = prospects.filter((p) => p.leader === activeLeader);
  const stageSummary = FUNNEL_STAGES.map(
    (st) =>
      `${st}: ${leaderProspects.filter((p) => p.stage === st).length}`
  ).join(', ');

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setCopied(false);
    if (targetProspect) {
      setPrompt(
        isHi
          ? `${targetProspect.name || 'इस पार्टनर'} (${targetProspect.stage}) से Connectup कॉल / WhatsApp पर क्या बात करें?`
          : `What should I say on a Connectup call or WhatsApp to ${targetProspect.name || 'this partner'} (${targetProspect.stage})?`
      );
      setReply('');
    }
  }, [isOpen, targetProspect, isHi]);

  if (!isOpen) return null;

  const runAssist = async (mode: GeminiAssistMode, customPrompt?: string) => {
    setIsLoading(true);
    setErrorMsg('');
    setCopied(false);
    try {
      const res = await requestGeminiAssist({
        lang,
        mode,
        prompt: customPrompt,
        leaderName: activeLeader,
        stageSummary,
        prospect: targetProspect
          ? {
              name: targetProspect.name,
              phone: targetProspect.phone,
              stage: targetProspect.stage,
              zone: targetProspect.zone,
              note: targetProspect.note,
            }
          : undefined,
      });
      setReply(res.reply);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to connect to Gemini'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = prompt.trim();
    if (!q) return;
    void runAssist(targetProspect ? 'followup_script' : 'chat', q);
  };

  const handleCopy = async () => {
    if (!reply) return;
    try {
      await navigator.clipboard.writeText(reply);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gemini-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-sky-300 bg-[#fffdf2] text-stone-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-amber-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-sky-700" />
            <div>
              <h3
                id="gemini-modal-title"
                className="text-lg font-bold text-stone-950"
              >
                {isHi ? 'Gemini AI कोच' : 'Gemini AI Coach'}
              </h3>
              <p className="text-xs text-stone-600">
                {activeLeader} ·{' '}
                {targetProspect
                  ? `${targetProspect.name || 'Partner'} (${targetProspect.stage})`
                  : isHi
                    ? '100 Name List और फ़नल सहायता'
                    : '100 Name List & Funnel Assistant'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Gemini AI"
            className="rounded-lg p-1.5 text-stone-500 hover:bg-yellow-100 hover:text-stone-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {/* Quick Actions */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => void runAssist('funnel_review')}
              className="min-h-[36px] rounded-lg border border-sky-300 bg-sky-100 px-3 py-1.5 text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-200 disabled:opacity-50"
            >
              {isHi ? 'आज की प्राथमिकताएँ (Funnel)' : "Today's Funnel Plan"}
            </button>
            <button
              type="button"
              disabled={isLoading}
              onClick={() => void runAssist('followup_script')}
              className="min-h-[36px] rounded-lg border border-amber-300 bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-200 disabled:opacity-50"
            >
              {isHi
                ? 'Connectup कॉल / WhatsApp स्क्रिप्ट'
                : 'Connectup Call / WhatsApp Script'}
            </button>
            <button
              type="button"
              disabled={isLoading}
              onClick={() => void runAssist('training_plan')}
              className="min-h-[36px] rounded-lg border border-emerald-300 bg-emerald-100 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-200 disabled:opacity-50"
            >
              {isHi ? 'Training व SOP गाइड' : 'Training & SOP Tips'}
            </button>
          </div>

          {/* Prompt Input */}
          <form onSubmit={handleSubmit} className="space-y-3">
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                isHi
                  ? 'Gemini से पूछें (उदा. Info से Detail में ले जाने के लिए कैसे बात करें?)...'
                  : 'Ask Gemini anything (e.g., How to invite a partner from Info to Detail?)...'
              }
              className="w-full rounded-lg border border-amber-300 bg-white p-3 text-sm text-stone-900 placeholder:text-stone-400 focus:border-sky-600 focus:outline-none"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isLoading || !prompt.trim()}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-sky-500 disabled:opacity-50"
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                <span>
                  {isLoading
                    ? isHi
                      ? 'सोच रहा है...'
                      : 'Thinking...'
                    : isHi
                      ? 'Gemini से पूछें'
                      : 'Ask Gemini'}
                </span>
              </button>
            </div>
          </form>

          {errorMsg && (
            <div className="rounded-lg border border-rose-300 bg-rose-100 px-4 py-3 text-xs font-medium text-rose-800">
              {errorMsg}
            </div>
          )}

          {reply && (
            <div className="rounded-lg border border-amber-200 bg-yellow-50 p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold tracking-wider text-sky-800">
                  GEMINI RESPONSE
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1 rounded border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-stone-800 hover:bg-yellow-100"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copied ? (isHi ? 'कॉपी हुआ' : 'Copied') : isHi ? 'कॉपी' : 'Copy'}</span>
                </button>
              </div>
              <div className="whitespace-pre-wrap text-sm leading-relaxed text-stone-900">
                {reply}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
