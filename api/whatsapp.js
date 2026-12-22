/**
 * Wave 51 — WhatsApp webhook
 * Process all messages, then 200. Dedup inside bridge.
 */
import {
  verifyWebhookChallenge,
  verifySignature,
  extractInboundMessages,
  handleWhatsAppText,
  waConfig,
} from '../lib/whatsappBridge.js';

export const config = { api: { bodyParser: true } };

function parseBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch (_) {}
  }
  return {};
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const v = verifyWebhookChallenge(req.query || {});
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
    const cfg = waConfig();
    console.log('WA CFG', {
      hasToken: !!cfg.token,
      phoneId: cfg.phoneId,
      founders: cfg.founderPhones,
    });

    const body = parseBody(req);
    const rawForSig = typeof req.body === 'string' ? req.body : JSON.stringify(body || {});
    const sig = req.headers['x-hub-signature-256'] || req.headers['X-Hub-Signature-256'];
    if (!verifySignature(rawForSig, sig) && cfg.appSecret) {
      res.status(401).json({ error: 'bad signature' });
      return;
    }

    const messages = extractInboundMessages(body);
    for (const m of messages) {
      console.log('MSG FROM:', m.from, 'TEXT:', m.text, 'interactive:', !!m.interactive);
      try {
        await handleWhatsAppText(m.from, m.text, { isGroup: m.isGroup, id: m.id });
      } catch (e) {
        console.error('wa handle', e?.message || e);
      }
    }

    res.status(200).json({ ok: true, handled: messages.length });
  } catch (e) {
    console.error('whatsapp webhook', e?.message || e);
    if (!res.headersSent) res.status(200).json({ ok: true, error: String(e?.message || e) });
  }
}
