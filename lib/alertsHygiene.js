/**
 * Wave 51B — Alerts hygiene
 * queen_alerts uses column `seen` (boolean), NOT is_seen / seen_at
 */
import { createClient } from '@supabase/supabase-js';

function sb() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function markAlertsSeen(limit = 100) {
  const client = sb();
  if (!client) return { ok: false, error: 'no supabase' };

  // Fetch recent rows
  const { data: rows, error } = await client
    .from('queen_alerts')
    .select('id, seen')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    // Table might use different timestamp column — retry without order
    const r2 = await client.from('queen_alerts').select('id').limit(limit);
    if (r2.error) return { ok: false, error: r2.error.message };
    const ids = (r2.data || []).map((r) => r.id).filter(Boolean);
    if (!ids.length) return { ok: true, updated: 0, note: 'no rows' };
    const upd = await client.from('queen_alerts').update({ seen: true }).in('id', ids).select('id');
    if (upd.error) return { ok: false, error: upd.error.message };
    return { ok: true, updated: (upd.data || []).length };
  }

  const unseen = (rows || []).filter((r) => r.seen === false || r.seen == null);
  const ids = (unseen.length ? unseen : rows || []).map((r) => r.id).filter(Boolean);
  if (!ids.length) return { ok: true, updated: 0, note: 'nothing to mark' };

  const upd = await client.from('queen_alerts').update({ seen: true }).in('id', ids).select('id');
  if (upd.error) return { ok: false, error: upd.error.message };
  return { ok: true, updated: (upd.data || []).length };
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
      '✅ Alerts marked seen: ' +
        r.updated +
        (r.note ? ' (' + r.note + ')' : '') +
        '\nColumn: seen=true · station/immune next refresh'
    );
    return true;
  }
  if (/^alerts?\b/i.test(t)) {
    await ctx.reply(
      [
        '*Alerts · 51B*',
        '· `alerts clear` — mark seen=true',
        '· `send alert <text>` — draft alert',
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
