/**
 * Wave 44C — Code Lab · Languages + Judging + Stored Problems
 * OnlineCompiler.io FREE plan only (no Pro PostgreSQL / Exam Day).
 * Keeps: codetest js | …  and  codetest python | …
 */
export const VERSION = '44C1';

function adminId() {
  return String(process.env.ADMIN_ID || process.env.FOUNDER_ID || '').trim();
}

export function isFounderCtx(ctx) {
  const id = String(ctx && ctx.from ? ctx.from.id : '');
  const a = adminId();
  return !!(a && id && id === a);
}

function apiKey() {
  return (
    process.env.ONLINECOMPILER_API_KEY ||
    process.env.CODE_RUN_API_KEY ||
    process.env.JUDGE0_API_KEY ||
    ''
  );
}

const BASE = 'https://api.onlinecompiler.io';

/** All free-plan compiler ids (Nov 2026 list) */
export const LANG_MAP = {
  // JS / TS
  js: 'nodejs-24',
  javascript: 'nodejs-24',
  node: 'nodejs-24',
  nodejs: 'nodejs-24',
  ts: 'typescript-deno',
  typescript: 'typescript-deno',
  deno: 'typescript-deno',
  // Python
  py: 'python-3.14',
  python: 'python-3.14',
  python3: 'python-3.14',
  pandas: 'python-3.14-pandas2',
  // SQL
  sql: 'sqlite-3',
  sqlite: 'sqlite-3',
  duckdb: 'duckdb-1.5',
  // C family
  c: 'gcc-15',
  cpp: 'g++-15',
  'c++': 'g++-15',
  cxx: 'g++-15',
  cpp20: 'g++-15-cpp20',
  // JVM / .NET
  java: 'openjdk-25',
  csharp: 'dotnet-csharp-10',
  cs: 'dotnet-csharp-10',
  fsharp: 'dotnet-fsharp-10',
  fs: 'dotnet-fsharp-10',
  vb: 'dotnet-vbnet-10',
  // Scripting
  php: 'php-8.5',
  ruby: 'ruby-4.0',
  rb: 'ruby-4.0',
  perl: 'perl-5.44',
  pl: 'perl-5.44',
  lua: 'lua-5.5',
  bash: 'bash-5.2',
  sh: 'bash-5.2',
  shell: 'bash-5.2',
  powershell: 'powershell-7.6',
  ps1: 'powershell-7.6',
  // Systems
  go: 'go-1.26',
  golang: 'go-1.26',
  rust: 'rust-1.93',
  rs: 'rust-1.93',
  zig: 'zig-0.17',
  nim: 'nim-2.2',
  crystal: 'crystal-1.22',
  d: 'ldc-1.43',
  // Functional
  haskell: 'haskell-9.12',
  hs: 'haskell-9.12',
  ocaml: 'ocaml-5.4',
  ml: 'ocaml-5.4',
  lisp: 'sbcl-2.6',
  sbcl: 'sbcl-2.6',
  clojure: 'clojure-1.12',
  clj: 'clojure-1.12',
  erlang: 'erlang-29',
  elixir: 'elixir-1.20',
  racket: 'racket-9.3',
  // Mobile / other
  kotlin: 'kotlin-2.4',
  kt: 'kotlin-2.4',
  swift: 'swift-6.4',
  dart: 'dart-3.13',
  r: 'r-4.6',
  julia: 'julia-1.13',
  jl: 'julia-1.13',
  scala: 'scala-3.10',
  groovy: 'groovy-6.0',
  pascal: 'fpc-3.2',
  pas: 'fpc-3.2',
  fortran: 'gfortran-15',
  f90: 'gfortran-15',
  cobol: 'gnucobol-3.2',
  asm: 'nasm-3',
  nasm: 'nasm-3',
  octave: 'octave-11',
  matlab: 'octave-11',
  basic: 'fbc-1.10',
  freebasic: 'fbc-1.10',
  ada: 'gnat-15',
  objc: 'clang-objc-21',
  prolog: 'swipl-10',
};

export const CHECKERS = ['trim', 'exact', 'tokens', 'float', 'rows', 'table', 'table_ordered'];

