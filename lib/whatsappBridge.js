/**
 * Wave 47 — WhatsApp Cloud API bridge (Meta official)
 * Does NOT modify Telegram. Reuses Code Lab handlers via a mini ctx adapter.
 *
 * Env:
 *   WHATSAPP_TOKEN          — permanent access token
 *   WHATSAPP_PHONE_NUMBER_ID
 *   WHATSAPP_VERIFY_TOKEN   — string you choose for webhook verify
 *   WHATSAPP_APP_SECRET     — optional, signature check
 *   WHATSAPP_FOUNDER_PHONE  — e.g. 9477XXXXXXX (digits only, country code, no +)
 *   ADMIN_ID / FOUNDER_ID   — same Telegram founder id mapped into fake ctx
 */
import crypto from 'crypto';

const GRAPH = 'https://graph.facebook.com/v21.0';

export const VERSION = '47A-wa';

export function waConfig() {
  return {
    token: String(process.env.WHATSAPP_TOKEN || process.env.WHATSAPP_ACCESS_TOKEN || '').trim(),
    phoneId: String(process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim(),
    verify: String(process.env.WHATSAPP_VERIFY_TOKEN || 'queen_wa_verify').trim(),
    appSecret: String(process.env.WHATSAPP_APP_SECRET || process.env.META_APP_SECRET || '').trim(),
    founderPhone: String(process.env.WHATSAPP_FOUNDER_PHONE || '')
      .replace(/\D/g, '')
      .replace(/^\+/, ''),
  };
}

export function isFounderPhone(from) {
  const cfg = waConfig();
  const f = cfg.founderPhone;
  if (!f) return false;
  const n = String(from || '').replace(/\D/g, '');
  return n === f || n.endsWith(f) || f.endsWith(n);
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
  if (!cfg.appSecret) return true; // skip if not configured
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
    return { ok: false, error: 'WHATSAPP_TOKEN or WHATSAPP_PHONE_NUMBER_ID missing' };
  }
  const body = {
    messaging_product: 'whatsapp',
    to: String(to).replace(/\D/g, ''),
    type: 'text',
    text: { preview_url: false, body: String(text || '').slice(0, 4096) },
  };
  const res = await fetch(GRAPH + '/' + cfg.phoneId + '/messages', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + cfg.token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      ok: false,
      error: String(data?.error?.message || data?.error || res.status).slice(0, 300),
      data,
    };
  }
  return { ok: true, data };
}

/** Telegraf-like ctx so existing handlers can reply */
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
      // text fallback — media upload needs media id flow
      const msg = caption + '\n(Image reply: use Telegram for full chart photo, or re-run chart)';
      replies.push(msg);
      return sendWhatsAppText(fromPhone, msg);
    },
    _wa: { fromPhone, replies },
  };
  return ctx;
}

/**
 * Route one inbound WhatsApp text through Code Lab / Mixpanel handlers.
 * Full station AI is Telegram-primary; WA focuses founder Code Lab + health.
 */
export async function handleWhatsAppText(fromPhone, text) {
  const cfg = waConfig();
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

  // Help
  if (/^(help|start|menu|hi|hello)\b/i.test(t)) {
    await ctx.reply(
      [
        'Queen OS · WhatsApp bridge ' + VERSION,
        'Founder Code Lab commands work here:',
        '',
        'codetest python | print(1)',
        'codetest2 python | a,b=map(int,input().split());print(a+b) | 1 2 => 3',
        'chart | 10, 20, 30',
        'project create | Name | python',
        'project list',
        'project run | proj_xxx',
        'mixpanel stats',
        'code limits',
        'health / station status — prefer Telegram for full station',
        '',
        'Telegram bot stays fully active. This is an extra channel.',
      ].join('\n')
    );
    return { ok: true, help: true };
  }

  // Code Lab Plus + Mixpanel (44d/45/46)
  try {
    const { tryHandle44d, isCodeLabPlusText } = await import('./codeLabRouter44d.js');
    if (isCodeLabPlusText(t) || /^(project|chart|share|save|mycodes|mcp|mixpanel|code)\b/i.test(t)) {
      const h = await tryHandle44d(ctx, t);
      if (h) return { ok: true, via: '44d' };
    }
  } catch (e) {
    console.error('wa 44d', e?.message || e);
  }

  // Code Lab core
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

  // Lightweight health via agent if available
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
    'WhatsApp bridge received your message.\n' +
      'Code Lab / Mixpanel commands work here.\n' +
      'For full Queen Station AI, use Telegram.\n' +
      'Type: help'
  );
  return { ok: true, via: 'fallback' };
}

/** Parse Meta webhook body → list of {from, text} */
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
  } catch (_) {}
  return out;
}
