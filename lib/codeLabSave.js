/**
 * 44D · save | name | code  · mycodes
 * Stores in Supabase table queen_saved_codes (optional) or memory fallback.
 */
export const VERSION = '44D-save';

const mem = new Map(); // userId -> [{name, code, at}]

async function sb() {
  try {
    const { createClient } = await import('@supabase/supabase-js');
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;
    if (!url || !key) return null;
    return createClient(url, key);
  } catch (_) {
    return null;
  }
}

export async function saveCode({ userId, name, code }) {
  const n = String(name || '').trim().slice(0, 64);
  const c = String(code || '').trim();
  if (!n || !c) return { ok: false, error: 'Usage: save | test1 | print(1+1)' };

  const client = await sb();
  if (client) {
    try {
      const { error } = await client.from('queen_saved_codes').upsert(
        {
          user_id: String(userId),
          name: n,
          code: c.slice(0, 100000),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,name' }
      );
      if (!error) return { ok: true, name: n, persisted: true };
    } catch (_) {}
  }

  const uid = String(userId || 'founder');
  const list = mem.get(uid) || [];
  const i = list.findIndex((x) => x.name === n);
  const row = { name: n, code: c, at: new Date().toISOString() };
  if (i >= 0) list[i] = row;
  else list.unshift(row);
  mem.set(uid, list.slice(0, 50));
  return { ok: true, name: n, persisted: false };
}

export async function listCodes(userId) {
  const client = await sb();
  if (client) {
    try {
      const { data, error } = await client
        .from('queen_saved_codes')
        .select('name,updated_at')
        .eq('user_id', String(userId))
        .order('updated_at', { ascending: false })
        .limit(30);
      if (!error && data) return { ok: true, items: data, persisted: true };
    } catch (_) {}
  }
  const list = mem.get(String(userId || 'founder')) || [];
  return {
    ok: true,
    items: list.map((x) => ({ name: x.name, updated_at: x.at })),
    persisted: false,
  };
}

export async function getCode(userId, name) {
  const client = await sb();
  if (client) {
    try {
      const { data } = await client
        .from('queen_saved_codes')
        .select('name,code')
        .eq('user_id', String(userId))
        .eq('name', String(name))
        .maybeSingle();
      if (data) return data;
    } catch (_) {}
  }
  const list = mem.get(String(userId || 'founder')) || [];
  return list.find((x) => x.name === name) || null;
}

export async function handleSave(ctx, raw) {
  const uid = ctx.from?.id;
  const t = String(raw || '').replace(/^\/?save\b/i, '').replace(/^[|\-:]\s*/, '').trim();
  const parts = t.split('|').map((s) => s.trim());
  let name = parts[0];
  let code = parts.slice(1).join('|').trim();
  if (!code && t.includes('\n')) {
    const lines = t.split('\n');
    name = lines[0].trim();
    code = lines.slice(1).join('\n').trim();
  }
  const r = await saveCode({ userId: uid, name, code });
  if (!r.ok) {
    await ctx.reply('❌ ' + r.error);
    return true;
  }
  await ctx.reply(
    '💾 Saved `' +
      r.name +
      '` ' +
      (r.persisted ? '(Supabase)' : '(session memory — set table queen_saved_codes for persist)') +
      '\nList: mycodes'
  );
  return true;
}

export async function handleMyCodes(ctx) {
  const r = await listCodes(ctx.from?.id);
  const items = r.items || [];
  if (!items.length) {
    await ctx.reply('No saved codes.\nSave: save | name | print(1)');
    return true;
  }
  const lines = ['💾 *My codes*', ''];
  for (const it of items.slice(0, 20)) {
    lines.push('• `' + it.name + '`' + (it.updated_at ? ' · ' + String(it.updated_at).slice(0, 16) : ''));
  }
  lines.push('', 'Run saved: codetest python | (paste from save)');
  await ctx.reply(lines.join('\n'), { parse_mode: 'Markdown' });
  return true;
}
