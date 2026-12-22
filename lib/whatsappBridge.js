/**
 * Wave 51 — WhatsApp Premium Bridge
 * - Message id dedup (no double reply)
 * - Interactive list menu (සිංහල + English)
 * - Button quick actions
 * - Group chat safe reply
 * - Founder multi-phone
 * - Maps list taps → same Code Lab / station commands
 */
import crypto from 'crypto';

const GRAPH = 'https://graph.facebook.com/v21.0';
export const VERSION = '51B-wa';

const processedWaIds = new Map();
const recentContent = new Map(); // from|text fingerprint
const WA_DEDUP_TTL_MS = 15 * 60 * 1000;
const CONTENT_DEDUP_MS = 12 * 1000;

function rememberWaId(id) {
  if (!id) return false;
  const now = Date.now();
  for (const [k, ts] of processedWaIds) {
    if (now - ts > WA_DEDUP_TTL_MS) processedWaIds.delete(k);
  }
  if (processedWaIds.has(id)) return true;
  processedWaIds.set(id, now);
  return false;
}

/** Same founder + same text within 12s → skip (Meta double-delivery with new ids) */
function isDuplicateContent(from, text) {
  const key = String(from || '') + '|' + String(text || '').trim().toLowerCase().slice(0, 200);
  const now = Date.now();
  for (const [k, ts] of recentContent) {
    if (now - ts > CONTENT_DEDUP_MS) recentContent.delete(k);
  }
  if (recentContent.has(key)) return true;
  recentContent.set(key, now);
  return false;
}

function digitsOnly(s) {
  return String(s || '').replace(/\D/g, '');
}

function normalizePhone(s) {
  let n = digitsOnly(s);
  if (n.startsWith('0') && n.length === 10) n = '94' + n.slice(1);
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
    console.log('WA DEBUG: no founder phones');
    return false;
  }
  const ok = list.some((f) => n === f || n.endsWith(f) || f.endsWith(n));
  console.log('WA DEBUG: founder', n, list.join('|'), ok);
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

