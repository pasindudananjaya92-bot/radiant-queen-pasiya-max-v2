/**
 * Radiant Queen · Competitor Watch (Gemini model fix · Dec 2026)
 * GET|POST /api/competitor-watch
 * Auth: Bearer CRON_SECRET  OR  ?secret=
 *
 * Models (Dec 2026): prefer 3.x flash / flash-lite; env GEMINI_MODEL overrides.
 */
const BOT_TOKEN = process.env.BOT_TOKEN || '';
const ADMIN_ID = String(process.env.ADMIN_ID || '').trim();
const GEMINI_KEY = process.env.GEMINI_API_KEY || '';
const CRON_SECRET = process.env.CRON_SECRET || '';

/** Prefer stable free-tier friendly IDs (Dec 2026) */
const MODELS = [
  process.env.GEMINI_MODEL,
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.7-flash',
  'gemini-2.5-flash-lite',
  'gemini-flash-latest',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
].filter(Boolean);

function authorized(req) {
  if (!CRON_SECRET) return false;
  const auth = req.headers.authorization || '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const q =
    (req.query && (req.query.secret || req.query.cron_secret)) || '';
  return bearer === CRON_SECRET || String(q) === CRON_SECRET;
}

async function listGeminiModels() {
  const url =
    'https://generativelanguage.googleapis.com/v1beta/models?key=' +
    encodeURIComponent(GEMINI_KEY);
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return [];
  const models = json?.models || [];
  const ids = [];
  for (const m of models) {
    const name = String(m.name || '').replace(/^models\//, '');
    const methods = m.supportedGenerationMethods || m.supported_actions || [];
    const ok =
      methods.includes('generateContent') ||
      methods.includes('GenerateContent') ||
      !methods.length;
    if (ok && /flash|lite|gemini/i.test(name) && !/embed|tts|image|audio/i.test(name)) {
      ids.push(name);
    }
  }
  // Prefer shorter / flash-lite names first
  ids.sort((a, b) => {
    const score = (x) =>
      (/flash-lite/i.test(x) ? 0 : /flash/i.test(x) ? 1 : 2) * 10 + x.length / 100;
    return score(a) - score(b);
  });
  return ids.slice(0, 12);
}

async function generateWithModel(model, prompt) {
  const url =
    'https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(model) +
    ':generateContent?key=' +
    encodeURIComponent(GEMINI_KEY);
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: 1200 },
    }),
    signal: AbortSignal.timeout(60000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json?.error?.message || 'HTTP ' + res.status;
    const err = new Error(String(msg).slice(0, 220));
    err.status = res.status;
    err.model = model;
    throw err;
  }
  const text = String(
    json?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || ''
  ).trim();
  if (!text) {
    const err = new Error('Empty response from ' + model);
    err.model = model;
    throw err;
  }
  return text;
}

async function generateReport() {
  if (!GEMINI_KEY) throw new Error('GEMINI_API_KEY missing');

  const prompt = `You are a product strategist for STRIDECLUB (AI running club platform by Radiant Queen / Pasiya Max).

Write a concise weekly COMPETITOR POSITIONING brief (max 400 words) comparing:
1) Strava
2) Nike Run Club
3) Adidas Running

Focus on: community, free tier limits, AI coaching, events, Sri Lanka / emerging markets angle.
End with 5 concrete feature ideas StrideClub can ship on free infrastructure (Vercel/Supabase/Gemini free).

Plain text. No markdown tables. Brand name in output: StrideClub and Radiant Queen only — never invent another bot brand.`;

  const tried = [];
  let lastErr = 'Gemini failed';

  async function tryList(models) {
    for (const model of models) {
      if (!model || tried.includes(model)) continue;
      tried.push(model);
      try {
        const text = await generateWithModel(model, prompt);
        return { text, model };
      } catch (e) {
        lastErr = (e.model || model) + ': ' + String(e.message || e);
        console.error('competitor-watch model fail', lastErr);
      }
    }
    return null;
  }

  let hit = await tryList(MODELS);
  if (!hit) {
    // Discover live models from API
    try {
      const live = await listGeminiModels();
      console.log('competitor-watch listModels', live.slice(0, 8).join(', '));
      hit = await tryList(live);
    } catch (e) {
      lastErr = 'listModels: ' + String(e.message || e);
    }
  }

  if (!hit) {
    throw new Error(
      'No working Gemini model. Tried: ' +
        tried.join(', ') +
        '. Last: ' +
        lastErr
    );
  }
  return hit;
}

async function sendTelegram(text) {
  if (!BOT_TOKEN || !ADMIN_ID) throw new Error('BOT_TOKEN or ADMIN_ID missing');
  let rest =
    'RADIANT QUEEN · COMPETITOR WATCH\nStrideClub weekly brief\n\n' + text;
  while (rest.length > 0) {
    const chunk = rest.slice(0, 3500);
    rest = rest.slice(3500);
    const r = await fetch(
      'https://api.telegram.org/bot' + BOT_TOKEN + '/sendMessage',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: ADMIN_ID, text: chunk }),
      }
    );
    const j = await r.json().catch(() => ({}));
    if (!j.ok) throw new Error(j.description || 'Telegram send failed');
  }
}

export default async function handler(req, res) {
  try {
    if (req.method !== 'GET' && req.method !== 'POST') {
      return res.status(405).json({ ok: false, error: 'Method not allowed' });
    }
    if (!authorized(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized — set CRON_SECRET' });
    }
    const { text, model } = await generateReport();
    await sendTelegram(text);
    return res.status(200).json({
      ok: true,
      service: 'radiant-queen-competitor-watch',
      model,
      sentTo: ADMIN_ID,
      chars: text.length,
    });
  } catch (err) {
    console.error('competitor-watch', err);
    return res.status(500).json({
      ok: false,
      error: String(err?.message || err).slice(0, 280),
    });
  }
}
