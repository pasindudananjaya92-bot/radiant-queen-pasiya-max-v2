/**
 * Wave 51C — Alerts clear (schema-aware)
 *
 * Reality:
 * - queen_alerts insert uses: id, message, priority, status, user_id, created_at
 *   → NO `seen` / `is_seen` column
 * - signals table (fallback) uses: seen boolean
 * - Immune "Alerts: N (unseen N)" usually from signals / signalManager
 *
 * Strategy: mark signals.seen = true; queen_alerts.status = 'seen'/'read'
 */
import { createClient } from '@supabase/supabase-js';

function sb() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

async function markSignalsSeen(client, limit = 100) {
  // Try update where seen is false
  let upd = await client
    .from('signals')
    .update({ seen: true })
    .or('seen.eq.false,seen.is.null')
    .select('id')
    .limit(limit);

  if (upd.error) {
    // Fallback: fetch then update by ids
    const { data: rows, error } = await client
      .from('signals')
      .select('id, seen')
      .limit(limit);
    if (error) return { ok: false, error: error.message, updated: 0 };
    const ids = (rows || [])
      .filter((r) => r.seen === false || r.seen == null)
      .map((r) => r.id)
      .filter(Boolean);
    if (!ids.length) return { ok: true, updated: 0 };
    upd = await client.from('signals').update({ seen: true }).in('id', ids).select('id');
    if (upd.error) return { ok: false, error: upd.error.message, updated: 0 };
  }
  return { ok: true, updated: (upd.data || []).length };
}

async function markQueenAlertsRead(client, limit = 100) {
  // No seen column — use status
  const { data: rows, error } = await client
    .from('queen_alerts')
    .select('id, status')
    .limit(limit);
  if (error) return { ok: false, error: error.message, updated: 0 };

  const ids = (rows || [])
    .filter((r) => {
      const s = String(r.status || '').toLowerCase();
      return s === 'draft' || s === 'open' || s === 'unread' || s === 'new' || !s;
    })
    .map((r) => r.id)
    .filter(Boolean);

  if (!ids.length) {
    // Mark all listed as seen-status anyway if still draft-like none
    const allIds = (rows || []).map((r) => r.id).filter(Boolean);
    if (!allIds.length) return { ok: true, updated: 0 };
    const updAll = await client
      .from('queen_alerts')
      .update({ status: 'seen' })
      .in('id', allIds)
      .select('id');
    if (updAll.error) return { ok: false, error: updAll.error.message, updated: 0 };
    return { ok: true, updated: (updAll.data || []).length };
  }

  const upd = await client
    .from('queen_alerts')
    .update({ status: 'seen' })
    .in('id', ids)
    .select('id');
  if (upd.error) return { ok: false, error: upd.error.message, updated: 0 };
  return { ok: true, updated: (upd.data || []).length };
}

export async function markAlertsSeen(limit = 100) {
  const client = sb();
  if (!client) return { ok: false, error: 'no supabase' };

  const parts = [];
  let total = 0;
  let errors = [];

  try {
    const s = await markSignalsSeen(client, limit);
    if (s.ok) {
      total += s.updated;
      parts.push('signals:' + s.updated);
    } else {
      errors.push('signals: ' + s.error);
      parts.push('signals:fail');
    }
  } catch (e) {
    errors.push('signals: ' + (e.message || e));
  }

  try {
    const q = await markQueenAlertsRead(client, limit);
    if (q.ok) {
      total += q.updated;
      parts.push('queen_alerts:' + q.updated);
    } else {
      errors.push('queen_alerts: ' + q.error);
      parts.push('queen_alerts:fail');
    }
  } catch (e) {
    errors.push('queen_alerts: ' + (e.message || e));
  }

  // Success if either table worked
  if (total > 0 || parts.some((p) => p.includes(':0'))) {
    return {
      ok: true,
      updated: total,
      note: parts.join(' · '),
    };
  }

  return {
    ok: false,
    error: errors.join(' | ') || 'no alert tables updated',
    updated: 0,
  };
}

export async function handleAlertsCommand(ctx, text) {
  const t = String(text || '').trim();
  if (/^alerts?\s+(clear|seen)\b/i.test(t) || /^clear\s+alerts?\b/i.test(t)) {
    const r = await markAlertsSeen(100);
    if (!r.ok) {
      await ctx.reply('Alerts clear failed: ' + (r.error || 'unknown'));
      return true;
    }
    await ctx.reply(
      '✅ Alerts marked clear: ' +
        r.updated +
        (r.note ? '\n' + r.note : '') +
        '\n_signals.seen=true · queen_alerts.status=seen_'
    );
    return true;
  }
  if (/^alerts?\b/i.test(t)) {
    await ctx.reply(
      [
        '*Alerts · 51C*',
        '· `alerts clear` — signals.seen + queen_alerts status',
        '· `send alert <text>` — draft',
        '· `alert high <text>`',
        '',
        '_GODMODEAUTO OFF_',
      ].join('\n')
    );
    return true;
  }
  return false;
}

export default { markAlertsSeen, handleAlertsCommand };