async function graphPost(path, body) {
  const cfg = waConfig();
  if (!cfg.token || !cfg.phoneId) {
    return { ok: false, error: 'WHATSAPP_TOKEN or WHATSAPP_PHONE_NUMBER_ID missing' };
  }
  console.log('SENDING TO GRAPH:', cfg.phoneId, path);
  try {
    const res = await fetch(GRAPH + '/' + cfg.phoneId + path, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + cfg.token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const textRes = await res.text();
    console.log('GRAPH STATUS:', res.status, textRes.slice(0, 400));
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

export async function sendWhatsAppText(to, text) {
  return graphPost('/messages', {
    messaging_product: 'whatsapp',
    to: normalizePhone(to),
    type: 'text',
    text: { preview_url: false, body: String(text || '').slice(0, 4096) },
  });
}

/** Interactive list menu — opens like a patterned bot */
export async function sendMainMenu(to) {
  return graphPost('/messages', {
    messaging_product: 'whatsapp',
    to: normalizePhone(to),
    type: 'interactive',
    interactive: {
      type: 'list',
      header: { type: 'text', text: '👑 Queen OS' },
      body: {
        text:
          'Founder Control · Wave ' +
          VERSION +
          '\n\nපහත *මෙනුව* ඔබන්න. හෝ command එකක් type කරන්න.\n(සිංහල guide: සිංහල)',
      },
      footer: { text: 'GODMODEAUTO OFF · draft only' },
      action: {
        button: '📋 මෙනුව',
        sections: [
          {
            title: 'පද්ධතිය',
            rows: [
              { id: 'cmd_health', title: '🩺 Health', description: 'සියලු systems' },
              { id: 'cmd_station', title: '🏛 Station', description: 'Control room status' },
              { id: 'cmd_morning', title: '🌅 Morning pack', description: 'උදෑසන summary' },
              { id: 'cmd_empire', title: '💰 Empire', description: 'Budget cap / spend' },
            ],
          },
          {
            title: 'Code Lab',
            rows: [
              { id: 'cmd_codetest', title: '🧪 Code test', description: 'python print(1)' },
              { id: 'cmd_projects', title: '📁 Projects', description: 'project list' },
              { id: 'cmd_limits', title: '📊 Code limits', description: 'API quota' },
            ],
          },
          {
            title: 'Business',
            rows: [
              { id: 'cmd_blueprints', title: '📋 Blueprints', description: 'Vault list' },
              { id: 'cmd_mixpanel', title: '📈 Mixpanel', description: 'mixpanel stats' },
              { id: 'cmd_sinhala', title: '🇱🇰 සිංහල මෙනු', description: 'සම්පූර්ණ guide' },
            ],
          },
        ],
      },
    },
  });
}

/** Quick reply buttons under a message */
export async function sendQuickButtons(to, bodyText) {
  return graphPost('/messages', {
    messaging_product: 'whatsapp',
    to: normalizePhone(to),
    type: 'interactive',
    interactive: {
      type: 'button',
      body: { text: String(bodyText || 'Queen OS').slice(0, 1024) },
      action: {
        buttons: [
          { type: 'reply', reply: { id: 'btn_menu', title: '📋 මෙනුව' } },
          { type: 'reply', reply: { id: 'btn_health', title: '🩺 Health' } },
          { type: 'reply', reply: { id: 'btn_code', title: '🧪 Code test' } },
        ],
      },
    },
  });
}

const MENU_ID_TO_TEXT = {
  cmd_health: 'health',
  cmd_station: 'station status',
  cmd_morning: 'morning pack',
  cmd_empire: 'empire status',
  cmd_codetest: 'codetest python | print(1)',
  cmd_projects: 'project list',
  cmd_limits: 'code limits',
  cmd_blueprints: 'blueprints',
  cmd_mixpanel: 'mixpanel stats',
  cmd_sinhala: 'සිංහල',
  btn_menu: '__MENU__',
  btn_health: 'health',
  btn_code: 'codetest python | print(1)',
};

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
      const msg = caption + '\n(Image: Telegram එකේ full chart බලන්න)';
      replies.push(msg);
      return sendWhatsAppText(fromPhone, msg);
    },
    _wa: { fromPhone, replies },
  };
  return ctx;
}

export async function runCommandPipeline(fromPhone, text) {
  const founderTg = process.env.ADMIN_ID || process.env.FOUNDER_ID || '';
  const t = String(text || '').trim();
  if (!t) return { ok: true, empty: true };

  const ctx = makeWaCtx(fromPhone, founderTg);
  ctx.message.text = t;

  // Sinhala guide
  if (/^(සිංහල|මෙනු|sinhala|guide\s*si|උපදෙස්)\b/i.test(t)) {
    try {
      const g = await import('./sinhalaGuide.js');
      await ctx.reply(g.fullGuide());
      await sendQuickButtons(fromPhone, 'ඉහත guide · ඉක්මන් buttons');
      return { ok: true, via: 'sinhala' };
    } catch (e) {
      await ctx.reply('Guide error: ' + (e?.message || e));
      return { ok: false };
    }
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
    return { ok: false };
  }

  try {
    const agentish =
      /^(health|station|morning|empire|alerts?|blueprints?|know|create\s+blueprint|send\s+alert)\b/i.test(t) ||
      /^(සිංහල)(\s|$)/i.test(t) ||
      /^(මෙනු)(\s|$)/i.test(t) ||
      /^(sinhala)/i.test(t);
    if (agentish) {
      const { tryAgentExecute } = await import('./agentExecute.js');
      const out = await tryAgentExecute({ text: t, ctx });
      if (out && out !== '__HANDLED_SILENT__') {
        await ctx.reply(String(out).slice(0, 3500));
        return { ok: true, via: 'agent' };
      }
      if (out === '__HANDLED_SILENT__') return { ok: true, via: 'agent-silent' };
      // Explicit empty → tell founder (no silent fail)
      await ctx.reply('Handler empty for: ' + t.slice(0, 80) + '\nTry: health · station status · සිංහල');
      return { ok: true, via: 'agent-empty' };
    }
  } catch (e) {
    console.error('wa agent', e?.message || e);
    try {
      await sendWhatsAppText(fromPhone, 'Agent error: ' + String(e?.message || e).slice(0, 200));
    } catch (_) {}
  }

  await ctx.reply(
    '✅ ලැබුණා.\n📋 මෙනුව සඳහා: menu හෝ help\n🇱🇰 සම්පූර්ණ guide: සිංහල\n🧪 උදා: codetest python | print(1)'
  );
  await sendQuickButtons(fromPhone, 'Quick actions');
  return { ok: true, via: 'fallback' };
}

