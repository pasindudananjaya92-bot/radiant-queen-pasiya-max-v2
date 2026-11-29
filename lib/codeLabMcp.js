/**
 * 44D · MCP helper notes + connectivity check
 * MCP URL: https://api.onlinecompiler.io/mcp
 * Tools: list_compilers, run_code, run_tests, judge_problem
 */
import { ocKey, OC_BASE } from './codeLabOcClient.js';

export const VERSION = '44D-mcp';
export const MCP_URL = 'https://api.onlinecompiler.io/mcp';

export function mcpHelp() {
  return [
    '🤖 *OnlineCompiler MCP · ' + VERSION + '*',
    '',
    'Endpoint: `' + MCP_URL + '`',
    'Auth: same API key (OAuth or key in MCP client)',
    '',
    'Tools (for Claude / Cursor / VS Code agents):',
    '• list_compilers',
    '• run_code',
    '• run_tests',
    '• judge_problem',
    '',
    'Bot still uses REST + ONLINECOMPILER_API_KEY (unchanged).',
    'MCP is for external AI agents — no need to open the website.',
    '',
    'Test: `mcp status`',
  ].join('\n');
}

export async function mcpStatus() {
  const key = ocKey();
  // MCP is SSE/stream protocol; we only verify REST health + key presence
  let health = null;
  try {
    const res = await fetch(OC_BASE + '/api/health/');
    health = await res.json().catch(() => ({}));
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
  return {
    ok: true,
    mcpUrl: MCP_URL,
    keyConfigured: !!key,
    health,
    note: 'Point MCP clients at the URL above with your API key. Bot REST path stays as-is.',
  };
}

export async function handleMcp(ctx, raw) {
  if (/status|health|check/i.test(raw)) {
    const r = await mcpStatus();
    await ctx.reply(
      [
        '🤖 MCP status',
        'URL: ' + r.mcpUrl,
        'API key on bot: ' + (r.keyConfigured ? 'yes' : 'NO'),
        'OC health: ' + JSON.stringify(r.health || r.error).slice(0, 300),
        r.note || '',
      ].join('\n')
    );
    return true;
  }
  await ctx.reply(mcpHelp(), { parse_mode: 'Markdown' });
  return true;
}
