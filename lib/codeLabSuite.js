/**
 * 44D · project test | files — OnlineCompiler test suite (pytest preset free)
 */
import { ocFetch } from './codeLabOcClient.js';

export const VERSION = '44D-suite';

/** Parse: project test | main.py ::: code +++ test_main.py ::: code */
export function parseProjectFiles(raw) {
  const t = String(raw || '')
    .replace(/^\/?(project\s+test|projecttest|suite)\b/i, '')
    .replace(/^[|\-:]\s*/, '')
    .trim();

  // Simple: single code → wrap as main.py + auto test
  if (!/:::\s*|\+\+\+|file:/i.test(t) && t.length > 0) {
    const code = t.replace(/^```\w*\n?/, '').replace(/```$/, '').trim();
    return {
      files: [
        { name: 'main.py', content: code },
        {
          name: 'test_main.py',
          content:
            'def test_smoke():\n    # smoke: main module loads\n    import importlib.util\n    spec = importlib.util.spec_from_file_location("main", "main.py")\n    mod = importlib.util.module_from_spec(spec)\n    spec.loader.exec_module(mod)\n    assert True\n',
        },
      ],
      preset: 'pytest',
      compiler: 'python-3.14-tests',
    };
  }

  const files = [];
  // segments split by +++
  const parts = t.split(/\+\+\+/);
  for (const part of parts) {
    const m = part.trim().match(/^(?:file:)?([\w.\-/]+)\s*:::\s*([\s\S]+)$/i);
    if (m) {
      files.push({ name: m[1].trim(), content: m[2].trim() });
    }
  }
  if (!files.length) {
    return { files: [], error: 'Usage: project test | print(1)\nor file1.py ::: code +++ test_file1.py ::: code' };
  }
  return { files, preset: 'pytest', compiler: 'python-3.14-tests' };
}

export async function runProjectTest(raw) {
  const parsed = parseProjectFiles(raw);
  if (parsed.error) return { ok: false, error: parsed.error };
  if (!parsed.files.length) return { ok: false, error: 'No files' };

  const body = {
    compiler: parsed.compiler,
    suite: { preset: parsed.preset },
    files: parsed.files.map((f) => ({
      name: f.name,
      content: f.content,
      encoding: 'utf8',
    })),
  };

  const r = await ocFetch('/api/run-tests/', { method: 'POST', body });
  if (!r.ok) {
    // fallback: run main file only
    const main = parsed.files.find((f) => /main\.|index\./i.test(f.name)) || parsed.files[0];
    const run = await ocFetch('/api/run-code-sync/', {
      method: 'POST',
      body: {
        compiler: 'python-3.14',
        code: main.content,
        files: parsed.files.map((f) => ({ name: f.name, content: f.content, encoding: 'utf8' })),
      },
    });
    if (!run.ok) return { ok: false, error: r.error || run.error || 'suite failed' };
    return {
      ok: true,
      fallback: true,
      verdict: run.data?.exit_code === 0 ? 'passed_run' : 'failed_run',
      output: String(run.data?.output || '').slice(0, 800),
      error: String(run.data?.error || '').slice(0, 400),
      files: parsed.files.map((f) => f.name),
    };
  }

  const d = r.data || {};
  return {
    ok: true,
    fallback: false,
    verdict: d.verdict,
    score: d.score,
    summary: d.summary,
    tests: d.tests || [],
    submission: d.submission,
    files: parsed.files.map((f) => f.name),
  };
}

export async function handleProjectTest(ctx, raw) {
  await ctx.reply('📦 Running project suite…');
  const r = await runProjectTest(raw);
  if (!r.ok) {
    await ctx.reply('❌ ' + r.error);
    return true;
  }
  const lines = [
    '📦 Project test · ' + VERSION + '*',
    'Files: ' + (r.files || []).join(', '),
    'Verdict: ' + (r.verdict || '?'),
    r.score != null ? 'Score: ' + r.score : null,
    r.summary || null,
    r.fallback ? '_Suite preset unavailable — plain run fallback_' : null,
    r.output ? '```\n' + r.output + '\n```' : null,
    r.error ? 'err: ' + r.error : null,
  ].filter(Boolean);
  await ctx.reply(lines.join('\n'));
  return true;
}