export function detectLang(text, explicit) {
  if (explicit) {
    const k = String(explicit).toLowerCase().trim();
    if (LANG_MAP[k]) return { key: k, compiler: LANG_MAP[k] };
    // allow raw compiler id
    if (Object.values(LANG_MAP).includes(k)) return { key: k, compiler: k };
  }
  const t = String(text || '');
  const fence = t.match(/```(\w+)/);
  if (fence) {
    const k = fence[1].toLowerCase();
    if (LANG_MAP[k]) return { key: k, compiler: LANG_MAP[k] };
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
  // codetest2 lang | code | tests...
  const pipe2 = t.match(
    /^(?:\/?(?:codetest2|judge|run\s*tests?))\s*(?:\s+(\w+))?\s*[|\-:]?\s*([\s\S]+)$/i
  );
  if (pipe2 && pipe2[2]) {
    // may contain code | tests — caller splits
    return pipe2[2].replace(/^```\w*\n?/, '').replace(/```$/, '').trim();
  }
  const pipe = t.match(
    /^(?:\/?(?:codetest|run|code\s*lab|codelab)|run\s+code|test\s+code)(?:\s+(\w+))?\s*[|\-:]?\s*([\s\S]+)$/i
  );
  if (pipe && pipe[2]) return pipe[2].replace(/^```\w*\n?/, '').replace(/```$/, '').trim();
  return t
    .replace(/^\/?(?:codetest2|judge|codetest|codelab|code\s*lab|run\s+code|test\s+code|problem)(?:\s+\w+)?\s*/i, '')
    .replace(/^[|\-:]\s*/, '')
    .trim();
}

/** Parse "input => expected" or JSON tests from tail after second | */
function ensureNl(s) {
  const x = String(s ?? '');
  if (!x) return '';
  return x.endsWith('\n') ? x : x + '\n';
}

export function parseTests(testsBlob) {
  const raw = String(testsBlob || '').trim();
  if (!raw) return [];
  if (raw.startsWith('[')) {
    try {
      const arr = JSON.parse(raw);
      return (Array.isArray(arr) ? arr : [])
        .slice(0, 32)
        .map((t, i) => ({
          input: ensureNl(t.input ?? ''),
          expected_output: ensureNl(t.expected_output ?? t.expected ?? ''),
          hidden: !!t.hidden,
          weight: t.weight != null ? Number(t.weight) : 1,
        }))
        .filter((t) => String(t.expected_output || '').trim() !== '');
    } catch (_) {}
  }
  const tests = [];
  for (const line of raw.split(/\n+/)) {
    const s = line.trim();
    if (!s || s.startsWith('#')) continue;
    let m = s.match(/^(.+?)\s*(?:=>|::+|-->)\s*(.+)$/);
    if (m) {
      tests.push({
        input: ensureNl(m[1].replace(/\\n/g, '\n')),
        expected_output: ensureNl(m[2].replace(/\\n/g, '\n')),
        hidden: false,
        weight: 1,
      });
      continue;
    }
    if (tests.length < 32) {
      tests.push({
        input: '',
        expected_output: ensureNl(s.replace(/\\n/g, '\n')),
        hidden: false,
        weight: 1,
      });
    }
  }
  return tests.slice(0, 32);
}

/** Robust: codetest2 lang | code | tests  (code must not swallow tests) */
export function parseJudgeMessage(text) {
  let t = String(text || '').trim();
  t = t.replace(/^\/?(codetest2|judge|run\s*tests?)(@\w+)?\s+/i, '');
  let checker = 'trim';
  const chM = t.match(/\bchecker:(trim|exact|tokens|float|rows|table|table_ordered)\b/i);
  if (chM) {
    checker = chM[1].toLowerCase();
    t = t.replace(chM[0], ' ').replace(/\s+/g, ' ').trim();
  }
  // lang is first token if known
  let lang = null;
  const tok = t.match(/^(\w+)\b\s*/);
  if (tok && (LANG_MAP[tok[1].toLowerCase()] || Object.values(LANG_MAP).includes(tok[1]))) {
    lang = tok[1].toLowerCase();
    t = t.slice(tok[0].length).replace(/^[|\-:]\s*/, '');
  }
  // Split from the RIGHT: last segment with => is tests
  const pipeParts = t.split('|').map((s) => s.trim()).filter((s, i, arr) => s || i < arr.length - 1);
  let code = t;
  let testsRaw = '';
  if (pipeParts.length >= 2) {
    // find rightmost part that looks like tests
    for (let i = pipeParts.length - 1; i >= 1; i--) {
      if (/=>|::+|-->/.test(pipeParts[i]) || pipeParts[i].startsWith('[')) {
        testsRaw = pipeParts.slice(i).join('\n');
        code = pipeParts.slice(0, i).join('|').trim();
        break;
      }
    }
    if (!testsRaw) {
      // no => found: treat last as tests only if multi-part
      code = pipeParts[0];
      testsRaw = pipeParts.slice(1).join('\n');
    }
  } else if (t.includes('\n')) {
    const lines = t.split('\n');
    const testLines = [];
    const codeLines = [];
    for (const ln of lines) {
      if (/=>|::+|-->/.test(ln)) testLines.push(ln);
      else codeLines.push(ln);
    }
    if (testLines.length) {
      code = codeLines.join('\n').trim();
      testsRaw = testLines.join('\n');
    }
  }
  code = code.replace(/^```\w*\n?/, '').replace(/```$/, '').trim();
  return { lang, code, tests: parseTests(testsRaw), checker, testsRaw, debugCode: code.slice(0, 120) };
}


async function ocFetch(path, { method = 'GET', body } = {}) {
  const key = apiKey();
  if (!key) {
    return {
      ok: false,
      error:
        'ONLINECOMPILER_API_KEY missing — free key: https://api.onlinecompiler.io/compilers/api-keys/',
    };
  }
  const res = await fetch(BASE + path, {
    method,
    headers: {
      Authorization: key,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error: String(data?.error || data?.detail || data?.message || res.status).slice(0, 400),
      data,
    };
  }
  return { ok: true, data, status: res.status };
}

// ─── plain run (existing codetest) ───────────────────────────
export async function runInSandbox({ code, lang, stdin }) {
  const src = String(code || '').trim();
  if (!src || src.length < 2) {
    return { ok: false, error: 'No code. Example:\ncodetest js | console.log(1+1)' };
  }
  if (src.length > 100000) return { ok: false, error: 'Code too large (max 100KB)' };

  const { key: langKey, compiler } = detectLang(src, lang);
  let r = await ocFetch('/api/run-code-sync/', {
    method: 'POST',
    body: { compiler, code: src, input: stdin || '' },
  });
  // Guest fallback (20/hour, no key) if no key or auth error
  if (!r.ok && (!apiKey() || r.status === 401 || r.status === 403)) {
    try {
      const res = await fetch(BASE + '/api/guest/run-code/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ compiler, code: src, input: stdin || '' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        r = { ok: true, data };
      } else {
        r = { ok: false, error: String(data.error || res.status), status: res.status };
      }
    } catch (e) {
      /* keep r */
    }
  }
  if (!r.ok) {
    return {
      ok: false,
      error: (r.error || 'run failed') + ' (compiler=' + compiler + ')',
      provider: 'onlinecompiler',
    };
  }
  const data = r.data || {};
  const stdout = String(data.output ?? data.stdout ?? '').slice(0, 3500);
  const stderr = String(data.error ?? data.stderr ?? '').slice(0, 2000);
  const exit = data.exit_code != null ? Number(data.exit_code) : data.status === 'success' ? 0 : 1;
  const timedOut = !!data.timeout;
  return {
    ok: true,
    provider: 'onlinecompiler',
    lang: langKey,
    compiler,
    stdout,
    stderr,
    exitCode: exit,
    timedOut,
    time: data.time || data.total || null,
    memory: data.memory || null,
    pass: exit === 0 && !timedOut,
  };
}

// ─── run-tests (codetest2) ───────────────────────────────────
export async function runTests({ code, lang, tests, checker, tolerance, scoring }) {
  const src = String(code || '').trim();
  if (!src) return { ok: false, error: 'No code for judging' };
  const list = Array.isArray(tests) ? tests.slice(0, 32) : [];
  if (!list.length) {
    return {
      ok: false,
      error:
        'No tests. Example:\ncodetest2 python | a,b=map(int,input().split());print(a+b) | 1 2 => 3\n2 3 => 5',
    };
  }

  const { key: langKey, compiler } = detectLang(src, lang);
  const ch = CHECKERS.includes(checker) ? checker : 'trim';
  // API example uses trailing \n on input/expected; do not send unknown fields (name)
  const body = {
    compiler,
    code: src,
    tests: list.map((t) => ({
      input: ensureNl(t.input ?? ''),
      expected_output: ensureNl(t.expected_output ?? ''),
      hidden: !!t.hidden,
      weight: t.weight != null ? Number(t.weight) : 1,
    })),
    checker: ch,
    scoring: scoring || 'percent',
    stop_on_failure: false,
  };
  if (tolerance != null && ['float', 'rows', 'table', 'table_ordered'].includes(ch)) {
    body.tolerance = Number(tolerance);
  }

  const r = await ocFetch('/api/run-tests/', { method: 'POST', body });
  if (!r.ok) {
    return {
      ok: false,
      error: (r.error || 'run-tests failed') + ' (compiler=' + compiler + ')',
      provider: 'onlinecompiler',
    };
  }
  const data = r.data || {};
  return {
    ok: true,
    provider: 'onlinecompiler',
    lang: langKey,
    compiler,
    checker: ch,
    verdict: data.verdict,
    score: data.score,
    passed: data.passed,
    total: data.total,
    summary: data.summary,
    tests: data.tests || [],
    compile_error: data.compile_error,
    submission: data.submission,
    pass: String(data.verdict || '').toLowerCase() === 'accepted',
    _debugCode: src.slice(0, 120),
  };
}

// ─── stored problems ─────────────────────────────────────────
export async function problemCreate({ title, slug, statement, lang, tests, checker, scoring }) {
  const { compiler } = detectLang('', lang || 'python');
  const list = Array.isArray(tests) ? tests.slice(0, 32) : [];
  if (!title || !list.length) {
    return {
      ok: false,
      error:
        'Usage:\nproblem create Sum | python | 1 2 => 3\n2 3 => 5\n(title | lang | tests lines)',
    };
  }
  const body = {
    title: String(title).slice(0, 200),
    slug: slug || undefined,
    public: false,
    statement: statement || title,
    languages: [compiler],
    checker: CHECKERS.includes(checker) ? checker : 'trim',
    scoring: scoring || 'percent',
    tests: list.map((t, i) => ({
      name: t.name || 't' + (i + 1),
      input: String(t.input ?? ''),
      expected_output: String(t.expected_output ?? ''),
      hidden: t.hidden !== false, // default hidden for stored
      weight: t.weight != null ? Number(t.weight) : 1,
    })),
  };
  // first test visible sample
  if (body.tests[0]) body.tests[0].hidden = false;

  const r = await ocFetch('/api/problems/', { method: 'POST', body });
  if (!r.ok) return { ok: false, error: r.error || 'create failed' };
  const d = r.data || {};
  // OpenAPI ProblemChanged: id field is named "problem" (prob_xxx)
  const id = d.problem || d.id || d.problem_id || d.slug || null;
  // publish draft so submissions work
  let published = false;
  if (id) {
    const p = await ocFetch('/api/problems/' + encodeURIComponent(id) + '/publish/', {
      method: 'POST',
      body: {},
    });
    published = !!p.ok;
  }
  return {
    ok: true,
    id,
    slug: d.slug,
    title: d.title || title,
    published,
    data: d,
  };
}

export async function problemList() {
  const r = await ocFetch('/api/problems/');
  if (!r.ok) return { ok: false, error: r.error || 'list failed', items: [] };
  const d = r.data;
  const items = Array.isArray(d) ? d : d?.problems || d?.items || [];
  return { ok: true, items };
}

export async function problemRun({ problemId, code, lang }) {
  const src = String(code || '').trim();
  if (!problemId || !src) {
    return { ok: false, error: 'Usage: problem run <id|slug> | <code>' };
  }
  const { compiler } = detectLang(src, lang);
  const r = await ocFetch(
    '/api/problems/' + encodeURIComponent(problemId) + '/submissions/',
    {
      method: 'POST',
      body: { compiler, code: src },
    }
  );
  if (!r.ok) return { ok: false, error: r.error || 'judge failed' };
  const data = r.data || {};
  return {
    ok: true,
    verdict: data.verdict,
    score: data.score,
    passed: data.passed,
    total: data.total,
    summary: data.summary,
    tests: data.tests || [],
    submission: data.submission,
    pass: String(data.verdict || '').toLowerCase() === 'accepted',
    compiler,
  };
}

// ─── formatters ──────────────────────────────────────────────
export function formatReport(result, { code, lang } = {}) {
  if (!result) return 'No result';
  if (!result.ok && result.error && result.exitCode == null && result.verdict == null) {
    return '🧪 *Code Lab · ' + VERSION + '*\n❌ Setup / provider error\n' + result.error;
  }

  const pass = !!result.pass;
  const lines = [
    '🧪 *Code Lab · ' + VERSION + '*',
    pass ? '✅ PASS' : '❌ FAIL',
    'Lang: ' + (result.lang || lang || '?') + (result.compiler ? ' · ' + result.compiler : ''),
    'Provider: ' + (result.provider || 'onlinecompiler'),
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
  if (!result.stdout && !result.stderr && pass) lines.push('_No output (exit 0)_');
  lines.push('');
  lines.push('_Founder-only · remote sandbox · not production deploy_');
  return lines.join('\n');
}

export function formatJudgeReport(result) {
  if (!result) return 'No result';
  if (!result.ok) {
    return '🧪 *Code Lab Judge · ' + VERSION + '*\n❌ ' + (result.error || 'failed');
  }
  const pass = !!result.pass;
  const lines = [
    '🧪 *Code Lab Judge · ' + VERSION + '*',
    pass ? '✅ ' + String(result.verdict || 'accepted').toUpperCase() : '❌ ' + String(result.verdict || 'FAIL').toUpperCase(),
    'Score: ' + (result.score != null ? result.score : '?') + ' / 100',
    'Passed: ' + (result.passed != null ? result.passed : '?') + ' / ' + (result.total != null ? result.total : '?'),
    'Lang: ' + (result.compiler || result.lang || '?'),
    result.checker ? 'Checker: ' + result.checker : null,
    '',
  ].filter((x) => x !== null);

  if (result.summary) lines.push(result.summary, '');
  if (result.compile_error) {
    lines.push('*compile_error*', '```', String(result.compile_error).slice(0, 800), '```', '');
  }

  const tests = result.tests || [];
  if (result._debugCode) {
    lines.push('Code: `' + String(result._debugCode).slice(0, 100).replace(/`/g, "'") + '`');
    lines.push('');
  }
  for (let i = 0; i < Math.min(tests.length, 12); i++) {
    const t = tests[i];
    const v = t.verdict || '?';
    const hid = t.hidden ? ' (hidden)' : '';
    const mark = v === 'accepted' ? '✅' : v === 'skipped' ? '⏭' : '❌';
    lines.push(mark + ' T' + (i + 1) + hid + ': ' + v);
    if (!t.hidden && v !== 'accepted') {
      if (t.error) lines.push('  err: ' + String(t.error).slice(0, 200).replace(/\n/g, '↵'));
      if (t.output != null && String(t.output).length)
        lines.push('  out: ' + String(t.output).slice(0, 120).replace(/\n/g, '↵'));
      if (t.exit_code != null) lines.push('  exit: ' + t.exit_code);
    }
  }
  if (tests.length > 12) lines.push('… +' + (tests.length - 12) + ' more');
  if (result.submission) lines.push('', 'Submission: `' + result.submission + '`');
  lines.push('', '_Free plan · max 32 tests · GODMODEAUTO OFF_');
  return lines.join('\n');
}

