/**
 * Wave 47C — WhatsApp webhook + debug logs
 * Process messages first, then 200.
 */
import {
  verifyWebhookChallenge,
  verifySignature,
  extractInboundMessages,
  handleWhatsAppText,
  waConfig,
} from '../lib/whatsappBridge.js';

export const config = {
  api: {
    bodyParser: true,
  },
};

function parseBody(req, raw) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch (_) {}
  }
  if (raw && typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch (_) {}
  }
  return {};
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const q = req.query || {};
    const v = verifyWebhookChallenge(q);
    if (v.ok) {
      res.status(200).send(v.challenge);
      return;
    }
    res.status(403).send('Forbidden');
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    console.log('WEBHOOK POST hit');
    console.log('WEBHOOK BODY:', JSON.stringify(req.body));
    console.log('WEBHOOK body type:', typeof req.body);

    const cfg = waConfig();
    console.log('WA CFG:', {
      hasToken: !!cfg.token,
      phoneId: cfg.phoneId,
      founderPhone: cfg.founderPhone,
      verifySet: !!cfg.verify,
    });

    const body = parseBody(req, typeof req.body === 'string' ? req.body : null);
    console.log('PARSED keys:', Object.keys(body || {}));

    // optional signature — skip hard fail if no secret
    const rawForSig =
      typeof req.body === 'string' ? req.body : JSON.stringify(body || {});
    const sig = req.headers['x-hub-signature-256'] || req.headers['X-Hub-Signature-256'];
    if (!verifySignature(rawForSig, sig)) {
      if (cfg.appSecret) {
        console.log('WA bad signature');
        res.status(401).json({ error: 'bad signature' });
        return;
      }
    }

    const messages = extractInboundMessages(body);
    console.log('MESSAGES COUNT:', messages.length);

    for (const m of messages) {
      console.log('MSG FROM:', m.from, 'TEXT:', m.text);
      try {
        await handleWhatsAppText(m.from, m.text);
      } catch (e) {
        console.error('wa handle error', m.from, e?.message || e);
      }
    }

    res.status(200).json({ ok: true, handled: messages.length });
  } catch (e) {
    console.error('whatsapp webhook error', e?.message || e);
    if (!res.headersSent) res.status(200).json({ ok: true, error: String(e?.message || e) });
  }
}
