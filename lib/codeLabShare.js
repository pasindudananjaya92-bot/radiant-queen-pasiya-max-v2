/**
 * 44D · share | <code>
 * Runs code → run-tests trivial submission → share receipt (90 days Free).
 * Also returns submission id. Full playground share uses widget note.
 */
import { ocFetch, ocRunCode, ocShareSubmission } from './codeLabOcClient.js';

export const VERSION = '44D-share';

export async function shareCode({ code, lang }) {
  const src = String(code || '').trim();
  if (!src) return { ok: false, error: 'Usage: share | print(1+1)' };

  const compiler =
    lang === 'js' || lang === 'javascript'
      ? 'nodejs-24'
      : lang === 'python' || lang === 'py'
        ? 'python-3.14'
        : 'python-3.14';

  // Judge path gives a submission id we can share
  const judged = await ocFetch('/api/run-tests/', {
    method: 'POST',
    body: {
      compiler,
      code: src,
      tests: [{ input: '', expected_output: '\n', hidden: false }],
      checker: 'trim',
      scoring: 'percent',
    },
  });

  // Even if wrong_answer, submission exists
  const subId =
    judged.data?.submission ||
    judged.data?.submission_id ||
    null;

  let shareUrl = null;
  let receipt = null;
  if (subId && judged.ok) {
    const sh = await ocShareSubmission(subId);
    if (sh.ok) {
      shareUrl = sh.data?.url || sh.data?.share_url || null;
      receipt = sh.data?.receipt || sh.data?.receipt_id || null;
    }
  }

  // Also plain run for output preview
  const run = await ocRunCode({ compiler, code: src });
  const output = run.ok ? String(run.data?.output || '').slice(0, 400) : '';

  return {
    ok: true,
    submission: subId,
    shareUrl,
    receipt,
    output,
    note: shareUrl
      ? 'Receipt public link (Free plan retention ~90 days). Shows verdict hashes, not full source.'
      : 'Share link needs a successful submission id. Code ran' +
        (run.ok ? ' OK' : ' with errors') +
        '. Use problem/widget for full playground embed.',
  };
}

export async function handleShare(ctx, raw) {
  let t = String(raw || '').replace(/^\/?share\b/i, '').replace(/^[|\-:]\s*/, '').trim();
  t = t.replace(/^```\w*\n?/, '').replace(/```$/, '').trim();
  await ctx.reply('🔗 Creating share…');
  const r = await shareCode({ code: t, lang: 'python' });
  if (!r.ok) {
    await ctx.reply('❌ ' + r.error);
    return true;
  }
  const lines = [
    '🔗 *Share · ' + VERSION + '*',
    r.shareUrl ? 'Link: ' + r.shareUrl : 'Link: _(receipt share not available)_',
    r.submission ? 'Submission: `' + r.submission + '`' : null,
    r.output ? 'Output preview:\n```\n' + r.output + '\n```' : null,
    '',
    r.note,
  ].filter(Boolean);
  await ctx.reply(lines.join('\n'), { parse_mode: 'Markdown' });
  return true;
}