export function helpText() {
  return [
    '🧪 *Code Lab · ' + VERSION + '*',
    '',
    '*Run*',
    '• `codetest js | console.log(1+1)`',
    '• `codetest python | print(2+2)`',
    '• `codetest java | …` · go · rust · sql · …',
    '',
    '*Judge (run-tests, ≤32)*',
    '• `codetest2 python | a,b=map(int,input().split());print(a+b) | 1 2 => 3`',
    '• `codetest2 js | … | 1 => 2` (multi lines after |)',
    '• checker: `codetest2 python checker:float | … | …`',
    '',
    '*Stored problems*',
    '• `problem create Sum | python | 1 2 => 3`',
    '• `problem list`',
    '• `problem run <id|slug> | <code>`',
    '',
    '*Langs:* js python java c cpp go rust php ruby sql duckdb ts kotlin swift r dart bash …',
    '*Checkers:* trim exact tokens float rows table table_ordered',
    '',
    'Env: `ONLINECOMPILER_API_KEY` (free 100k/mo)',
    '_Founder only · not production deploy_',
  ].join('\n');
}

// ─── Telegram / agent handlers ───────────────────────────────
function splitCodeAndTests(blob) {
  // code | testlines  — last segment after | that looks like tests
  const parts = String(blob || '').split('|').map((s) => s.trim());
  if (parts.length < 2) return { code: blob, testsRaw: '' };
  // if last part has => or ::: treat as tests; code is join of rest
  const last = parts[parts.length - 1];
  if (/=>|::+|-->/.test(last) || last.startsWith('[')) {
    return {
      code: parts.slice(0, -1).join('|').trim(),
      testsRaw: last,
    };
  }
  // multi-line: first line code-ish, rest tests
  const lines = String(blob).split('\n');
  if (lines.length > 1 && /=>|::+/.test(lines.slice(1).join('\n'))) {
    return { code: lines[0].replace(/^.*?\|/, '').trim() || lines[0], testsRaw: lines.slice(1).join('\n') };
  }
  return { code: parts[0], testsRaw: parts.slice(1).join('\n') };
}

