/**
 * Wave 47D — multi-founder WhatsApp bridge
 * Env (any one works):
 *   WHATSAPP_FOUNDER_PHONE=94707751710,94759570743
 *   WHATSAPP_FOUNDER_PHONES=...
 *   ALLOWED_NUMBERS=...
 * Digits only, country code, no +, no spaces. LK mobile: 07XXXXXXXX → 947XXXXXXXX
 */
import crypto from 'crypto';

const GRAPH = 'https://graph.facebook.com/v21.0';

/** Dedup inbound WhatsApp message ids (Meta sometimes retries). */
const processedWaIds = new Map();
const WA_DEDUP_TTL_MS = 10 * 60 * 1000;
function rememberWaId(id) {
  if (!id) return false;
  const now = Date.now();
  for (const [k, ts] of processedWaIds) {
    if (now - ts > WA_DEDUP_TTL_MS) processedWaIds.delete(k);
  }
  if (processedWaIds.has(id)) return true; // already seen
  processedWaIds.set(id, now);
  return false;
}


export const VERSION = '50B-wa';

function digitsOnly(s) {
  return String(s || '').replace(/\D/g, '');
}

/** Normalize LK-style: 07xxxxxxxx → 947xxxxxxxx */
function normalizePhone(s) {
  let n = digitsOnly(s);
  if (n.startsWith('0') && n.length === 10) {
    n = '94' + n.slice(1);
  }
  return n;
}

export function founderPhoneList() {
  const raw =
    process.env.WHATSAPP_FOUNDER_PHONE ||
    process.env.WHATSAPP_FOUNDER_PHONES ||
    process.env.ALLOWED_NUMBERS ||
    process.env.FOUNDER_NUMBER ||
    process.env.OWNER_NUMBER ||
    '';
  return String(raw)
    .split(/[,;\s]+/)
    .map(normalizePhone)
    .filter((x) => x.length >= 9);
}

export function waConfig() {
  return {
    token: String(process.env.WHATSAPP_TOKEN || process.env.WHATSAPP_ACCESS_TOKEN || '').trim(),
    phoneId: String(process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim(),
    verify: String(process.env.WHATSAPP_VERIFY_TOKEN || 'queen_wa_verify').trim(),
    appSecret: String(process.env.WHATSAPP_APP_SECRET || process.env.META_APP_SECRET || '').trim(),
    founderPhones: founderPhoneList(),
  };
}

export function isFounderPhone(from) {
  const list = founderPhoneList();
  const n = normalizePhone(from);
  if (!list.length) {
    console.log('WA DEBUG: no founder phones in env');
    return false;
  }
  const ok = list.some((f) => n === f || n.endsWith(f) || f.endsWith(n));
  console.log('WA DEBUG: founder check from=', n, 'list=', list.join('|'), 'ok=', ok);
  return ok;
}

export function verifyWebhookChallenge(query) {
  const cfg = waConfig();
  const mode = query['hub.mode'];
  const token = query['hub.verify_token'];
  const challenge = query['hub.challenge'];
  if (mode === 'subscribe' && token && token === cfg.verify && challenge) {
    return { ok: true, challenge: String(challenge) };
  }
  return { ok: false };
}

export function verifySignature(rawBody, signatureHeader) {
  const cfg = waConfig();
  if (!cfg.appSecret) return true;
  if (!signatureHeader || !String(signatureHeader).startsWith('sha256=')) return false;
  const expected = signatureHeader.slice(7);
  const hmac = crypto.createHmac('sha256', cfg.appSecret).update(rawBody).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(hmac));
  } catch (_) {
    return false;
  }
}

