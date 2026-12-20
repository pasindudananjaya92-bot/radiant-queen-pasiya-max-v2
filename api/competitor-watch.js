/**
 * Radiant Queen · Competitor Watch
 * Route: GET|POST /api/competitor-watch
 * Auth: Authorization: Bearer <CRON_SECRET>  OR  ?secret=<CRON_SECRET>
 *
 * No @google/genai dependency — uses Gemini REST (GEMINI_API_KEY).
 * GitHub Actions: .github/workflows/competitor-watch.yml
 */
const BOT_TOKEN = process.env.BOT_TOKEN || '';
const ADMIN_ID = String(process.env.ADMIN_ID || '').trim();
const GEMINI_KEY = process.env.GEMINI_API_KEY || '';
const CRON_SECRET = process.env.CRON_SECRET || '';

const MODELS = [
  'gemini-2.0-flash',
  'gemini-1.5-flash',
  'gemini-1.5-flash-latest',
  'gemini-2.5-flash',
];

function authorized(req) {
  if (!CRON_SECRET) return false;
  const auth = req.headers.authorization || '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const q =
    (req.query && (req.query.secret || req.query.cron_secret)) ||
    '';
  return bearer === CRON_SECRET || String(q) === CRON_SECRET;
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

  let lastErr = 'Gemini failed';
  for (const model of MODELS) {
    try {
      const url =
        'https://generativelanguage.googleapis.com/v1beta/models/' +
        model +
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
        lastErr = json?.error?.message || 'Gemini HTTP ' + res.status + ' (' + model + ')';
        if (res.status === 404 || res.status === 400) continue;
        continue;
      }
      const text = String(
        json?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || ''
      ).trim();
      if (text) return text;
      lastErr = 'Empty Gemini response (' + model + ')';
    } catch (e) {
      lastErr = String(e?.message || e);
    }
  }
  throw new Error(lastErr);
}

async function sendTelegram(text) {
  if (!BOT_TOKEN || !ADMIN_ID) throw new Error('BOT_TOKEN or ADMIN_ID missing');
  let rest =
    'RADIANT QUEEN · COMPETITOR WATCH\nStrideClub weekly brief\n\n' + text;
  while (rest.length > 0) {
    const chunk = rest.slice(0, 3500);
    rest = rest.slice(3500);
    const r = await fetch('https://api.telegram.org/bot' + BOT_TOKEN + '/sendMessage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: ADMIN_ID, text: chunk }),
    });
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
    const report = await generateReport();
    await sendTelegram(report);
    return res.status(200).json({
      ok: true,
      service: 'radiant-queen-competitor-watch',
      sentTo: ADMIN_ID,
      chars: report.length,
    });
  } catch (err) {
    console.error('competitor-watch', err);
    return res.status(500).json({
      ok: false,
      error: String(err?.message || err).slice(0, 200),
    });
  }
}