export async function handleCodeLab(ctx, rawText) {
  if (!isFounderCtx(ctx)) {
    await ctx.reply('Code Lab is founder-only.');
    return true;
  }
  const t = String(rawText || ctx.message?.text || '').trim();
  // Wave 46 funnel events
  try {
    const { trackNamed, trackBotCommand } = await import('./mixpanelTrack.js');
    trackBotCommand(ctx, t.split(/\s+/)[0] || 'codetest').catch(function () {});
    if (/^\/?codetest2\b/i.test(t)) trackNamed(ctx, 'codetest2', {}).catch(function () {});
    else if (/^\/?codetest\b/i.test(t)) {
      const langM = t.match(/codetest\s+(\w+)/i);
      trackNamed(ctx, 'codetest', { lang: langM ? langM[1] : '' }).catch(function () {});
    }
  } catch (_) {}

  if (/^\/?codehealth\b/i.test(t)) {
    try {
      const res = await fetch(BASE + '/api/health/');
      const data = await res.json().catch(() => ({}));
      await ctx.reply(
        '🩺 Code Lab health\n' +
          'HTTP: ' + res.status + '\n' +
          'status: ' + (data.status || '?') + '\n' +
          JSON.stringify(data.checks || data).slice(0, 400)
      );
    } catch (e) {
      await ctx.reply('Health error: ' + (e.message || e));
    }
    return true;
  }

  if (
    /^\/?(codetest|codetest2|codelab|code\s*lab|judge|problem)\s*$/i.test(t) ||
    /^run\s+code\s*$/i.test(t)
  ) {
    await ctx.reply(helpText(), { parse_mode: 'Markdown' });
    return true;
  }

  // problem commands
  if (/^\/?problem\b/i.test(t)) {
    return handleProblem(ctx, t);
  }

  // codetest2 / judge — robust parser (code vs tests never mixed)
  if (/^\/?(codetest2|judge|run\s*tests?)\b/i.test(t)) {
    const parsed = parseJudgeMessage(t);
    if (!parsed.code) {
      await ctx.reply(helpText(), { parse_mode: 'Markdown' });
      return true;
    }
    if (!parsed.tests.length) {
      await ctx.reply(
        'No tests found. Example:\n' +
          'codetest2 python | a,b=map(int,input().split());print(a+b) | 1 2 => 3'
      );
      return true;
    }
    await ctx.reply(
      '🧪 Judging (' +
        parsed.tests.length +
        ' tests)…\nCode: `' +
        parsed.debugCode.replace(/`/g, "'") +
        '`'
    );
    const result = await runTests({
      code: parsed.code,
      lang: parsed.lang,
      tests: parsed.tests,
      checker: parsed.checker,
    });
    await ctx.reply(formatJudgeReport(result), { parse_mode: 'Markdown' });
    return true;
  }

  // plain codetest
  const langM = t.match(
    /^(?:\/?(?:codetest|codelab|code\s*lab)|run\s+code|test\s+code)\s+(\w+)\b/i
  );
  const lang = langM ? langM[1] : null;
  const code = extractCode(t);
  await ctx.reply('🧪 Running in sandbox…');
  const result = await runInSandbox({ code, lang });
  await ctx.reply(formatReport(result, { code, lang }), { parse_mode: 'Markdown' });
  return true;
}

async function handleProblem(ctx, t) {
  // problem list
  if (/^\/?problem\s+list\b/i.test(t)) {
    const r = await problemList();
    if (!r.ok) {
      await ctx.reply('❌ ' + (r.error || 'list failed'));
      return true;
    }
    const items = r.items || [];
    if (!items.length) {
      await ctx.reply('No stored problems yet.\nCreate: problem create Title | python | 1 2 => 3');
      return true;
    }
    const lines = ['📋 *Stored problems*', ''];
    for (const p of items.slice(0, 15)) {
      lines.push(
        '• `' +
          (p.problem || p.id || p.slug || '?') +
          '` · ' +
          (p.title || p.slug || '') +
          (p.version != null ? ' · v' + p.version : '')
      );
    }
    await ctx.reply(lines.join('\n'), { parse_mode: 'Markdown' });
    return true;
  }

  // problem run id | code
  if (/^\/?problem\s+run\b/i.test(t)) {
    const m = t.match(/^\/?problem\s+run\s+(\S+)\s*[|\-]?\s*([\s\S]+)$/i);
    if (!m) {
      await ctx.reply('Usage: problem run <id|slug> | <code>');
      return true;
    }
    const problemId = m[1];
    const code = extractCode(m[2]);
    await ctx.reply('🧪 Judging against stored problem…');
    const result = await problemRun({ problemId, code });
    await ctx.reply(formatJudgeReport(result), { parse_mode: 'Markdown' });
    return true;
  }

  // problem create Title | lang | tests
  if (/^\/?problem\s+create\b/i.test(t)) {
    const rest = t.replace(/^\/?problem\s+create\s*/i, '');
    const parts = rest.split('|').map((s) => s.trim());
    let title = parts[0] || 'Problem';
    let lang = 'python';
    let testsRaw = '';
    if (parts.length >= 3) {
      lang = parts[1];
      testsRaw = parts.slice(2).join('\n');
    } else if (parts.length === 2) {
      testsRaw = parts[1];
    }
    // also accept newlines after title|lang
    if (!testsRaw && rest.includes('\n')) {
      testsRaw = rest.split('\n').slice(1).join('\n');
    }
    const tests = parseTests(testsRaw);
    await ctx.reply('📋 Creating problem…');
    const r = await problemCreate({ title, lang, tests });
    if (!r.ok) {
      await ctx.reply('❌ ' + (r.error || 'create failed'));
      return true;
    }
    await ctx.reply(
      [
        '✅ Problem created',
        'ID: `' + (r.id || '?') + '`',
        r.slug ? 'Slug: `' + r.slug + '`' : null,
        'Title: ' + (r.title || title),
        'Published: ' + (r.published ? 'yes' : 'draft only — publish in dashboard if needed'),
        '',
        'Run: `problem run ' + (r.slug || r.id) + ' | <code>`',
      ]
        .filter(Boolean)
        .join('\n'),
      { parse_mode: 'Markdown' }
    );
    return true;
  }

  await ctx.reply(helpText(), { parse_mode: 'Markdown' });
  return true;
}

export function parseCodeLabIntent(text) {
  const t = String(text || '').trim();
  if (
    /^\/?(codetest|codetest2|codelab|code\s*lab|judge|problem)\b/i.test(t) ||
    /^run\s+code\b/i.test(t) ||
    /^test\s+code\b/i.test(t)
  ) {
    return { id: 'code_lab', args: { raw: t } };
  }
  return null;
}
