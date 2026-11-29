/**
 * Wave 46 — Mixpanel Master (Free-tier safe)
 *
 * Stats / top / funnel / export use Raw Export API (FREE) + local aggregation.
 * Query API (Insights) is Growth+ — we do not require it.
 *
 * Env:
 *   MIXPANEL_TOKEN              — track (required)
 *   MIXPANEL_PROJECT_ID         — numeric project id
 *   MIXPANEL_SERVICE_USER       — service account username
 *   MIXPANEL_SERVICE_SECRET     — service account secret
 */
import { mixpanelToken, track, trackNamed, setUserProfile } from './mixpanelTrack.js';

export const VERSION = '46A';

const FUNNEL_STEPS = ['project_create', 'project_save', 'project_run', 'project_share'];

function svcCreds() {
  return {
    user: String(process.env.MIXPANEL_SERVICE_USER || '').trim(),
    secret: String(process.env.MIXPANEL_SERVICE_SECRET || '').trim(),
    projectId: String(process.env.MIXPANEL_PROJECT_ID || '').trim(),
  };
}

function hasService() {
  const c = svcCreds();
  return !!(c.user && c.secret && c.projectId);
}

function basicAuthHeader() {
  const c = svcCreds();
  return 'Basic ' + Buffer.from(c.user + ':' + c.secret).toString('base64');
}

function ymd(d) {
  return d.toISOString().slice(0, 10);
}

