/**
 * lib/ocrSpace.js — Wave 48 OCR fix
 * Primary: OCR.space (OCR_SPACE_API_KEY or demo key)
 * Fallback: Gemini vision OCR (GEMINI_API_KEY) on 429 / hard fail
 *
 * Same export: ocrImageBuffer(buf, mime, lang) → { ok, text, engine, error }
 */
const OCR_SPACE_URL = 'https://api.ocr.space/parse/image';
const DEMO_KEY = 'K87899142388957'; // public demo — rate limited (429 common)

function toBuffer(imageBuf) {
  if (Buffer.isBuffer(imageBuf)) return imageBuf;
  if (imageBuf instanceof ArrayBuffer) return Buffer.from(imageBuf);
  if (ArrayBuffer.isView(imageBuf)) {
    return Buffer.from(imageBuf.buffer, imageBuf.byteOffset, imageBuf.byteLength);
  }
  try {
    return Buffer.from(imageBuf);
  } catch (_) {
    return null;
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function ocrSpaceOnce(buf, mime, lang, key) {
  const m = String(mime || 'image/jpeg').split(';')[0] || 'image/jpeg';
  const b64 = 'data:' + m + ';base64,' + buf.toString('base64');
  const body = new URLSearchParams();
  body.set('apikey', key);
  body.set('base64Image', b64);
  body.set('language', lang || 'eng');
  body.set('isOverlayRequired', 'false');
  body.set('OCREngine', '2');
  body.set('scale', 'true');
  body.set('detectOrientation', 'true');

  const res = await fetch(OCR_SPACE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(45000),
  });

  const json = await res.json().catch(() => ({}));
  if (res.status === 429) {
    return { ok: false, error: 'HTTP 429', status: 429, rateLimited: true };
  }
  if (!res.ok || json?.IsErroredOnProcessing) {
    const err =
      (Array.isArray(json?.ErrorMessage)
        ? json.ErrorMessage.join(' ')
        : json?.ErrorMessage) ||
      json?.ErrorMessage ||
      'HTTP ' + res.status;
    const msg = String(err).slice(0, 200);
    const rateLimited = /429|limit|unable to process|not enough|quota/i.test(msg);
    return { ok: false, error: msg, status: res.status, rateLimited };
  }
  const text = String(json?.ParsedResults?.[0]?.ParsedText || '').trim();
  if (!text) return { ok: false, error: 'No text found in image', status: 200 };
  return { ok: true, text: text.slice(0, 3500), engine: 'ocr.space' };
}

/** Gemini vision as OCR fallback */
async function ocrGemini(buf, mime) {
  const key = String(process.env.GEMINI_API_KEY || '').trim();
  if (!key) return { ok: false, error: 'GEMINI_API_KEY missing' };

  const m = String(mime || 'image/jpeg').split(';')[0] || 'image/jpeg';
  const b64 = buf.toString('base64');
  // Prefer flash for cost/speed; fall through models if needed
  const models = [
    'gemini-2.0-flash',
    'gemini-1.5-flash',
    'gemini-1.5-flash-latest',
  ];

  let lastErr = 'Gemini OCR failed';
  for (const model of models) {
    try {
      const url =
        'https://generativelanguage.googleapis.com/v1beta/models/' +
        model +
        ':generateContent?key=' +
        encodeURIComponent(key);
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text:
                    'Extract ALL readable text from this image (OCR). ' +
                    'Preserve line breaks. Output only the text, no commentary.',
                },
                { inline_data: { mime_type: m, data: b64 } },
              ],
            },
          ],
          generationConfig: { temperature: 0.1, maxOutputTokens: 2048 },
        }),
        signal: AbortSignal.timeout(60000),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        lastErr =
          json?.error?.message ||
          'Gemini HTTP ' + res.status + ' (' + model + ')';
        if (res.status === 404 || res.status === 400) continue;
        return { ok: false, error: String(lastErr).slice(0, 200) };
      }
      const text = String(
        json?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') ||
          ''
      ).trim();
      if (!text) {
        lastErr = 'No text found in image (Gemini)';
        continue;
      }
      return {
        ok: true,
        text: text.slice(0, 3500),
        engine: 'gemini:' + model,
      };
    } catch (e) {
      lastErr = String(e?.message || e).slice(0, 200);
    }
  }
  return { ok: false, error: lastErr };
}

/**
 * @param {Buffer|ArrayBuffer|Uint8Array} imageBuf
 * @param {string} [mime]
 * @param {string} [lang] OCR.space lang code (eng default)
 */
export async function ocrImageBuffer(imageBuf, mime, lang) {
  const buf = toBuffer(imageBuf);
  if (!buf || buf.length < 64) {
    return { ok: false, error: 'Image too small or invalid' };
  }
  // OCR.space free: ~1MB practical limit; still try Gemini if over
  const oversizeForSpace = buf.length > 1024 * 1024;

  const key = String(process.env.OCR_SPACE_API_KEY || DEMO_KEY).trim();
  const usingDemo = !process.env.OCR_SPACE_API_KEY;

  // 1) OCR.space (skip if clearly oversize for free tier)
  if (!oversizeForSpace) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await ocrSpaceOnce(buf, mime, lang, key);
        if (r.ok) return r;
        // 429 / rate limit → break to Gemini
        if (r.rateLimited || r.status === 429 || /429/i.test(r.error || '')) {
          if (attempt === 0) {
            await sleep(1200);
            continue;
          }
          break;
        }
        // empty text — try Gemini
        if (/no text found/i.test(r.error || '')) break;
        // other errors — one retry then Gemini
        if (attempt === 0) {
          await sleep(400);
          continue;
        }
        break;
      } catch (e) {
        if (attempt === 0) {
          await sleep(400);
          continue;
        }
      }
    }
  }

  // 2) Gemini fallback
  const g = await ocrGemini(buf, mime);
  if (g.ok) return g;

  // 3) Final error
  const hint = usingDemo
    ? ' Demo OCR.space key rate-limited. Set OCR_SPACE_API_KEY (free at ocr.space) or ensure GEMINI_API_KEY.'
    : '';
  return {
    ok: false,
    error:
      (g.error || 'OCR failed') +
      (oversizeForSpace ? ' (image >1MB for OCR.space free)' : '') +
      hint,
  };
}

export default { ocrImageBuffer };
