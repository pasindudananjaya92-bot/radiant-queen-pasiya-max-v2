/**
 * Wave 44D router — NEW commands only. Does not modify 44C1 codetest/codetest2/problem handlers.
 */
import { handleChart } from './codeLabChart.js';
import { handleShare } from './codeLabShare.js';
import { handleProjectTest } from './codeLabSuite.js';
import { handleSave, handleMyCodes } from './codeLabSave.js';
import { handleProjects } from './codeLabProjects.js';
import { handleMcp } from './codeLabMcp.js';
import { ocHealth } from './codeLabOcClient.js';

export const VERSION = '44D';

function isFounder(ctx) {
  const admin = String(process.env.ADMIN_ID || process.env.FOUNDER_ID || '').trim();
  const id = String(ctx?.from?.id || '');
  return !!(admin && id && id === admin);
}

/**
 * @returns {Promise<boolean>} true if handled
 */
export async function tryHandle44d(ctx, rawText) {
  if (!isFounder(ctx)) return false;
  const t = String(rawText || ctx.message?.text || '').trim();
  if (!t) return false;

  // avoid stealing plain "problem create" from 44C stored problems
  // 44D uses: project create / project test / chart / share / save / mycodes / mcp

  if (/^\/?codehealth\b/i.test(t)) {
    const h = await ocHealth();
    await ctx.reply(
      '🩺 OnlineCompiler health\n' +
        JSON.stringify(h.data || h, null, 0).slice(0, 500)
    );
    return true;
  }

  if (/^\/?chart\b/i.test(t)) {
    await handleChart(ctx, t);
    return true;
  }

  if (/^\/?share\b/i.test(t)) {
    await handleShare(ctx, t);
    return true;
  }

  if (/^\/?(project\s+test|projecttest|suite)\b/i.test(t)) {
    await handleProjectTest(ctx, t);
    return true;
  }

  if (/^\/?save\b/i.test(t)) {
    await handleSave(ctx, t);
    return true;
  }

  if (/^\/?mycodes\b/i.test(t)) {
    await handleMyCodes(ctx);
    return true;
  }

  if (/^\/?mcp\b/i.test(t)) {
    await handleMcp(ctx, t);
    return true;
  }

  // project * except we must not catch "problem *"
  if (/^\/?project\b/i.test(t)) {
    await handleProjects(ctx, t);
    return true;
  }

  // codetest sql is already handled by 44C LANG_MAP via codetest sql |
  // languages: already in codeLab LANG_MAP

  if (/^\/?lab44d\b|^\/?code\s*lab\s*plus\b/i.test(t)) {
    await ctx.reply(
      [
        '🧪 *Code Lab Plus · ' + VERSION + '*',
        '• chart | 10, 20, 30',
        '• share | print(1)',
        '• project test | print(1)',
        '• save | name | code · mycodes',
        '• project create | Name | python',
        '• project list / open / save / run / share',
        '• mcp status · codehealth',
        '• codetest sql | SELECT 1',
        '• codetest java | (Main class) …',
        '',
        '_44C1 codetest / codetest2 / problem unchanged_',
      ].join('\n'),
      { parse_mode: 'Markdown' }
    );
    return true;
  }

  return false;
}
