/**
 * Wave 47 — Meta WhatsApp Cloud API webhook
 * GET  = verification challenge
 * POST = inbound messages
 *
 * Telegram api/telegram.js is NOT touched.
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
    bodyParser: false, // need raw body for signature (Vercel may still parse — we handle both)
  },
};

async function readRawBody(req) {
  if (typeof req.body === 'string') return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  if (req.body && typeof req.body === 'object') return JSON.stringify(req.body);
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

export default async function handler(req, res) {
  // Webhook verification (Meta)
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
    const raw = await readRawBody(req);
    const sig = req.headers['x-hub-signature-256'] || req.headers['X-Hub-Signature-256'];
    if (!verifySignature(raw, sig)) {
      // If app secret set and bad sig — reject; if no secret, verifySignature returns true
      const cfg = waConfig();
      if (cfg.appSecret) {
        res.status(401).json({ error: 'bad signature' });
        return;
      }
    }

    let body;
    try {
      body = typeof req.body === 'object' && req.body && !Buffer.isBuffer(req.body)
        ? req.body
        : JSON.parse(raw || '{}');
    } catch (_) {
      body = {};
    }

    // Always 200 quickly so Meta does not retry storm
    res.status(200).json({ ok: true });

    const messages = extractInboundMessages(body);
    for (const m of messages) {
      try {
        await handleWhatsAppText(m.from, m.text);
      } catch (e) {
        console.error('wa handle', m.from, e?.message || e);
      }
    }
  } catch (e) {
    console.error('whatsapp webhook', e?.message || e);
    if (!res.headersSent) res.status(200).json({ ok: true });
  }
}
