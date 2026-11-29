/**
 * 44D · Bot remote-controls OnlineCompiler "projects"
 * OC has no full IDE project API — we store projects in Supabase/memory
 * and execute/share via OnlineCompiler run + share APIs.
 *
 * Commands:
 *  project create | name | lang
 *  project list
 *  project open | id
 *  project run | id
 *  project save | id | code
 *  project share | id
 */
import { ocRunCode, ocFetch, ocShareSubmission } from './codeLabOcClient.js';
import { LANG_MAP } from './codeLab.js';

export const VERSION = '44D-projects';

const mem = new Map(); // id -> project

function newId() {
  return 'proj_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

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

function compilerFor(lang) {
  const k = String(lang || 'python').toLowerCase();
  return LANG_MAP[k] || LANG_MAP.python || 'python-3.14';
}

export async function projectCreate({ userId, name, lang }) {
  const id = newId();
  const row = {
    id,
    user_id: String(userId || ''),
    name: String(name || 'Untitled').slice(0, 80),
    lang: String(lang || 'python').toLowerCase(),
    compiler: compilerFor(lang),
    code: defaultStub(lang),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const client = await sb();
  if (client) {
    try {
      const { error } = await client.from('queen_code_projects').insert({
        id: row.id,
        user_id: row.user_id,
        name: row.name,
        lang: row.lang,
        compiler: row.compiler,
        code: row.code,
        created_at: row.created_at,
        updated_at: row.updated_at,
      });
      if (!error) return { ok: true, project: row, persisted: true };
    } catch (_) {}
  }
  mem.set(id, row);
  return { ok: true, project: row, persisted: false };
}

export async function projectList(userId) {
  const client = await sb();
  if (client) {
    try {
      const { data, error } = await client
        .from('queen_code_projects')
        .select('id,name,lang,updated_at')
        .eq('user_id', String(userId))
        .order('updated_at', { ascending: false })
        .limit(30);
      if (!error && data) return { ok: true, items: data, persisted: true };
    } catch (_) {}
  }
  const items = [...mem.values()]
    .filter((p) => p.user_id === String(userId))
    .map((p) => ({ id: p.id, name: p.name, lang: p.lang, updated_at: p.updated_at }));
  return { ok: true, items, persisted: false };
}

export async function projectGet(id) {
  const client = await sb();
  if (client) {
    try {
      const { data } = await client
        .from('queen_code_projects')
        .select('*')
        .eq('id', String(id))
        .maybeSingle();
      if (data) return data;
    } catch (_) {}
  }
  return mem.get(String(id)) || null;
}

export async function projectSave({ id, code }) {
  const p = await projectGet(id);
  if (!p) return { ok: false, error: 'Project not found: ' + id };
  const next = {
    ...p,
    code: String(code || '').slice(0, 100000),
    updated_at: new Date().toISOString(),
  };
  const client = await sb();
  if (client) {
    try {
      const { error } = await client
        .from('queen_code_projects')
        .update({ code: next.code, updated_at: next.updated_at })
        .eq('id', id);
      if (!error) return { ok: true, project: next, persisted: true };
    } catch (_) {}
  }
  mem.set(String(id), next);
  return { ok: true, project: next, persisted: false };
}

export async function projectRun(id) {
  const p = await projectGet(id);
  if (!p) return { ok: false, error: 'Project not found' };
  const r = await ocRunCode({
    compiler: p.compiler || compilerFor(p.lang),
    code: p.code || '',
  });
  if (!r.ok) return { ok: false, error: r.error || 'run failed', project: p };
  return {
    ok: true,
    project: p,
    stdout: String(r.data?.output || '').slice(0, 2000),
    stderr: String(r.data?.error || '').slice(0, 800),
    exitCode: r.data?.exit_code,
    pass: r.data?.exit_code === 0,
  };
}

export async function projectShare(id) {
  const p = await projectGet(id);
  if (!p) return { ok: false, error: 'Project not found' };

  // Create submission via run-tests then share receipt
  const judged = await ocFetch('/api/run-tests/', {
    method: 'POST',
    body: {
      compiler: p.compiler || compilerFor(p.lang),
      code: p.code || '',
      tests: [{ input: '', expected_output: '\n' }],
      checker: 'trim',
    },
  });
  const subId = judged.data?.submission;
  let url = null;
  if (subId && judged.ok) {
    const sh = await ocShareSubmission(subId);
    if (sh.ok) url = sh.data?.url || sh.data?.share_url || null;
  }
  return {
    ok: true,
    project: p,
    submission: subId || null,
    shareUrl: url,
    note: url
      ? 'Public receipt link (~90 days Free). Source stays in bot project store.'
      : 'Receipt share unavailable; project id is in bot (Telegram) store.',
  };
}

function defaultStub(lang) {
  const k = String(lang || 'python').toLowerCase();
  if (k === 'js' || k === 'javascript' || k === 'node') return 'console.log("hello from project")';
  if (k === 'java')
    return 'public class Main {\n  public static void main(String[] args) {\n    System.out.println("hello");\n  }\n}';
  if (k === 'sql' || k === 'sqlite') return 'SELECT 1 AS ok;';
  return 'print("hello from project")\n';
}

export async function handleProjects(ctx, raw) {
  const uid = ctx.from?.id;
  const t = String(raw || '').trim();

  if (/^\/?project\s+list\b/i.test(t)) {
    const r = await projectList(uid);
    const items = r.items || [];
    if (!items.length) {
      await ctx.reply('No projects.\nCreate: project create | My Game | python');
      return true;
    }
    const lines = ['📁 *Projects*', r.persisted ? '' : '_(memory — SQL table optional)_', ''];
    for (const p of items) {
      lines.push('• `' + p.id + '` · ' + p.name + ' · ' + (p.lang || ''));
    }
    await ctx.reply(lines.filter((x) => x !== null).join('\n'), { parse_mode: 'Markdown' });
    return true;
  }

  if (/^\/?project\s+create\b/i.test(t)) {
    const rest = t.replace(/^\/?project\s+create\s*/i, '').replace(/^[|\-:]\s*/, '');
    const parts = rest.split('|').map((s) => s.trim());
    const name = parts[0] || 'Untitled';
    const lang = parts[1] || 'python';
    const r = await projectCreate({ userId: uid, name, lang });
    await ctx.reply(
      [
        '✅ Project created',
        'ID: `' + r.project.id + '`',
        'Name: ' + r.project.name,
        'Lang: ' + r.project.lang + ' · ' + r.project.compiler,
        r.persisted ? 'Stored: Supabase' : 'Stored: memory (add table queen_code_projects)',
        '',
        'Save code: project save | ' + r.project.id + ' | print(1)',
        'Run: project run | ' + r.project.id,
        'Share: project share | ' + r.project.id,
      ].join('\n'),
      { parse_mode: 'Markdown' }
    );
    return true;
  }

  if (/^\/?project\s+open\b/i.test(t)) {
    const id = t.replace(/^\/?project\s+open\s*/i, '').replace(/^[|\-:]\s*/, '').trim().split(/\s+/)[0];
    const p = await projectGet(id);
    if (!p) {
      await ctx.reply('Not found: ' + id);
      return true;
    }
    await ctx.reply(
      [
        '📁 `' + p.id + '`',
        p.name + ' · ' + p.lang,
        '',
        '```',
        String(p.code || '').slice(0, 2800),
        '```',
      ].join('\n'),
      { parse_mode: 'Markdown' }
    );
    return true;
  }

  if (/^\/?project\s+save\b/i.test(t)) {
    const rest = t.replace(/^\/?project\s+save\s*/i, '').replace(/^[|\-:]\s*/, '');
    const parts = rest.split('|').map((s) => s.trim());
    const id = parts[0];
    const code = parts.slice(1).join('|').trim();
    const r = await projectSave({ id, code });
    if (!r.ok) {
      await ctx.reply('❌ ' + r.error);
      return true;
    }
    await ctx.reply('💾 Saved `' + id + '` (' + (r.persisted ? 'Supabase' : 'memory') + ')');
    return true;
  }

  if (/^\/?project\s+run\b/i.test(t)) {
    const id = t.replace(/^\/?project\s+run\s*/i, '').replace(/^[|\-:]\s*/, '').trim().split(/[\s|]+/)[0];
    await ctx.reply('▶️ Running project…');
    const r = await projectRun(id);
    if (!r.ok) {
      await ctx.reply('❌ ' + r.error);
      return true;
    }
    await ctx.reply(
      [
        r.pass ? '✅ PASS' : '❌ FAIL',
        'Project: `' + r.project.id + '` · ' + r.project.name,
        r.stdout ? '```\n' + r.stdout + '\n```' : '_no stdout_',
        r.stderr ? 'err: ' + r.stderr : null,
      ]
        .filter(Boolean)
        .join('\n'),
      { parse_mode: 'Markdown' }
    );
    return true;
  }

  if (/^\/?project\s+share\b/i.test(t)) {
    const id = t.replace(/^\/?project\s+share\s*/i, '').replace(/^[|\-:]\s*/, '').trim().split(/\s+/)[0];
    await ctx.reply('🔗 Sharing…');
    const r = await projectShare(id);
    if (!r.ok) {
      await ctx.reply('❌ ' + r.error);
      return true;
    }
    await ctx.reply(
      [
        '🔗 Project `' + r.project.id + '`',
        r.shareUrl || '_(no public receipt url)_',
        r.submission ? 'Submission: `' + r.submission + '`' : null,
        r.note,
      ]
        .filter(Boolean)
        .join('\n'),
      { parse_mode: 'Markdown' }
    );
    return true;
  }

  await ctx.reply(
    [
      '📁 *Projects · ' + VERSION + '*',
      '• project create | Name | python',
      '• project list',
      '• project open | proj_xxx',
      '• project save | proj_xxx | code',
      '• project run | proj_xxx',
      '• project share | proj_xxx',
      '',
      '_Bot stores projects; OnlineCompiler runs/shares. No manual site clicks._',
    ].join('\n'),
    { parse_mode: 'Markdown' }
  );
  return true;
}