export async function sendWhatsAppText(to, text) {
  const cfg = waConfig();
  if (!cfg.token || !cfg.phoneId) {
    console.log('WA DEBUG: missing token or phoneId', {
      hasToken: !!cfg.token,
      phoneId: cfg.phoneId,
    });
    return { ok: false, error: 'WHATSAPP_TOKEN or WHATSAPP_PHONE_NUMBER_ID missing' };
  }
  const body = {
    messaging_product: 'whatsapp',
    to: normalizePhone(to),
    type: 'text',
    text: { preview_url: false, body: String(text || '').slice(0, 4096) },
  };
  console.log('SENDING TO GRAPH:', cfg.phoneId, 'to=', body.to, 'len=', body.text.body.length);
  try {
    const res = await fetch(GRAPH + '/' + cfg.phoneId + '/messages', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + cfg.token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const textRes = await res.text();
    console.log('GRAPH STATUS:', res.status, textRes.slice(0, 500));
    let data = {};
    try {
      data = JSON.parse(textRes);
    } catch (_) {}
    if (!res.ok) {
      return {
        ok: false,
        error: String(data?.error?.message || data?.error || res.status).slice(0, 300),
        data,
      };
    }
    return { ok: true, data };
  } catch (e) {
    console.log('GRAPH FETCH ERROR:', e?.message || e);
    return { ok: false, error: String(e.message || e) };
  }
}

export function makeWaCtx(fromPhone, founderTelegramId) {
  const replies = [];
  const ctx = {
    from: {
      id: Number(founderTelegramId) || founderTelegramId || 0,
      username: 'whatsapp_founder',
      first_name: 'Founder',
    },
    chat: { id: fromPhone, type: 'private' },
    message: { text: '', chat: { id: fromPhone, type: 'private' } },
    reply: async (text) => {
      const t = String(text || '').replace(/\*/g, '').slice(0, 4000);
      replies.push(t);
      return sendWhatsAppText(fromPhone, t);
    },
    replyWithPhoto: async (photo, extra) => {
      const caption = (extra && extra.caption) || 'Photo';
      const msg = caption + '\n(Image: use Telegram for full chart photo)';
      replies.push(msg);
      return sendWhatsAppText(fromPhone, msg);
    },
    _wa: { fromPhone, replies },
  };
  return ctx;
}

export async function handleWhatsAppText(fromPhone, text) {
  console.log('handleWhatsAppText start', fromPhone, String(text || '').slice(0, 80));
  const founderTg = process.env.ADMIN_ID || process.env.FOUNDER_ID || '';

  if (!isFounderPhone(fromPhone)) {
    await sendWhatsAppText(
      fromPhone,
      'Queen OS WhatsApp bridge is founder-only. Your number is not authorized.'
    );
    return { ok: true, denied: true };
  }

  const t = String(text || '').trim();
  if (!t) return { ok: true, empty: true };

  const ctx = makeWaCtx(fromPhone, founderTg);
  ctx.message.text = t;

  if (/^(help|start|menu|hi|hello)\b/i.test(t)) {
    await ctx.reply(
      [
        'Queen OS · WhatsApp bridge ' + VERSION,
        'Founder authorized.',
        '',
        'codetest python | print(1)',
        'project list',
        'mixpanel stats',
        'code limits',
        'Type help anytime.',
      ].join('\n')
    );
    return { ok: true, help: true };
  }

  try {
    const { tryHandle44d, isCodeLabPlusText } = await import('./codeLabRouter44d.js');
    if (isCodeLabPlusText(t) || /^(project|chart|share|save|mycodes|mcp|mixpanel|code)\b/i.test(t)) {
      const h = await tryHandle44d(ctx, t);
      if (h) return { ok: true, via: '44d' };
    }
  } catch (e) {
    console.error('wa 44d', e?.message || e);
  }

  try {
    if (/^(codetest2?|codelab|judge|problem|run\s+code)\b/i.test(t)) {
      const { handleCodeLab } = await import('./codeLab.js');
      await handleCodeLab(ctx, t);
      return { ok: true, via: 'codelab' };
    }
  } catch (e) {
    console.error('wa codelab', e?.message || e);
    await ctx.reply('Code Lab error: ' + (e?.message || e));
    return { ok: false, error: String(e?.message || e) };
  }

  try {
    if (/^(health|station\s+status|station)\b/i.test(t)) {
      const { tryAgentExecute } = await import('./agentExecute.js');
      const out = await tryAgentExecute({ text: t, ctx });
      if (out && out !== '__HANDLED_SILENT__') {
        await ctx.reply(String(out).slice(0, 3500));
        return { ok: true, via: 'agent' };
      }
      if (out === '__HANDLED_SILENT__') return { ok: true, via: 'agent-silent' };
    }
  } catch (e) {
    console.error('wa agent', e?.message || e);
  }

  await ctx.reply(
    'WhatsApp bridge received your message.\nCode Lab / Mixpanel work here.\nType: help'
  );
  return { ok: true, via: 'fallback' };
}

export function extractInboundMessages(body) {
  const out = [];
  try {
    const entries = body?.entry || [];
    for (const entry of entries) {
      const changes = entry.changes || [];
      for (const ch of changes) {
        const value = ch.value || {};
        const messages = value.messages || [];
        for (const m of messages) {
          if (m.type === 'text' && m.text?.body) {
            if (rememberWaId(m.id)) {
              console.log('WA dedup skip', m.id);
              continue;
            }
            out.push({
              from: m.from,
              text: m.text.body,
              id: m.id,
              timestamp: m.timestamp,
            });
          }
        }
      }
    }
  } catch (e) {
    console.log('extractInboundMessages error', e?.message || e);
  }
  console.log('extractInboundMessages count=', out.length);
  return out;
}
