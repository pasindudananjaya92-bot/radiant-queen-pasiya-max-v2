/**
 * Wave 44A — Code Lab
 * Write → run in remote sandbox → PASS/FAIL report (Founder only)
 *
 * Providers (auto):
 * 1) OnlineCompiler.io — 100k free runs/mo (preferred for short tests)
 * 2) E2B — optional if E2B_API_KEY set (full Linux sandbox)
 *
 * Env:
 *   ONLINECOMPILER_API_KEY  (or CODE_RUN_API_KEY)
 *   E2B_API_KEY             (optional)
 *   CODE_RUN_PROVIDER=auto|onlinecompiler|e2b
 */
export const VERSION = '44A';

function adminId() {
  return String(process.env.ADMIN_ID || process.env.FOUNDER_ID || '').trim();
}

export function isFounderCtx(ctx) {
  const id = String(ctx && ctx.from ? ctx.from.id : '');
  const a = adminId();
  return !!(a && id && id === a);
}

const LANG_MAP = {
  js: 'nodejs-24',
  javascript: 'nodejs-24',
  node: 'nodejs-24',
  nodejs: 'nodejs-24',
  ts: 'typescript-deno',
  typescript: 'typescript-deno',
  deno: 'typescript-deno',
  py: 'python-3.14',
  python: 'python-3.14',
  python3: 'python-3.14',
  rb: 'ruby-4.0',
  ruby: 'ruby-4.0',
  go: 'go-1.26',
  java: 'openjdk-25',
  c: 'gcc-15',
  cpp: 'g++-15',
  'c++': 'g++-15',
  rs: 'rust-1.93',
  rust: 'rust-1.93',
  php: 'php-8.5',
  sh: 'bash-5.2',
  bash: 'bash-5.2',
};

