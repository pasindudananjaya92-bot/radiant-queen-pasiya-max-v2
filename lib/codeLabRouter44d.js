/**
 * Wave 44D1 + 45 router — hard handlers, never fall through on throw.
 */
import { handleChart } from './codeLabChart.js';
import { handleShare } from './codeLabShare.js';
import { handleProjectTest } from './codeLabSuite.js';
import { handleSave, handleMyCodes } from './codeLabSave.js';
import { handleProjects } from './codeLabProjects.js';
import { handleMcp } from './codeLabMcp.js';
import { ocHealth } from './codeLabOcClient.js';
import { handleManager } from './codeLabManager.js';
import { trackBotCommand, trackNamed, handleMixpanelStatus, handleMixpanelTest } from './mixpanelTrack.js';
import { handleMixpanelMaster, funnelEventFromText } from './mixpanelMaster.js';

export const VERSION = '44D1+45';

function isFounder(ctx) {
  const admin = String(process.env.ADMIN_ID || process.env.FOUNDER_ID || '').trim();
  const id = String(ctx?.from?.id || '');
  return !!(admin && id && id === admin);
}

/** Match any 44D/45 code-lab-plus command */
export function isCodeLabPlusText(t) {
  const s = String(t || '').trim();
  return /^(chart|share|save|mycodes|mcp|codehealth|lab44d|lab45|project|code\s*limits?|code\s*auto-?run|code\s*clean|code\s*manager|codelimits?|codeautorun|codeclean|mixpanel)\b/i.test(
    s
  );
}

/**
 * @returns {Promise<boolean>} true if handled (always true when pattern matches, even on error)
 */
export async function tryHandle44d(ctx, rawText) {
  if (!isFounder(ctx)) return false;
  const t = String(rawText || ctx.message?.text || '').trim();
  if (!t) return false;

  if (!isCodeLabPlusText(t) && !/^\/?(project|share|save|chart|mcp|mixpanel)\b/i.test(t)) {
    return false;
  }

  // analytics (non-blocking)
  try {
    const cmd = t.split(/\s+|/)[0].toLowerCase();
    trackBotCommand(ctx, cmd).catch(function () {});
  } catch (_) {}

  try {
    // Mixpanel Master (46)
    if (/^\/?mixpanel\b/i.test(t)) {
      if (/^\/?mixpanel\s+test\b/i.test(t)) {
        await handleMixpanelTest(ctx);
        return true;
      }
      if (/^\/?mixpanel\s*$/i.test(t) || /^\/?mixpanel\s+status\b/i.test(t)) {
        await handleMixpanelStatus(ctx);
        return true;
      }
      const mh = await handleMixpanelMaster(ctx, t);
      if (mh) return true;
      await handleMixpanelStatus(ctx);
      return true;
    }

    // Named funnel events (keep bot_command too)
    try {
      const named = funnelEventFromText(t);
      if (named) {
        const langM = t.match(/\b(python|js|java|sql|go|rust)\b/i);
        trackNamed(ctx, named, { lang: langM ? langM[1].toLowerCase() : '' }).catch(function () {});
      }
    } catch (_) {}

    // Wave 45 manager first
    if (
      /^\/?code\s*limits?\b/i.test(t) ||
      /^\/?code\s*auto-?run\b/i.test(t) ||
      /^\/?code\s*clean\b/i.test(t) ||
      /^\/?code\s*manager\b/i.test(t) ||
      /^\/?lab45\b/i.test(t) ||
      /^\/?codelimits?\b/i.test(t) ||
      /^\/?codeautorun\b/i.test(t) ||
      /^\/?codeclean\b/i.test(t)
    ) {
      const h = await handleManager(ctx, t);
      if (h) return true;
    }

    if (/^\/?codehealth\b/i.test(t)) {
      const h = await ocHealth();
      await ctx.reply(
        '🩺 OnlineCompiler health\n' + JSON.stringify(h.data || h).slice(0, 500)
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

    if (/^\/?project\b/i.test(t)) {
      await handleProjects(ctx, t);
      return true;
    }

    if (/^\/?lab44d\b|^\/?code\s*lab\s*plus\b/i.test(t)) {
      await ctx.reply(
        [
          'Code Lab Plus · ' + VERSION,
          '• chart | 10, 20, 30',
          '• share | print(1)',
          '• project test | print(1)',
          '• save | name | code · mycodes',
          '• project create | Name | python',
          '• project list / open / save / run / share',
          '• code limits · code auto-run · code clean',
          '• mcp status · codehealth',
        ].join('\n')
      );
      return true;
    }
  } catch (e) {
    console.error('tryHandle44d', e?.message || e);
    try {
      await ctx.reply('Code Lab Plus error: ' + (e?.message || e));
    } catch (_) {}
    return true; // NEVER fall through to LLM
  }

  return false;
}
