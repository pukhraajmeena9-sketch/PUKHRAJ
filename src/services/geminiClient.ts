import { Lang, Prospect } from '../types/app';

export type GeminiAssistMode =
  | 'chat'
  | 'followup_script'
  | 'funnel_review'
  | 'training_plan';

export interface GeminiAssistPayload {
  lang: Lang;
  mode: GeminiAssistMode;
  prompt?: string;
  leaderName?: string;
  stageSummary?: string;
  prospect?: Pick<Prospect, 'name' | 'phone' | 'stage' | 'zone' | 'note'>;
}

export async function requestGeminiAssist(
  payload: GeminiAssistPayload
): Promise<{ reply: string; model: string }> {
  const res = await fetch('/api/gemini/assist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as {
    reply?: string;
    model?: string;
    error?: string;
  };

  if (!res.ok || !data.reply) {
    throw new Error(
      data.error || `Gemini request failed (${res.status})`
    );
  }

  return {
    reply: data.reply,
    model: data.model || 'gemini-4-hydrogen',
  };
}