export function detectLang(text, explicit) {
  if (explicit) {
    const k = String(explicit).toLowerCase().trim();
    if (LANG_MAP[k]) return { key: k, compiler: LANG_MAP[k] };
  }
  const t = String(text || '');
  const fence = t.match(/```(\w+)/);
  if (fence && LANG_MAP[fence[1].toLowerCase()]) {
    const k = fence[1].toLowerCase();
    return { key: k, compiler: LANG_MAP[k] };
  }
  if (/\bdef\s+\w+\s*\(|print\s*\(|import\s+\w+/i.test(t) && !/console\.log|require\(|=>/.test(t)) {
    return { key: 'python', compiler: LANG_MAP.python };
  }
  return { key: 'js', compiler: LANG_MAP.js };
}

export function extractCode(raw) {
  const t = String(raw || '').trim();
  const fence = t.match(/```(?:\w+)?\s*([\s\S]*?)```/);
  if (fence) return fence[1].trim();
  // codetest js | code...
  const pipe = t.match(
    /^(?:\/?(?:codetest|run|code\s*lab|codelab)|run\s+code|test\s+code)(?:\s+(\w+))?\s*[|\-:]?\s*([\s\S]+)$/i
  );
  if (pipe && pipe[2]) return pipe[2].replace(/^```\w*\n?/, '').replace(/```$/, '').trim();
  // strip command prefix only
  return t
    .replace(/^\/?(?:codetest|run|code\s*lab|codelab|run\s+code|test\s+code)(?:\s+\w+)?\s*/i, '')
    .replace(/^[|\-:]\s*/, '')
    .trim();
}

export function parseCodeLabIntent(text) {
  const t = String(text || '').trim();
  if (
    /^\/?(codetest|codelab|code\s*lab)\b/i.test(t) ||
    /^run\s+code\b/i.test(t) ||
    /^test\s+code\b/i.test(t)
  ) {
    const langM = t.match(
      /^(?:\/?(?:codetest|codelab|code\s*lab)|run\s+code|test\s+code)\s+(\w+)\b/i
    );
    const lang = langM ? langM[1] : null;
    const code = extractCode(t);
    return { id: 'code_lab', args: { lang, code, raw: t } };
  }
  return null;
}

async function runOnlineCompiler({ compiler, code, stdin }) {
  const key =
    process.env.ONLINECOMPILER_API_KEY ||
    process.env.CODE_RUN_API_KEY ||
    process.env.JUDGE0_API_KEY ||
    '';
  if (!key) {
    return { ok: false, error: 'ONLINECOMPILER_API_KEY missing — get free key at api.onlinecompiler.io' };
  }

  const res = await fetch('https://api.onlinecompiler.io/api/run-code-sync/', {
    method: 'POST',
    headers: {
      Authorization: key, // bare key, no Bearer
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      compiler,
      code,
      input: stdin || '',
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      ok: false,
      error:
        String(data?.detail || data?.error || data?.message || res.status).slice(0, 300) +
        ' (compiler=' +
        compiler +
        ')',
      provider: 'onlinecompiler',
    };
  }

  const stdout = String(data.output ?? data.stdout ?? '').slice(0, 3500);
  const stderr = String(data.error ?? data.stderr ?? data.compile_output ?? '').slice(0, 2000);
  const exit = data.exit_code != null ? Number(data.exit_code) : data.status === 'success' ? 0 : 1;
  const timedOut = !!data.timeout;
  return {
    ok: true,
    provider: 'onlinecompiler',
    stdout,
    stderr,
    exitCode: exit,
    timedOut,
    time: data.time || data.total || null,
    memory: data.memory || null,
    pass: exit === 0 && !timedOut,
  };
}

/** Minimal E2B via REST (optional) — write file + run node/python */
async function runE2B({ langKey, code }) {
  const key = process.env.E2B_API_KEY || '';
  if (!key) return { ok: false, error: 'E2B_API_KEY missing' };

  // Create sandbox
  const create = await fetch('https://api.e2b.app/sandboxes', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': key,
    },
    body: JSON.stringify({
      templateID: process.env.E2B_TEMPLATE || 'base',
      timeout: 60,
      allow_internet_access: false,
    }),
  });
  const created = await create.json().catch(() => ({}));
  if (!create.ok) {
    return {
      ok: false,
      error: 'E2B create: ' + String(created?.message || create.status).slice(0, 200),
      provider: 'e2b',
    };
  }
  const sandboxId = created.sandboxID || created.sandboxId || created.id;
  const access = created.envdAccessToken || created.accessToken;

  try {
    // Prefer code-interpreter style if available via commands API
    const isPy = langKey === 'python' || langKey === 'py' || langKey === 'python3';
    const filename = isPy ? '/home/user/main.py' : '/home/user/main.js';
    const runCmd = isPy ? `python3 ${filename}` : `node ${filename}`;

    // Write via envd filesystem API (common pattern)
    const writeUrl = `https://api.e2b.app/sandboxes/${sandboxId}/files?path=${encodeURIComponent(filename)}`;
    await fetch(writeUrl, {
      method: 'POST',
      headers: {
        'X-API-Key': key,
        'Content-Type': 'application/octet-stream',
        ...(access ? { 'X-Access-Token': access } : {}),
      },
      body: code,
    }).catch(() => null);

    const cmdRes = await fetch(`https://api.e2b.app/sandboxes/${sandboxId}/commands`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': key,
        ...(access ? { 'X-Access-Token': access } : {}),
      },
      body: JSON.stringify({ command: runCmd, timeout: 20 }),
    });
    const cmdData = await cmdRes.json().catch(() => ({}));
    const stdout = String(cmdData.stdout || cmdData.output || '').slice(0, 3500);
    const stderr = String(cmdData.stderr || cmdData.error || '').slice(0, 2000);
    const exitCode = cmdData.exitCode != null ? Number(cmdData.exitCode) : cmdRes.ok ? 0 : 1;

    return {
      ok: true,
      provider: 'e2b',
      stdout,
      stderr,
      exitCode,
      timedOut: false,
      pass: exitCode === 0 && !stderr,
    };
  } finally {
    try {
      await fetch(`https://api.e2b.app/sandboxes/${sandboxId}`, {
        method: 'DELETE',
        headers: { 'X-API-Key': key },
      });
    } catch (_) {}
  }
}

