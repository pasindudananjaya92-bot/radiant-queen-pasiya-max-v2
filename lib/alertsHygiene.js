/**
 * Wave 51D — Alerts clear (CORRECT schema)
 *
 * Tables that exist:
 *   rq_signals  — columns include: id, kind, source, title, body, level, seen, created_at
 *   queen_alerts — NO `seen` column; uses status (draft / seen / …)
 *
 * Immune "Alerts: N (unseen N)" comes from rq_signals.seen = false
 * via signalManager.status / listSignals.
 *
 * DO NOT touch public.signals (does not exist).
 * DO NOT set queen_alerts.seen (column does not exist).
 */
import { createClient } from '@supabase/supabase-js';

function sb() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

/** Primary path: reuse Wave 36B signalManager */
async function clearViaSignalManager() {
  try {
    const sm = await import('./signalManager.js');
    if (typeof sm.markSeen === 'function') {
      // empty ids → mark ALL unseen (seen=false → true)
      const r = await sm.markSeen([]);
      if (r && r.ok) return { ok: true, updated: r.count ?? r.mode === 'all' ? -1 : 0, via: 'signalManager' };
      return { ok: false, error: (r && r.error) || 'signalManager markSeen failed' };
    }
  } catch (e) {
    return { ok: false, error: String(e?.message || e) };
  }
  return { ok: false, error: 'signalManager unavailable' };
}

/** Direct rq_signals update */
async function clearRqSignals(client) {
  // Count unseen first
  const { count: before } = await client
    .from('rq_signals')
    .select('*', { count: 'exact', head: true })
    .eq('seen', false);

  const { data, error } = await client
    .from('rq_signals')
    .update({ seen: true })
    .eq('seen', false)
    .select('id');

  if (error) return { ok: false, error: error.message };
  return { ok: true, updated: (data || []).length, before: before ?? 0 };
}

/** queen_alerts: status only — never `seen` column */
async function clearQueenAlertsStatus(client) {
  const { data: rows, error } = await client
    .from('queen_alerts')
    .select('id, status')
    .limit(100);

  if (error) return { ok: false, error: error.message };

  const ids = (rows || [])
    .filter((r) => {
      const s = String(r.status || '').toLowerCase();
      return !s || s === 'draft' || s === 'open' || s === 'unread' || s === 'new' || s === 'pending';
    })
    .map((r) => r.id)
    .filter(Boolean);

  if (!ids.length) return { ok: true, updated: 0 };

  const { data, error: e2 } = await client
    .from('queen_alerts')
    .update({ status: 'seen' })
    .in('id', ids)
    .select('id');

  if (e2) return { ok: false, error: e2.message };
  return { ok: true, updated: (data || []).length };
}

export async function markAlertsSeen(limit = 100) {
  const client = sb();
  if (!client) return { ok: false, error: 'no supabase' };

  const notes = [];
  let total = 0;
  let hardFail = [];

  // 1) Preferred: signalManager (same as immune / station)
  const sm = await clearViaSignalManager();
  if (sm.ok) {
    notes.push(sm.via + (sm.updated >= 0 ? ':' + sm.updated : ':all'));
    if (sm.updated > 0) total += sm.updated;
  } else {
    // 2) Direct rq_signals
    const rq = await clearRqSignals(client);
    if (rq.ok) {
      notes.push('rq_signals:' + rq.updated);
      total += rq.updated;
    } else {
      hardFail.push('rq_signals: ' + rq.error);
    }
  }

  // 3) queen_alerts status (optional, never uses seen column)
  const qa = await clearQueenAlertsStatus(client);
  if (qa.ok) {
    notes.push('queen_alerts.status:' + qa.updated);
    total += qa.updated;
  } else {
    notes.push('queen_alerts:skip(' + (qa.error || '').slice(0, 40) + ')');
  }

  if (hardFail.length && total === 0 && !notes.some((n) => n.startsWith('signalManager') || n.startsWith('rq_signals'))) {
    return { ok: false, error: hardFail.join(' | '), note: notes.join(' · ') };
  }

  return {
    ok: true,
    updated: total,
    note: notes.join(' · ') || 'done',
  };
}

export async function handleAlertsCommand(ctx, text) {
  const t = String(text || '').trim();
  if (/^alerts?\s+(clear|seen)\b/i.test(t) || /^clear\s+alerts?\b/i.test(t)) {
    const r = await markAlertsSeen(100);
    if (!r.ok) {
      await ctx.reply('Alerts clear failed: ' + (r.error || 'unknown') + (r.note ? '\n' + r.note : ''));
      return true;
    }
    await ctx.reply(
      '✅ Alerts clear\n' +
        'Updated: ' +
        r.updated +
        '\n' +
        (r.note || '') +
        '\n_Table: rq_signals.seen · queen_alerts.status_'
    );
    return true;
  }
  if (/^alerts?\b/i.test(t)) {
    await ctx.reply(
      [
        '*Alerts · 51D*',
        '· `alerts clear` → rq_signals.seen = true',
        '· `send alert <text>` → draft',
        '',
        '_No public.signals table · GODMODEAUTO OFF_',
      ].join('\n')
    );
    return true;
  }
  return false;
}

export default { markAlertsSeen, handleAlertsCommand };