/** Raw export last N days (JSONL) — Free plan OK */
export async function exportEvents({ days = 7, limit = 5000, eventNames } = {}) {
  if (!hasService()) {
    return {
      ok: false,
      error:
        'Need MIXPANEL_SERVICE_USER + MIXPANEL_SERVICE_SECRET + MIXPANEL_PROJECT_ID for export/stats',
    };
  }
  const to = new Date();
  const from = new Date(Date.now() - Math.max(1, days) * 86400000);
  const c = svcCreds();
  const params = new URLSearchParams({
    project_id: c.projectId,
    from_date: ymd(from),
    to_date: ymd(to),
    limit: String(Math.min(limit, 100000)),
  });
  if (eventNames && eventNames.length) {
    params.set('event', JSON.stringify(eventNames));
  }
  const url = 'https://data.mixpanel.com/api/2.0/export?' + params.toString();
  try {
    const res = await fetch(url, {
      headers: { Authorization: basicAuthHeader(), Accept: 'text/plain' },
    });
    const text = await res.text();
    if (!res.ok) {
      return { ok: false, error: text.slice(0, 300) || String(res.status), status: res.status };
    }
    const events = [];
    for (const line of text.split('\n')) {
      const s = line.trim();
      if (!s) continue;
      try {
        events.push(JSON.parse(s));
      } catch (_) {}
      if (events.length >= limit) break;
    }
    return { ok: true, events, from: ymd(from), to: ymd(to), count: events.length };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

function aggregate(events) {
  const byEvent = new Map();
  const users = new Set();
  const today = ymd(new Date());
  let todayCount = 0;
  const usersToday = new Set();

  for (const e of events) {
    const name = e.event || 'unknown';
    byEvent.set(name, (byEvent.get(name) || 0) + 1);
    const id = e.properties?.distinct_id || e.properties?.$user_id;
    if (id) users.add(String(id));
    const t = e.properties?.time;
    if (t) {
      const day = new Date(t * 1000).toISOString().slice(0, 10);
      if (day === today) {
        todayCount++;
        if (id) usersToday.add(String(id));
      }
    }
  }

  const top = [...byEvent.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([name, count]) => ({ name, count }));

  return {
    total: events.length,
    uniqueUsers: users.size,
    todayCount,
    uniqueToday: usersToday.size,
    top,
    byEvent: Object.fromEntries(byEvent),
  };
}

function funnelFromEvents(events) {
  // Per-user ordered presence of funnel steps (any order counts for conversion approx)
  const byUser = new Map();
  for (const e of events) {
    const name = e.event;
    if (!FUNNEL_STEPS.includes(name)) continue;
    const id = String(e.properties?.distinct_id || 'anon');
    if (!byUser.has(id)) byUser.set(id, new Set());
    byUser.get(id).add(name);
  }
  const totals = {};
  for (const step of FUNNEL_STEPS) {
    let n = 0;
    for (const set of byUser.values()) if (set.has(step)) n++;
    totals[step] = n;
  }
  // sequential conversion: users who have all steps up to i
  const seq = [];
  for (let i = 0; i < FUNNEL_STEPS.length; i++) {
    const need = FUNNEL_STEPS.slice(0, i + 1);
    let n = 0;
    for (const set of byUser.values()) {
      if (need.every((s) => set.has(s))) n++;
    }
    const prev = i === 0 ? Math.max(n, 1) : seq[i - 1].users || 1;
    seq.push({
      step: FUNNEL_STEPS[i],
      users: n,
      convFromStart: totals[FUNNEL_STEPS[0]] ? Math.round((n / totals[FUNNEL_STEPS[0]]) * 1000) / 10 : 0,
      convFromPrev: i === 0 ? 100 : Math.round((n / prev) * 1000) / 10,
    });
  }
  return { totals, seq, usersInFunnel: byUser.size };
}

/** Soft cohorts from export (Free has no saved cohorts API) */
function softCohorts(events) {
  const java = new Set();
  const python = new Set();
  const chart = new Set();
  const creators = new Set();
  for (const e of events) {
    const id = String(e.properties?.distinct_id || '');
    if (!id) continue;
    if (e.event === 'codetest' && /java/i.test(String(e.properties?.lang || e.properties?.command || ''))) {
      java.add(id);
    }
    if (e.event === 'codetest' && /python|py/i.test(String(e.properties?.lang || ''))) {
      python.add(id);
    }
    if (e.event === 'chart') chart.add(id);
    if (e.event === 'project_create') creators.add(id);
  }
  return [
    { name: 'Ran Java codetest', size: java.size },
    { name: 'Ran Python codetest', size: python.size },
    { name: 'Used chart', size: chart.size },
    { name: 'Created project', size: creators.size },
  ];
}

// In-memory alert thresholds (founder)
const alertState = {
  thresholds: {}, // event -> min count per day
  lastNotify: {},
};

export async function handleMixpanelMaster(ctx, raw) {
  const t = String(raw || '').trim();

  if (/^\/?mixpanel\s+stats\b/i.test(t)) {
    await ctx.reply('Fetching Mixpanel stats (export last 7d)...');
    const exp = await exportEvents({ days: 7, limit: 8000 });
    if (!exp.ok) {
      await ctx.reply('stats failed: ' + exp.error);
      return true;
    }
    const a = aggregate(exp.events);
    await ctx.reply(
      [
        'Mixpanel stats · ' + VERSION,
        'Range: ' + exp.from + ' -> ' + exp.to,
        'Events exported: ' + a.total,
        'Unique users: ' + a.uniqueUsers,
        'Today events: ' + a.todayCount,
        'Today unique: ' + a.uniqueToday,
        '',
        'Top events:',
        ...a.top.slice(0, 5).map((x, i) => i + 1 + '. ' + x.name + ' · ' + x.count),
      ].join('\n')
    );
    return true;
  }

  if (/^\/?mixpanel\s+top-?events?\b/i.test(t)) {
    await ctx.reply('Top events...');
    const exp = await exportEvents({ days: 7, limit: 8000 });
    if (!exp.ok) {
      await ctx.reply('top-events failed: ' + exp.error);
      return true;
    }
    const a = aggregate(exp.events);
    await ctx.reply(
      ['Mixpanel top-events (7d)', ...a.top.slice(0, 5).map((x, i) => i + 1 + '. ' + x.name + ' · ' + x.count)].join(
        '\n'
      )
    );
    return true;
  }

  if (/^\/?mixpanel\s+funnel-?data\b/i.test(t)) {
    await ctx.reply('Funnel create->save->run->share...');
    const exp = await exportEvents({
      days: 14,
      limit: 10000,
      eventNames: FUNNEL_STEPS,
    });
    if (!exp.ok) {
      await ctx.reply('funnel-data failed: ' + exp.error);
      return true;
    }
    const f = funnelFromEvents(exp.events);
    const lines = [
      'Project Funnel · ' + VERSION,
      'Users touching funnel: ' + f.usersInFunnel,
      '',
    ];
    for (const s of f.seq) {
      lines.push(
        s.step +
          ': ' +
          s.users +
          ' users · ' +
          s.convFromStart +
          '% from create · ' +
          s.convFromPrev +
          '% from prev'
      );
    }
    lines.push('', '(Approx from export; Free tier has no Query Funnel API)');
    await ctx.reply(lines.join('\n'));
    return true;
  }

  if (/^\/?mixpanel\s+export\b/i.test(t)) {
    await ctx.reply('Exporting recent events...');
    const exp = await exportEvents({ days: 2, limit: 40 });
    if (!exp.ok) {
      await ctx.reply('export failed: ' + exp.error);
      return true;
    }
    const lines = exp.events.slice(0, 25).map((e) => {
      const id = e.properties?.distinct_id || '';
      const time = e.properties?.time
        ? new Date(e.properties.time * 1000).toISOString().slice(0, 16)
        : '';
      return (e.event || '?') + ' | ' + id + ' | ' + time;
    });
    await ctx.reply(
      ['Mixpanel export (sample)', 'count=' + exp.count, '', ...lines].join('\n').slice(0, 3900)
    );
    return true;
  }

  if (/^\/?mixpanel\s+cohorts\b/i.test(t)) {
    await ctx.reply('Soft cohorts from export (Free: no saved cohorts API)...');
    const exp = await exportEvents({ days: 14, limit: 8000 });
    if (!exp.ok) {
      await ctx.reply('cohorts failed: ' + exp.error);
      return true;
    }
    const c = softCohorts(exp.events);
    await ctx.reply(
      ['Soft cohorts · ' + VERSION, ...c.map((x) => '• ' + x.name + ': ' + x.size)].join('\n')
    );
    return true;
  }

  if (/^\/?mixpanel\s+profile\b/i.test(t)) {
    const r = await setUserProfile(ctx.from?.id, {
      $name: ctx.from?.first_name || 'Founder',
      username: ctx.from?.username || '',
      role: 'founder',
    });
    await ctx.reply(
      r.ok
        ? 'Profile updated for distinct_id=' + ctx.from?.id
        : 'Profile failed: ' + (r.error || r.reason || 'token?')
    );
    return true;
  }

  // mixpanel alerts set project_create 1
  // mixpanel alerts check
  if (/^\/?mixpanel\s+alerts?\b/i.test(t)) {
    const setM = t.match(/alerts?\s+set\s+(\w+)\s+(\d+)/i);
    if (setM) {
      const ev = setM[1];
      const n = Number(setM[2]);
      alertState.thresholds[ev] = n;
      await ctx.reply(
        'Local alert set: if daily count of "' +
          ev +
          '" < ' +
          n +
          ' → notify on mixpanel alerts check\n(Free tier has no Mixpanel cloud alerts)'
      );
      return true;
    }
    if (/check/i.test(t) || Object.keys(alertState.thresholds).length) {
      const exp = await exportEvents({ days: 1, limit: 5000 });
      if (!exp.ok) {
        await ctx.reply('alerts check failed: ' + exp.error);
        return true;
      }
      const a = aggregate(exp.events);
      const lines = ['Alert check (today in export window)'];
      const th = alertState.thresholds;
      if (!Object.keys(th).length) {
        lines.push('No thresholds. Set: mixpanel alerts set project_create 1');
      }
      for (const [ev, min] of Object.entries(th)) {
        const count = a.byEvent[ev] || 0;
        const ok = count >= min;
        lines.push((ok ? 'OK' : 'LOW') + ' ' + ev + ': ' + count + ' (min ' + min + ')');
        if (!ok) {
          lines.push('-> Founder notice: ' + ev + ' below threshold');
        }
      }
      await ctx.reply(lines.join('\n'));
      return true;
    }
    await ctx.reply(
      [
        'mixpanel alerts (local, Free-safe)',
        '• mixpanel alerts set project_create 1',
        '• mixpanel alerts check',
      ].join('\n')
    );
    return true;
  }

  if (/^\/?mixpanel\s+help\b|^\/?lab46\b/i.test(t)) {
    await ctx.reply(
      [
        'Mixpanel Master · ' + VERSION,
        'Track: auto funnel events + bot_command',
        '• mixpanel / mixpanel test',
        '• mixpanel stats',
        '• mixpanel top-events',
        '• mixpanel funnel-data',
        '• mixpanel export',
        '• mixpanel cohorts (soft)',
        '• mixpanel profile',
        '• mixpanel alerts set <event> <min>',
        '• mixpanel alerts check',
        '',
        'Service Account env needed for stats/export.',
      ].join('\n')
    );
    return true;
  }

  return false;
}

/** Map user text to named Mixpanel event */
export function funnelEventFromText(text) {
  const t = String(text || '').trim().toLowerCase();
  if (/^\/?project\s+create\b/.test(t)) return 'project_create';
  if (/^\/?project\s+save\b/.test(t)) return 'project_save';
  if (/^\/?project\s+run\b/.test(t)) return 'project_run';
  if (/^\/?project\s+share\b/.test(t)) return 'project_share';
  if (/^\/?codetest2?\b/.test(t)) return t.startsWith('codetest2') ? 'codetest2' : 'codetest';
  if (/^\/?chart\b/.test(t)) return 'chart';
  if (/^\/?share\b/.test(t)) return 'share_code';
  if (/^\/?save\b/.test(t)) return 'code_save';
  return null;
}