export async function runInSandbox({ code, lang, stdin }) {
  const src = String(code || '').trim();
  if (!src || src.length < 2) {
    return { ok: false, error: 'No code to run. Example:\ncodetest js | console.log(1+1)' };
  }
  if (src.length > 80000) {
    return { ok: false, error: 'Code too large (max ~80KB)' };
  }

  const { key: langKey, compiler } = detectLang(src, lang);
  const provider = (process.env.CODE_RUN_PROVIDER || 'auto').toLowerCase();

  const tryOC = provider === 'auto' || provider === 'onlinecompiler';
  const tryE2B = provider === 'auto' || provider === 'e2b';

  let last = null;
  if (tryOC && (process.env.ONLINECOMPILER_API_KEY || process.env.CODE_RUN_API_KEY || process.env.JUDGE0_API_KEY)) {
    last = await runOnlineCompiler({ compiler, code: src, stdin });
    if (last.ok) return { ...last, lang: langKey, compiler };
  }
  if (tryE2B && process.env.E2B_API_KEY) {
    last = await runE2B({ langKey, code: src });
    if (last.ok) return { ...last, lang: langKey, compiler: langKey };
  }

  if (!process.env.ONLINECOMPILER_API_KEY && !process.env.CODE_RUN_API_KEY && !process.env.E2B_API_KEY) {
    return {
      ok: false,
      error:
        'No sandbox key. Free option: sign up at https://api.onlinecompiler.io → set ONLINECOMPILER_API_KEY in Vercel (100k runs/mo). Optional: E2B_API_KEY.',
    };
  }

  return last || { ok: false, error: 'All providers failed' };
}

export function formatReport(result, { code, lang } = {}) {
  if (!result) return 'No result';
  if (!result.ok && result.error && result.exitCode == null) {
    return '🧪 *Code Lab · ' + VERSION + '*\n❌ Setup / provider error\n' + result.error;
  }

  const pass = !!result.pass;
  const lines = [
    '🧪 *Code Lab · ' + VERSION + '*',
    pass ? '✅ PASS' : '❌ FAIL',
    'Lang: ' + (result.lang || lang || '?') + (result.compiler ? ' · ' + result.compiler : ''),
    'Provider: ' + (result.provider || '?'),
    'Exit: ' + (result.exitCode != null ? result.exitCode : '?'),
  ];
  if (result.time) lines.push('Time: ' + result.time);
  if (result.timedOut) lines.push('⏱ Timed out');
  lines.push('');
  if (result.stdout) {
    lines.push('*stdout*');
    lines.push('```');
    lines.push(String(result.stdout).slice(0, 2500));
    lines.push('```');
  }
  if (result.stderr) {
    lines.push('*stderr*');
    lines.push('```');
    lines.push(String(result.stderr).slice(0, 1500));
    lines.push('```');
  }
  if (!result.stdout && !result.stderr && pass) {
    lines.push('_No output (exit 0)_');
  }
  lines.push('');
  lines.push('_Founder-only · remote sandbox · not production deploy_');
  return lines.join('\n');
}

export async function handleCodeLab(ctx, rawText) {
  if (!isFounderCtx(ctx)) {
    await ctx.reply('Code Lab is founder-only.');
    return true;
  }
  const t = String(rawText || ctx.message?.text || '').trim();
  if (/^\/?(codetest|codelab|code\s*lab)\s*$/i.test(t) || /^run\s+code\s*$/i.test(t)) {
    await ctx.reply(helpText(), { parse_mode: 'Markdown' });
    return true;
  }
  const langM = t.match(
    /^(?:\/?(?:codetest|codelab|code\s*lab)|run\s+code|test\s+code)\s+(\w+)\b/i
  );
  const lang = langM ? langM[1] : null;
  const code = extractCode(t);
  await ctx.reply('🧪 Running in sandbox…');
  const result = await runInSandbox({ code, lang });
  const report = formatReport(result, { code, lang });
  await ctx.reply(report, { parse_mode: 'Markdown' });
  return true;
}

export function helpText() {
  return [
    '🧪 *Code Lab · ' + VERSION + '*',
    'Bot writes/runs code in a *remote sandbox* and reports PASS/FAIL.',
    '',
    '• `codetest js | console.log(1+1)`',
    '• `codetest python | print(2+2)`',
    '• `/codetest` + fenced ```js code ```',
    '• `run code js | ...`',
    '',
    '*Free sandbox (recommended)*',
    'OnlineCompiler.io — 100k runs/mo, no card',
    '→ https://api.onlinecompiler.io → API key',
    '→ Vercel env: `ONLINECOMPILER_API_KEY`',
    '',
    '*Optional*',
    '`E2B_API_KEY` — full Linux microVM',
    '`CODE_RUN_PROVIDER=auto|onlinecompiler|e2b`',
    '',
    '_Not GitHub Codespaces. Not production deploy. Founder only._',
  ].join('\n');
}
