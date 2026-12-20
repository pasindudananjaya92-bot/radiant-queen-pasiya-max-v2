/**
 * Wave 50 · Alerts hygiene (founder quality)
 * Mark queen_alerts as seen so station / immune stop showing stale unseen counts.
 */
import { createClient } from '@supabase/supabase-js';

function sb() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function markAlertsSeen(limit = 50) {
  const client = sb();
  if (!client) return { ok: false, error: 'no supabase' };
  const now = new Date().toISOString();
  // Support either seen_at or is_seen columns
  let q = client.from('queen_alerts').select('id').limit(limit);
  const { data: rows, error } = await q;
  if (error) return { ok: false, error: error.message };
  if (!rows?.length) return { ok: true, updated: 0 };
  const ids = rows.map((r) => r.id);
  // Try seen_at first
  let upd = await client
    .from('queen_alerts')
    .update({ seen_at: now })
    .in('id', ids)
    .select('id');
  if (upd.error && /column|seen_at/i.test(upd.error.message || '')) {
    upd = await client
      .from('queen_alerts')
      .update({ is_seen: true })
      .in('id', ids)
      .select('id');
  }
  if (upd.error) return { ok: false, error: upd.error.message };
  return { ok: true, updated: (upd.data || []).length };
}

export async function handleAlertsCommand(ctx, text) {
  const t = String(text || '').trim();
  if (/^alerts?\s+clear\b/i.test(t) || /^alerts?\s+seen\b/i.test(t) || /^clear\s+alerts?\b/i.test(t)) {
    const r = await markAlertsSeen(100);
    if (!r.ok) {
      await ctx.reply('Alerts clear failed: ' + (r.error || 'unknown'));
      return true;
    }
    await ctx.reply('✅ Alerts marked seen: ' + r.updated + '\nStation / immune should drop unseen count.');
    return true;
  }
  if (/^alerts?\b/i.test(t)) {
    await ctx.reply(
      [
        '*Alerts · 50Q*',
        '· `alerts clear` — mark founder alerts seen',
        '· `send alert <text>` — queue draft alert',
        '',
        '_Does not delete history · GODMODEAUTO OFF_',
      ].join('\n')
    );
    return true;
  }
  return false;
}

export default { markAlertsSeen, handleAlertsCommand };