export async function handleWhatsAppText(fromPhone, text, meta = {}) {
  console.log('handleWhatsAppText', fromPhone, String(text || '').slice(0, 80), meta);

  if (!isFounderPhone(fromPhone)) {
    await sendWhatsAppText(
      fromPhone,
      'Queen OS WhatsApp · founder-only.\nඔබේ අංකය authorize කර නැත.\nAdmin: WHATSAPP_FOUNDER_PHONE set කරන්න.'
    );
    return { ok: true, denied: true };
  }

  if (isDuplicateContent(fromPhone, text)) {
    console.log('WA content dedup skip', fromPhone, String(text || '').slice(0, 40));
    return { ok: true, dedup: true };
  }

  // Groups: Cloud API has limited group bot tools — honest + useful
  if (meta.isGroup) {
    await sendWhatsAppText(
      fromPhone,
      '👥 Group mode\n\n' +
        'WhatsApp Cloud API මගින් full group bot (Telegram වගේ) සීමා සහිතයි.\n' +
        '• Announcement / community messages — Business suite\n' +
        '• Full Code Lab — 1:1 chat එකේ Founder number එකෙන්\n\n' +
        'Founder: මෙම business number එකට private chat එකක menu යවන්න.'
    );
    return { ok: true, group: true };
  }

  const t = String(text || '').trim();

  // Open patterned menu
  if (
    /^(help|start|menu|hi|hello)\b/i.test(t) ||
    /^(මෙනු)(\s|$)/i.test(t) ||
    /^(කොහොමද|ආයුබෝවන්)(\s|$)/i.test(t) ||
    t === ''
  ) {
    // Single interactive menu only (avoid text+list double bubble)
    await sendMainMenu(fromPhone);
    return { ok: true, menu: true };
  }

  return runCommandPipeline(fromPhone, t);
}

export function extractInboundMessages(body) {
  const out = [];
  try {
    const entries = body?.entry || [];
    for (const entry of entries) {
      for (const ch of entry.changes || []) {
        const value = ch.value || {};
        // Ignore status-only webhooks (delivery receipts) — prevents noise
        if (!value.messages && value.statuses) continue;

        for (const m of value.messages || []) {
          if (rememberWaId(m.id)) {
            console.log('WA dedup skip', m.id);
            continue;
          }

          const isGroup =
            String(m.from || '').includes('@') ||
            value?.metadata?.conversation?.origin?.type === 'group' ||
            !!m.group_id;

          // Text
          if (m.type === 'text' && m.text?.body) {
            out.push({
              from: m.from,
              text: m.text.body,
              id: m.id,
              timestamp: m.timestamp,
              isGroup,
            });
            continue;
          }

          // Interactive list / button reply → map to command text
          if (m.type === 'interactive') {
            const ir = m.interactive || {};
            let id = '';
            if (ir.type === 'list_reply') id = ir.list_reply?.id || '';
            if (ir.type === 'button_reply') id = ir.button_reply?.id || '';
            if (id === 'btn_menu' || id === 'cmd_menu') {
              out.push({ from: m.from, text: 'menu', id: m.id, isGroup, interactive: true });
            } else if (MENU_ID_TO_TEXT[id]) {
              out.push({
                from: m.from,
                text: MENU_ID_TO_TEXT[id],
                id: m.id,
                isGroup,
                interactive: true,
              });
            } else if (id) {
              out.push({ from: m.from, text: id, id: m.id, isGroup, interactive: true });
            }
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

export { MENU_ID_TO_TEXT };
