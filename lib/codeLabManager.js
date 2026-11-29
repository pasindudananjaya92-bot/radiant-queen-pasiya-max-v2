/**
 * Wave 45 — Autonomous Code Lab Manager
 * code limits · code auto-run · code clean
 */
import { ocFetch, ocHealth, OC_BASE, ocKey } from './codeLabOcClient.js';
import { listCodes } from './codeLabSave.js';
import { ocRunCode } from './codeLabOcClient.js';

export const VERSION = '45A';

export async function getLimitsAndUsage() {
  const limits = await ocFetch('/api/limits/');
  const usage = await ocFetch('/api/usage/');
  const health = await ocHealth();
  return {
    ok: !!(limits.ok || usage.ok),
    limits: limits.ok ? limits.data : { error: limits.error },
    usage: usage.ok ? usage.data : { error: usage.error },
    health: health.data || health,
    key: !!ocKey(),
  };
}

export function formatLimits(r) {
  const lines = [
    '📊 Code Lab limits · ' + VERSION,
    'API key: ' + (r.key ? 'yes' : 'NO'),
    '',
  ];
  if (r.usage && !r.usage.error) {
    lines.push('Usage: ' + JSON.stringify(r.usage).slice(0, 600));
  } else {
    lines.push('Usage: ' + (r.usage?.error || 'n/a'));
  }
  lines.push('');
  if (r.limits && !r.limits.error) {
    lines.push('Limits: ' + JSON.stringify(r.limits).slice(0, 600));
  } else {
    lines.push('Limits: ' + (r.limits?.error || 'n/a'));
  }
  if (r.health) {
    lines.push('');
    lines.push('Health: ' + (r.health.status || JSON.stringify(r.health).slice(0, 200)));
  }
  lines.push('');
  lines.push('Free plan guide: ~100,000 runs/month (provider dashboard).');
  return lines.join('\n');
}

export async function autoRunSaved(userId) {
  const listed = await listCodes(userId);
  const items = listed.items || [];
  if (!items.length) {
    return { ok: true, results: [], message: 'No saved codes. save | name | code first.' };
  }
  const results = [];
  for (const it of items.slice(0, 10)) {
    const code = it.code;
    if (!code) {
      results.push({ name: it.name, status: 'skip', detail: 'no code body in list' });
      continue;
    }
    const r = await ocRunCode({ compiler: 'python-3.14', code });
    if (!r.ok) {
      results.push({ name: it.name, status: 'error', detail: r.error });
      continue;
    }
    const exit = r.data?.exit_code;
    results.push({
      name: it.name,
      status: exit === 0 ? 'pass' : 'fail',
      exit,
      out: String(r.data?.output || '').slice(0, 120),
    });
  }
  return { ok: true, results, persisted: listed.persisted };
}

export function formatAutoRun(r) {
  if (r.message) return r.message;
  const lines = ['▶️ code auto-run · ' + VERSION, ''];
  for (const x of r.results || []) {
    const mark = x.status === 'pass' ? '✅' : x.status === 'fail' ? '❌' : '⏭';
    lines.push(mark + ' ' + x.name + (x.detail ? ' · ' + x.detail : '') + (x.out ? ' · ' + x.out.replace(/\n/g, ' ') : ''));
  }
  if (!(r.results || []).length) lines.push('Nothing to run.');
  return lines.join('\n');
}

/** Delete oldest submissions beyond keepN (Free hygiene) */
export async function cleanSubmissions({ keep = 20 } = {}) {
  const list = await ocFetch('/api/submissions/?limit=50');
  if (!list.ok) {
    return { ok: false, error: list.error || 'list submissions failed', deleted: 0 };
  }
  const items = Array.isArray(list.data)
    ? list.data
    : list.data?.submissions || list.data?.results || list.data?.items || [];
  if (!items.length) {
    return { ok: true, deleted: 0, message: 'No submissions to clean (or list empty).' };
  }
  // Prefer oldest first
  const sorted = [...items].sort((a, b) => {
    const ta = new Date(a.created || a.created_at || 0).getTime();
    const tb = new Date(b.created || b.created_at || 0).getTime();
    return ta - tb;
  });
  const toDelete = sorted.slice(0, Math.max(0, sorted.length - keep));
  let deleted = 0;
  const errors = [];
  for (const s of toDelete.slice(0, 30)) {
    const id = s.id || s.submission || s.submission_id;
    if (!id) continue;
    const d = await ocFetch('/api/submissions/' + encodeURIComponent(id) + '/', {
      method: 'DELETE',
    });
    if (d.ok || d.status === 204 || d.status === 404) deleted++;
    else errors.push(String(id) + ': ' + (d.error || d.status));
  }
  return {
    ok: true,
    deleted,
    keptHint: keep,
    listed: items.length,
    errors: errors.slice(0, 5),
  };
}

export async function handleManager(ctx, raw) {
  const t = String(raw || '').trim();

  if (/^\/?code\s*limits?\b/i.test(t) || /^\/?codelimits?\b/i.test(t)) {
    await ctx.reply('📊 Checking limits…');
    const r = await getLimitsAndUsage();
    await ctx.reply(formatLimits(r));
    return true;
  }

  if (/^\/?code\s*auto-?run\b/i.test(t) || /^\/?codeautorun\b/i.test(t)) {
    await ctx.reply('▶️ Auto-running saved codes…');
    const r = await autoRunSaved(ctx.from?.id);
    await ctx.reply(formatAutoRun(r));
    return true;
  }

  if (/^\/?code\s*clean\b/i.test(t) || /^\/?codeclean\b/i.test(t)) {
    await ctx.reply('🧹 Cleaning old submissions…');
    const r = await cleanSubmissions({ keep: 20 });
    if (!r.ok) {
      await ctx.reply('❌ ' + (r.error || 'clean failed'));
      return true;
    }
    await ctx.reply(
      [
        '🧹 code clean · ' + VERSION,
        'Deleted: ' + r.deleted,
        'Listed: ' + (r.listed || 0),
        r.message || '',
        r.errors && r.errors.length ? 'Errors: ' + r.errors.join('; ') : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  if (/^\/?code\s*manager\b|^\/?lab45\b/i.test(t)) {
    await ctx.reply(
      [
        '🏛 Code Lab Manager · ' + VERSION,
        '• code limits',
        '• code auto-run',
        '• code clean',
        '• codehealth · mcp status',
        '• save | name | code · mycodes',
        '• project create | Name | python',
        '',
        'No website login needed after API key is in Vercel env.',
      ].join('\n')
    );
    return true;
  }

  return false;
}
