import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface AssistRequestBody {
  lang?: unknown;
  mode?: unknown;
  prompt?: unknown;
  leaderName?: unknown;
  stageSummary?: unknown;
  prospect?: {
    name?: unknown;
    phone?: unknown;
    stage?: unknown;
    zone?: unknown;
    note?: unknown;
  };
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use((_req: Request, res: Response, next) => {
    res.setHeader('Cache-Control', 'no-cache');
    next();
  });
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/gemini/status', (_req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const configured = Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
    res.json({
      connected: configured,
      model: MODEL_NAME,
    });
  });

  app.post('/api/gemini/assist', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured yet. Please set GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = (req.body || {}) as AssistRequestBody;
    const lang = body.lang === 'en' ? 'en' : 'hi';
    const modeRaw = sanitizeText(body.mode, 40);
    const allowedModes = new Set([
      'chat',
      'followup_script',
      'funnel_review',
      'training_plan',
    ]);
    const mode = allowedModes.has(modeRaw) ? modeRaw : 'chat';

    const userPrompt = sanitizeText(body.prompt, 2000);
    const leaderName = sanitizeText(body.leaderName, 100);
    const stageSummary = sanitizeText(body.stageSummary, 1000);

    const pName = sanitizeText(body.prospect?.name, 120);
    const pStage = sanitizeText(body.prospect?.stage, 60);
    const pZone = sanitizeText(body.prospect?.zone, 40);
    const pNote = sanitizeText(body.prospect?.note, 400);

    if (!userPrompt && mode === 'chat') {
      res.status(400).json({
        error:
          lang === 'hi'
            ? 'कृपया Gemini से पूछने के लिए कोई प्रश्न लिखें।'
            : 'Please enter a prompt for Gemini.',
      });
      return;
    }

    const languageRule =
      lang === 'hi'
        ? 'Respond in clear, natural Hindi (using simple Hinglish terms like Name List, Connectup, Info, Detail, Plan Line, Complete Plan, Signup, Training where helpful). Keep the response practical, concise, and actionable.'
        : 'Respond in clear, concise, practical English.';

    const systemInstruction = [
      'You are the PUKHRA Team Coach powered by Gemini.',
      'You help team leaders manage their 100-Day Challenge, 100 Name List, Connectup calls, Normal Info vs Positive Info follow-ups, and the 6-stage funnel (Info -> Detail -> Plan Line -> Complete Plan -> Signup -> Training).',
      languageRule,
      'Do not use markdown tables. Use short headings or numbered points so leaders can read it fast on mobile.',
    ].join(' ');

    const contextParts: string[] = [];
    if (leaderName) contextParts.push(`Active Leader: ${leaderName}`);
    if (stageSummary) contextParts.push(`Team Funnel Summary: ${stageSummary}`);
    if (pName || pStage || pNote) {
      contextParts.push(
        `Partner Context -> Name: ${pName || 'Partner'}, Stage: ${pStage || 'Name List'}, Connectup: ${pZone || 'Pending'}, Normal Info Note: ${pNote || 'None'}`
      );
    }

    let taskPrompt = userPrompt;
    if (mode === 'followup_script' && !taskPrompt) {
      taskPrompt =
        lang === 'hi'
          ? 'इस पार्टनर के लिए 1 छोटा कॉल / WhatsApp मैसेज स्क्रिप्ट और अगला कदम बताएं ताकि वे अगले चरण में जा सकें।'
          : 'Write a short, polite call/WhatsApp script and next follow-up step to help move this partner to the next stage.';
    } else if (mode === 'funnel_review' && !taskPrompt) {
      taskPrompt =
        lang === 'hi'
          ? 'इस लीडर की Name List और 6-चरण फ़नल का विश्लेषण करें और आज के लिए 3 मुख्य प्राथमिकताएं बताएं।'
          : 'Review this leader’s Name List and 6-stage funnel and suggest 3 top priorities for today.';
    } else if (mode === 'training_plan' && !taskPrompt) {
      taskPrompt =
        lang === 'hi'
          ? 'नए Signup और Training पार्टनर्स को 20-दिन की किताब/वीडियो और SOP जल्दी पूरा कराने के लिए व्यावहारिक टिप्स दें।'
          : 'Give practical coaching tips to help Signup and Training partners complete their 20-day checklist and SOP smoothly.';
    }

    const fullContents =
      contextParts.length > 0
        ? `${contextParts.join('\n')}\n\nRequest: ${taskPrompt}`
        : taskPrompt;

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: fullContents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const text = (response.text || '').trim();
      if (!text) {
        res.status(502).json({
          error:
            lang === 'hi'
              ? 'Gemini से उत्तर प्राप्त नहीं हुआ। कृपया पुनः प्रयास करें।'
              : 'Gemini returned an empty response. Please try again.',
        });
        return;
      }

      res.json({
        reply: text,
        model: MODEL_NAME,
      });
    } catch (err: unknown) {
      const errObj = err as { status?: number; message?: string };
      const status = typeof errObj?.status === 'number' ? errObj.status : 500;
      const rawMessage =
        err instanceof Error ? err.message : 'Gemini request failed';

      if (status === 400 || status === 403 || /API_KEY/i.test(rawMessage)) {
        res.status(status === 403 ? 403 : 400).json({
          error:
            'Gemini API key error. Please check your GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error:
            'Gemini rate limit reached. Please wait a moment or check your quota in Settings > Secrets.',
        });
        return;
      }

      res.status(500).json({
        error: rawMessage,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: { server: httpServer },
        allowedHosts: true,
        hmr: disableHmr ? false : { server: httpServer },
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        cacheControl: false,
        setHeaders: (res: Response) => {
          res.setHeader('Cache-Control', 'no-cache');
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`PUKHRA Team server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
