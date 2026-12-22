/**
 * agentExecute.js — Agents 1-23 (fully wired)
 * cron · SnapDeploy · Make.com · Vault · Memory · God Health · Upstash
 *
 * Exports (ESM): tryAgentExecute, parseAgentIntent
 * Future: mem RAG may use EmbeddingGemma 2 multimodal embeddings (pgvector).
 */

async function chainLoad(uid) {
  const { loadChain } = await import('./agentChainStore.js');
  return loadChain(uid);
}
async function chainSave(uid, state) {
  const { saveChain } = await import('./agentChainStore.js');
  return saveChain(uid, state);
}
async function chainClear(uid) {
  const { clearChain } = await import('./agentChainStore.js');
  return clearChain(uid);
}

function adminId() {
  return String(process.env.ADMIN_ID || process.env.FOUNDER_ID || '').trim();
}

function isFounder(ctx) {
  const uid = String(ctx?.from?.id || '').trim();
  const a = adminId();
  if (!a || !uid) return false;
  return uid === a;
}

function cleanName(s) {
  return String(s || '')
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .toLowerCase();
}

async function setPending(uid, action) {
  const { setPendingAction } = await import('./agentPending.js');
  await setPendingAction(uid, action, {});
}

async function takePending(uid) {
  const { takePendingAction } = await import('./agentPending.js');
  const row = await takePendingAction(uid);
  return row ? row.action : null;
}

async function clearPending(uid) {
  const { clearPendingAction } = await import('./agentPending.js');
  await clearPendingAction(uid);
}

/** Extract project name from free text (1+ chars). */
function extractProjectName(t) {
  const s = String(t || '').trim();
  let m =
    s.match(
      /(?:create|make|spin\s*up|new)\s+(?:a\s+)?(?:new\s+)?vercel\s+project(?:\s+(?:named|called|name)\s+)?([a-zA-Z0-9._-]{1,48})/i
    ) ||
    s.match(/hull\s+create\s+([a-zA-Z0-9._-]{1,48})/i) ||
    s.match(/(?:named|called)\s+([a-zA-Z0-9._-]{1,48})/i) ||
    s.match(/project\s+([a-zA-Z0-9._-]{1,48})/i);
  if (m && m[1]) return cleanName(m[1]);
  // bare token reply (Agent-4 resume): "pasiya-worker-3" or "x"
  if (/^[a-zA-Z0-9._-]{1,48}$/.test(s)) return cleanName(s);
  return '';
}

export function parseAgentIntent(text) {
  const t = String(text || '').trim();
  if (!t || t.startsWith('/')) return null;

  if (/^(confirm|yes|ඔව්|හරි)\s*(deploy|redeploy)?\s*$/i.test(t) || /^confirm\s+deploy/i.test(t)) {
    return { id: 'confirm_pending', args: {}, label: 'Confirm pending' };
  }
  if (/^(cancel|no|නැ|එපා)\s*(chain)?\s*$/i.test(t)) {
    return { id: 'cancel_pending', args: {}, label: 'Cancel pending' };
  }

  // Wave 41B — blueprint intents (order matters: list/show/help BEFORE create)
  if (/^blueprints?\s*$/i.test(t) || /^list\s+blueprints?\b/i.test(t) || /^blueprint\s+list\b/i.test(t)) {
    return { id: 'list_blueprints', args: {}, label: 'List blueprints' };
  }
  let mBpShow = t.match(/^(?:show|get|view)\s+blueprint\s+(\S+)/i);
  if (mBpShow) {
    return { id: 'show_blueprint', args: { id: mBpShow[1] }, label: 'Show blueprint' };
  }
  if (/^blueprint\s+help\b/i.test(t) || /^blueprints?\s+help\b/i.test(t)) {
    return { id: 'blueprint_help', args: {}, label: 'Blueprint help' };
  }

  // Wave 42 — knowledge / alert / proposal-from-blueprint
  let mKnow = t.match(/^(?:know|knowledge|search\s+knowledge)\s+(.+)$/i);
  if (mKnow) {
    return { id: 'know_search', args: { query: mKnow[1].trim() }, label: 'Knowledge hard search' };
  }
  if (/^(?:know|knowledge|search\s+knowledge)\s*$/i.test(t)) {
    return { id: 'know_search', args: { query: '' }, label: 'Knowledge hard search' };
  }
  // Wave 50B — alerts clear / help (before send alert)
  if (/^alerts?\s+(clear|seen)\b/i.test(t) || /^clear\s+alerts?\b/i.test(t)) {
    return { id: 'alerts_clear', args: {}, label: 'Clear alerts seen' };
  }
  if (/^alerts?\s*$/i.test(t) || /^alerts?\s+help\b/i.test(t)) {
    return { id: 'alerts_help', args: {}, label: 'Alerts help' };
  }
  // Wave 50B — full Sinhala founder guide
  // Sinhala commands — never use \b after Unicode (JS word-boundary is ASCII-only)
  const tSi = t.trim();
  if (
    /^(සිංහල)(\s|$)/i.test(tSi) ||
    /^(මෙනු)(\s|$)/i.test(tSi) ||
    /^(උපදෙස්|විධාන)(\s|$)/i.test(tSi) ||
    /^(sinhala)(\s|$)/i.test(tSi) ||
    /^(sinhala\s+help|help\s+si|guide\s*si|bot\s*guide)\b/i.test(tSi) ||
    /^(full\s+guide|founder\s+guide)\b/i.test(tSi)
  ) {
    return { id: 'sinhala_guide', args: {}, label: 'Sinhala bot guide' };
  }

  let mAlert = t.match(/^(?:send\s+alert|alert)\s+(high\s+)?(.+)$/i);
  if (mAlert) {
    return {
      id: 'send_alert',
      args: { message: mAlert[2].trim(), priority: mAlert[1] ? 'high' : 'normal' },
      label: 'Founder alert draft',
    };
  }
  if (/^send\s+alert\s*$/i.test(t) || /^alert\s*$/i.test(t)) {
    return { id: 'send_alert', args: { message: '' }, label: 'Founder alert draft' };
  }
  let mProp = t.match(/^proposal\s+from\s+blueprint\s+(\S+)/i);
  if (mProp) {
    return { id: 'proposal_from_blueprint', args: { id: mProp[1] }, label: 'Proposal from blueprint' };
  }
  if (/^business\s+help\b/i.test(t) || /^wave\s*42\s+help\b/i.test(t)) {
    return { id: 'business_help', args: {}, label: 'Business pack help' };
  }

  // Wave 44C — Code Lab (run + judge + problems)
  if (
    /^\/?(codetest2?|codelab|code\s*lab|judge|problem)\b/i.test(t) ||
    /^run\s+code\b/i.test(t) ||
    /^test\s+code\b/i.test(t) ||
    /^run\s*tests?\b/i.test(t)
  ) {
    return {
      id: 'code_lab',
      args: { raw: t },
      label: 'Code Lab',
    };
  }
  if (
    /\bblueprint\b/i.test(t) ||
    /බ්ලූ ?ප්‍?රින්ට්/i.test(t) ||
    /බ්ලුප්‍?රින්ට්/i.test(t) ||
    /(?:create|make|හද|හදන්න|සාද|සකස).{0,40}(?:blueprint|බ්ලූ|proposal\s+outline)/i.test(t) ||
    /(?:blueprint|බ්ලූ).{0,40}(?:create|make|හද|හදන්න)/i.test(t)
  ) {
    let title = '';
    let goal = t;
    const mTitle = t.match(/(?:named|called|title|නමින්|මාතෘකා)\s*[:\-]?\s*(.+)$/i);
    if (mTitle) title = mTitle[1].trim().slice(0, 120);
    if (!title) {
      // Do NOT strip single letters (a|an breaks "cafe")
      let cleaned = t;
      cleaned = cleaned.replace(/\bcreate\s+blueprint\b/gi, ' ');
      cleaned = cleaned.replace(/\bmake\s+blueprint\b/gi, ' ');
      cleaned = cleaned.replace(/\bblueprint\b/gi, ' ');
      cleaned = cleaned.replace(/\bplease\b/gi, ' ');
      cleaned = cleaned.replace(/මට|කරන්න|හදන්න|එකක්|එක/g, ' ');
      cleaned = cleaned.replace(/බ්ලූ\s*ප්‍?රින්ට්|බ්ලුප්‍?රින්ට්/g, ' ');
      cleaned = cleaned.replace(/\s+/g, ' ').trim();
      title = cleaned.slice(0, 80) || 'Founder blueprint';
    }
    return {
      id: 'create_blueprint',
      args: { title: title, goal: goal.slice(0, 800), notes: '' },
      label: 'Create blueprint (draft)',
    };
  }

  // Multi-step chain chain: "A and B" / "A then B"
  if (/\b(?:and|then)\b/i.test(t) && /(create|deploy|seal|research|status|scrape|summarize)/i.test(t)) {
    const chain = parseChain(t);
    if (chain && chain.length >= 2) {
      return { id: 'chain', args: { steps: chain }, label: 'Agent chain' };
    }
  }

  let m =
    t.match(
      /(?:create|make|spin\s*up|new)\s+(?:a\s+)?(?:new\s+)?vercel\s+project(?:\s+(?:named|called|name)\s+)?([a-zA-Z0-9._-]{1,48})?/i
    ) ||
    t.match(/hull\s+create\s+([a-zA-Z0-9._-]{1,48})/i);
  if (
    m ||
    /create\s+(?:a\s+)?(?:new\s+)?vercel\s+project/i.test(t) ||
    /නව\s*vercel/i.test(t) ||
    /ප්‍?රොජෙක්ට්\s*(එකක්\s*)?හද/i.test(t)
  ) {
    const name = extractProjectName(t) || cleanName(m && m[1] ? m[1] : '');
    return {
      id: 'hull_create',
      args: { name: name || '' },
      label: 'Hull create',
    };
  }

  if (/hull\s+status/i.test(t) || /vercel\s+(project\s+)?status/i.test(t)) {
    return { id: 'hull_status', args: {}, label: 'Hull status' };
  }

  if (/list\s+(?:hulls?|projects)/i.test(t) || /hull\s+list/i.test(t)) {
    return { id: 'hull_list', args: {}, label: 'Hull list' };
  }

  if (
    /(?:trigger\s+)?(?:re)?deploy\s+now/i.test(t) ||
    /redeploy\s+(?:please|now)?/i.test(t) ||
    /deploy\s+the\s+bot/i.test(t)
  ) {
    return { id: 'deploy_now', args: {}, label: 'Deploy now' };
  }




  if (/^resume\s+chain\s+retry\b/i.test(t) || /^retry\s+chain\b/i.test(t)) {
    return { id: 'resume_chain', args: { retry: true }, label: 'Resume chain retry' };
  }
  if (/^resume\s+chain\b/i.test(t) || /^continue\s+chain\b/i.test(t)) {
    return { id: 'resume_chain', args: { retry: false }, label: 'Resume chain' };
  }
  if (/^chain\s+status\b/i.test(t) || /^pause\s+status\b/i.test(t)) {
    return { id: 'chain_status', args: {}, label: 'Chain status' };
  }
  m = t.match(/^swarm\s+research\s+(.+)$/i);
  if (m) {
    const topics = m[1].split('|').map(function (s) { return s.trim(); }).filter(Boolean);
    return { id: 'swarm_research', args: { topics: topics }, label: 'Swarm research' };
  }
  if (/^swarm\s+status\b/i.test(t) || /^hull\s*jobs\b/i.test(t)) {
    return { id: 'swarm_status', args: {}, label: 'Swarm status' };
  }
  m = t.match(/^swarm\s+aggregate(?:\s+(.+))?$/i);
  if (m) {
    const rest = (m[1] || '').trim();
    const ids = rest ? rest.split(/[\s,]+/).filter(Boolean) : [];
    return { id: 'swarm_aggregate', args: { ids: ids }, label: 'Swarm aggregate' };
  }
  m = t.match(/^swarm\s+schedule\s+(.+)$/i);
  if (m) {
    // swarm schedule daily | a | b  OR  swarm schedule 0 1 * * * | a | b
    const raw = m[1].trim();
    let cronExpr = '0 1 * * *';
    let topicsPart = raw;
    if (/^daily\b/i.test(raw)) {
      topicsPart = raw.replace(/^daily\b/i, '').replace(/^\s*[|\-]\s*/, '');
      cronExpr = '0 1 * * *';
    } else if (/^\d/.test(raw) && raw.includes('|')) {
      const parts = raw.split('|').map(function (s) { return s.trim(); });
      cronExpr = parts[0] || cronExpr;
      topicsPart = parts.slice(1).join('|');
    }
    const topics = topicsPart.split('|').map(function (s) { return s.trim(); }).filter(Boolean);
    return { id: 'swarm_schedule', args: { topics: topics, cron: cronExpr }, label: 'Swarm schedule' };
  }
  if (/^swarm\s+schedules\b/i.test(t) || /^swarm\s+list\s+schedules\b/i.test(t)) {
    return { id: 'swarm_schedules', args: {}, label: 'Swarm schedules' };
  }
  if (/^swarm\s+digest\b/i.test(t)) {
    return { id: 'swarm_digest', args: {}, label: 'Swarm digest now' };
  }
  if (/^swarm\s+run\b/i.test(t) || /^swarm\s+run\s+schedule\b/i.test(t)) {
    return { id: 'swarm_run_schedule', args: {}, label: 'Swarm run schedules now' };
  }
  /* Agent-12: specific repo actions FIRST (before bare "repo" list) */
  if (/^confirm\s+repo\s+write\b/i.test(t)) {
    return { id: 'confirm_repo_write', args: {}, label: 'Confirm repo write' };
  }
  m = t.match(/^repo\s+write\s+(.+?)\s*\|\s*([\s\S]+)$/i);
  if (m) {
    return {
      id: 'repo_write',
      args: { path: m[1].trim(), content: m[2].trim() },
      label: 'Repo write (confirm)',
    };
  }
  /* also allow: repo write path (content on next message not supported — need pipe) */
  m = t.match(/^repo\s+write\s+(\S+)\s+([\s\S]+)$/i);
  if (m && t.indexOf('|') < 0) {
    return {
      id: 'repo_write',
      args: { path: m[1].trim(), content: m[2].trim() },
      label: 'Repo write (confirm)',
    };
  }
  m = t.match(/^switch\s+repo\s+(.+)$/i);
  if (m) {
    return { id: 'switch_repo', args: { name: m[1].trim() }, label: 'Switch repo' };
  }
  if (/^repo\s+status\b/i.test(t) || /^git\s+status\b/i.test(t)) {
    return { id: 'repo_status', args: {}, label: 'Repo status' };
  }
  /* bare "repo" / "repos" only — do NOT match "repo write" */
  if (/^repos?\s*$/i.test(t) || /^list\s+repos\b/i.test(t)) {
    return { id: 'repos', args: {}, label: 'List repos' };
  }
  m = t.match(/^social\s+post\s+([\s\S]+)$/i);
  if (m) {
    return { id: 'social_post', args: { text: m[1].trim() }, label: 'Social post' };
  }
  if (/^social\s+fbcheck\b/i.test(t) || /^fbcheck\b/i.test(t)) {
    return { id: 'social_fbcheck', args: {}, label: 'Social FB check' };
  }
  if (/^social\s+digest\b/i.test(t) || /^socialdigest\b/i.test(t)) {
    return { id: 'social_digest', args: {}, label: 'Social digest publish' };
  }
  if (/^social\b/i.test(t) && !/^social\s+post\b/i.test(t)) {
    return { id: 'social_help', args: {}, label: 'Social help' };
  }
  if (/^prod\s+status\b/i.test(t) || /^production\s+status\b/i.test(t)) {
    return { id: 'prod_status', args: {}, label: 'Prod status' };
  }
  if (/^cron\s+health\b/i.test(t) || /^cronhealth\b/i.test(t)) {
    return { id: 'cron_health', args: {}, label: 'Cron health' };
  }
  if (/^resume\s+help\b/i.test(t) || /^safer\s+resume\b/i.test(t)) {
    return { id: 'resume_help', args: {}, label: 'Safer resume help' };
  }
  if (/^deploy\s+tips\b/i.test(t) || /^deploy\s+limit\b/i.test(t)) {
    return { id: 'deploy_tips', args: {}, label: 'Deploy limit tips' };
  }
  if (/^(open\s+)?hub\b/i.test(t) || /^mini\s*app\b/i.test(t) || /^open\s+desktop\b/i.test(t) || /^open\s+phone\b/i.test(t) || /^open\s+builder\b/i.test(t)) {
    return { id: 'open_hub', args: { text: t }, label: 'Open Mini App hub' };
  }
  if (/^keep\s*alive\b/i.test(t) || /^keepalive\b/i.test(t) || /^ping\s+site\b/i.test(t) || /^wake\s+stride/i.test(t)) {
    return { id: 'keep_alive', args: {}, label: 'Keep-alive ping' };
  }
  m = t.match(/^skill\s+(\w+)(?:\s+([\s\S]+))?$/i);
  if (m) {
    return {
      id: 'skill_run',
      args: { name: m[1].trim(), rest: (m[2] || '').trim() },
      label: 'Skill run',
    };
  }

  // Agent-7 macros
  m = t.match(/^(?:run\s+)?macro\s+([a-z0-9_-]+)/i);
  if (m) {
    return { id: 'macro', args: { name: m[1].toLowerCase() }, label: 'Macro' };
  }
  if (/^macros\b/i.test(t) || /^list\s+macros\b/i.test(t)) {
    return { id: 'macro_list', args: {}, label: 'Macro list' };
  }
  // Founder-only heal-hint drill (safe simulated code error)
  if (/^test\s+heal\s*hint\b/i.test(t) || /^simulate\s+code\s+fail\b/i.test(t)) {
    return {
      id: 'chain',
      args: {
        steps: [
          { id: 'heal_drill', args: {}, label: 'Heal drill (simulated code error)' },
          { id: 'seal', args: {}, label: 'Seal v5000' },
        ],
      },
      label: 'Heal-hint drill',
    };
  }

  // Multi-repo
  m = t.match(/(?:switch\s+repo|use\s+repo|git\s+switch)\s+([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)/i);
  if (m) {
    return { id: 'repo_switch', args: { repo: m[1] }, label: 'Repo switch' };
  }
  if (/^(git\s+status|repo\s+status|active\s+repo)\b/i.test(t)) {
    return { id: 'repo_status', args: {}, label: 'Repo status' };
  }

  if (
    /^seal\b/i.test(t) ||
    /project\s+seal/i.test(t) ||
    /system\s+seal/i.test(t) ||
    /show\s+seal/i.test(t) ||
    /v5000\s+seal/i.test(t)
  ) {
    return { id: 'seal', args: {}, label: 'Seal v5000' };
  }

  if (/heal\s*check/i.test(t) || /system\s+health/i.test(t)) {
    return { id: 'healcheck', args: {}, label: 'Healcheck' };
  }

  if (/env\s+list/i.test(t) || /list\s+env/i.test(t) || /show\s+env/i.test(t)) {
    return { id: 'env_list', args: {}, label: 'Env list' };
  }

  // scrape + summarize (+ optional save)
  m = t.match(/(?:scrape|browse|fetch)\s+(\S+)(?:\s+and\s+summarize)?/i);
  if (m || /summarize\s+(https?:\/\/\S+)/i.test(t)) {
    const url =
      (m && m[1]) ||
      (t.match(/(https?:\/\/\S+)/i) || [])[1] ||
      '';
    const save = /\bsave\b/i.test(t) || /\bsupabase\b/i.test(t);
    return {
      id: 'scrape_sum',
      args: { url: url, save: save },
      label: 'Scrape+summarize',
    };
  }

  // Agent-5 orchestration: research ... and save
  m = t.match(
    /(?:deep\s+research|research\s+deep|researchdeep)\s+(?:on\s+)?(.+?)\s+and\s+save/i
  );
  if (m) {
    return {
      id: 'chain',
      args: {
        steps: [
          { id: 'researchdeep', args: { topic: m[1].trim().slice(0, 200) }, label: 'Deep research' },
          {
            id: 'shadow_draft',
            args: { text: 'Research notes: ' + m[1].trim().slice(0, 180) },
            label: 'Save draft notes',
          },
        ],
      },
      label: 'Research+save',
    };
  }

  m = t.match(/(?:deep\s+research|research\s+deep|researchdeep)\s+(?:on\s+)?(.+)$/i);
  if (m) {
    return { id: 'researchdeep', args: { topic: m[1].trim().slice(0, 200) }, label: 'Deep research' };
  }

  m = t.match(/(?:search\s+the\s+web|web\s+search|askweb)\s+(?:for\s+)?(.+)$/i);
  if (m) {
    return { id: 'askweb', args: { q: m[1].trim().slice(0, 200) }, label: 'Web ask' };
  }

  m = t.match(/(?:shadow\s+draft|save\s+draft)\s+(.+)$/i);
  if (m) {
    return { id: 'shadow_draft', args: { text: m[1].trim().slice(0, 500) }, label: 'Shadow draft' };
  }

  if (/list\s+(?:your\s+)?tools/i.test(t) || /what\s+can\s+you\s+(?:do|run)/i.test(t)) {
    return { id: 'tools', args: {}, label: 'Tool list' };
  }

  // Wave 11A safety net — exclude GOD-MODE swarm spawn/units
  if (/^(swarm\s+spawn|swarm\s+units|gswarm|web|preset)\b/i.test(t)) {
    return { id: 'god_mode', args: { raw: t }, label: 'GOD mode' };
  }
  if (/^(swarm|nation|corps|mission|missions)\b/i.test(t)) {
    return { id: 'mission_control', args: { raw: t }, label: 'Mission control' };
  }
  return null;
}

function parseChain(t) {
  const parts = String(t)
    .split(/\s+(?:and|then)\s+/i)
    .map(function (s) {
      return s.trim();
    })
    .filter(Boolean);
  const steps = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parseAgentIntent(parts[i]);
    if (p && p.id !== 'chain') steps.push(p);
  }
  return steps;
}

async function runHullCreate(name) {
  const { createProject } = await import('./hullControl.js');
  if (!name) {
    return { needInput: true, prompt: 'Project name required. Reply with a name only (e.g. pasiya-worker-3).' };
  }
  const created = await createProject({ name: name, gitRepo: '' });
  const id = created.id || created.project?.id || '?';
  const n = created.name || name;
  return (
    '✅ Agent EXECUTED · /hull create\n' +
    'name: ' + n + '\n' +
    'projectId: ' + id
  );
}

async function runHullStatus(ctx) {
  const { handleHullCmd } = await import('./hullControl.js');
  const out = await handleHullCmd('/hull status', ctx);
  return '✅ Agent EXECUTED · /hull status\n\n' + String(out || 'ok').slice(0, 3500);
}

async function runHullList(ctx) {
  const { handleHullCmd } = await import('./hullControl.js');
  const out = await handleHullCmd('/hull list', ctx);
  return '✅ Agent EXECUTED · /hull list\n\n' + String(out || 'ok').slice(0, 3500);
}

async function runDeployNow() {
  try {
    const g = await import('./galaxyGod.js');
    if (typeof g.triggerRedeploy === 'function') {
      const r = await g.triggerRedeploy();
      return '✅ Agent EXECUTED · deploy\n' + JSON.stringify(r).slice(0, 1500);
    }
  } catch (_) {}
  const hook = process.env.VERCEL_DEPLOY_HOOK || process.env.DEPLOY_HOOK_URL;
  if (hook) {
    const res = await fetch(hook, { method: 'POST' });
    return '✅ Agent EXECUTED · deploy hook HTTP ' + res.status;
  }
  return '❌ No deploy hook — set VERCEL_DEPLOY_HOOK';
}

async function runSeal(ctx) {
  try {
    const ph = await import('./prodHardening.js');
    if (typeof ph.fullSealChecklist === 'function') {
      const c = await ph.fullSealChecklist();
      return '✅ Agent EXECUTED · /seal\n\n' + c;
    }
  } catch (_) {}
  try {
    const { handlePhaseFRoute } = await import('./phaseFRoutes.js');
    const out = await handlePhaseFRoute({ cmd: '/seal', text: '/seal', ctx: ctx });
    if (out) {
      return '✅ Agent EXECUTED · /seal (legacy)\n\n' + String(out).slice(0, 3800);
    }
  } catch (_) {}
  return '✅ Agent EXECUTED · /seal\n\n🏆 PasiyaOS sealed through Agent-16. Run: prod status';
}

async function runHealcheck() {
  const keys = [
    'BOT_TOKEN',
    'ADMIN_ID',
    'GROQ_API_KEY',
    'GEMINI_API_KEY',
    'GITHUB_TOKEN',
    'SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'VERCEL_TOKEN',
    'TAVILY_API_KEY',
  ];
  const lines = keys.map(function (k) {
    const ok = Boolean(String(process.env[k] || '').trim());
    return (ok ? '✅' : '❌') + ' ' + k;
  });
  return '✅ Agent EXECUTED · healcheck\n' + lines.join('\n') + '\nPrometheus: OFF (safe)';
}

async function runEnvList(ctx) {
  try {
    const { handleHullCmd } = await import('./hullControl.js');
    const out = await handleHullCmd('/hull env', ctx);
    return '✅ Agent EXECUTED · env list\n\n' + String(out || 'ok').slice(0, 3500);
  } catch (e) {
    return '❌ env list: ' + (e.message || e);
  }
}

async function runResearchDeep(topic, ctx) {
  try {
    const sj = await import('./searchJobs.js');
    if (typeof sj.enqueueDeepResearch === 'function') {
      const job = await sj.enqueueDeepResearch({
        topic: topic,
        chatId: ctx && ctx.chat ? ctx.chat.id : null,
        userId: ctx && ctx.from ? ctx.from.id : null,
      });
      return (
        '✅ Agent EXECUTED · /researchdeep\n' +
        'topic: ' + topic + '\n' +
        'job: ' + (job && job.id ? job.id : job || 'queued')
      );
    }
    if (typeof sj.createJob === 'function') {
      const job = await sj.createJob({
        type: 'deep',
        query: topic,
        chat_id: ctx && ctx.chat ? ctx.chat.id : null,
      });
      return (
        '✅ Agent EXECUTED · /researchdeep\n' +
        'topic: ' + topic + '\n' +
        'job: ' + (job && job.id ? job.id : 'queued')
      );
    }
  } catch (e) {
    return '⚠ research: ' + (e.message || e) + '\nRun: /researchdeep ' + topic;
  }
  return 'Run: /researchdeep ' + topic;
}

async function runAskWeb(q) {
  try {
    const { answerWeb } = await import('./vaneAnswer.js');
    if (typeof answerWeb === 'function') {
      const r = await answerWeb({ query: q, focus: 'web' });
      return '✅ Agent EXECUTED · /askweb\n\n' + String(r && r.text ? r.text : r || '').slice(0, 3500);
    }
  } catch (_) {}
  try {
    const { searchWeb } = await import('./vaneSearch.js');
    if (typeof searchWeb === 'function') {
      const r = await searchWeb(q, { focus: 'web' });
      return '✅ Agent EXECUTED · /askweb\n\n' + String(r || '').slice(0, 3500);
    }
  } catch (e) {
    return '⚠ askweb: ' + (e.message || e);
  }
  return 'Run: /askweb ' + q;
}

async function runShadowDraft(text, ctx) {
  try {
    const st = await import('./shadowTwin.js');
    if (typeof st.saveDraft === 'function') {
      const d = await st.saveDraft({
        text: text,
        userId: ctx && ctx.from ? ctx.from.id : null,
      });
      return '✅ Agent EXECUTED · /shadow draft\n' + JSON.stringify(d).slice(0, 1000);
    }
    if (typeof st.handleShadow === 'function') {
      const out = await st.handleShadow('/shadow draft ' + text, ctx);
      return '✅ Agent EXECUTED · /shadow draft\n' + String(out || 'saved').slice(0, 1500);
    }
  } catch (e) {
    return '⚠ shadow: ' + (e.message || e);
  }
  return 'Run: /shadow draft ' + text;
}

/** Scrape URL (jina / browse) + short summary; optional neural save */
async function runScrapeSum(url, save, ctx) {
  if (!url || !/^https?:\/\//i.test(url)) {
    return { needInput: true, prompt: 'Send a full URL (https://...)' };
  }
  let md = '';
  try {
    const jina = 'https://r.jina.ai/http://' + url.replace(/^https?:\/\//i, '');
    const res = await fetch(jina, { headers: { Accept: 'text/markdown' } });
    md = await res.text();
    md = String(md || '').slice(0, 12000);
  } catch (e) {
    return '❌ scrape failed: ' + (e.message || e);
  }
  let summary = md.slice(0, 1200);
  try {
    const key = process.env.GROQ_API_KEY;
    if (key && md.length > 200) {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + key,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
          temperature: 0.2,
          max_tokens: 400,
          messages: [
            {
              role: 'user',
              content:
                'Summarize in 5 bullet points max 120 words:\n' + md.slice(0, 8000),
            },
          ],
        }),
      });
      const j = await res.json().catch(function () {
        return {};
      });
      const t = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
      if (t) summary = t;
    }
  } catch (_) {}

  let saveLine = '';
  if (save) {
    try {
      const nm = await import('./neuralMemory.js');
      if (typeof nm.addMemory === 'function') {
        await nm.addMemory({
          text: 'URL ' + url + '\n' + summary,
          userId: ctx && ctx.from ? ctx.from.id : null,
        });
        saveLine = '\n💾 Saved to neural memory';
      }
    } catch (_) {
      saveLine = '\n(save skipped — neuralMemory unavailable)';
    }
  }

  return (
    '✅ Agent EXECUTED · scrape+summarize\n' +
    'url: ' + url + '\n\n' +
    summary.slice(0, 3000) +
    saveLine
  );
}



function uidFromCtx(ctx) {
  return String(ctx && ctx.from ? ctx.from.id : '');
}

async function runMacroList() {
  const { listMacros } = await import('./agentPending.js');
  const rows = await listMacros();
  if (!rows.length) return 'No macros. Run sql/AGENT7.sql';
  const lines = ['📋 AGENT MACROS', ''];
  for (const r of rows) {
    lines.push('• ' + r.name + (r.description ? ' — ' + r.description : ''));
  }
  lines.push('', 'Run: macro seal-check');
  return lines.join('\n');
}

async function runMacro(name, ctx, uid) {
  const { getMacro } = await import('./agentPending.js');
  const m = await getMacro(name);
  if (!m) return 'Unknown macro. Try: macros';
  const steps = Array.isArray(m.steps) ? m.steps : [];
  if (!steps.length) return 'Macro has no steps.';
  return runChain(steps, ctx, uid, 0);
}

async function getSbClient() {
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

async function runRepoStatus() {
  const bridge = await import('./repoBridge.js');
  const sb = await getSbClient();
  const active = await bridge.getActiveRepo(sb);
  const gh = await bridge.githubRepoStatus(active.repo);
  return '✅ Agent EXECUTED · repo status\n\n' + bridge.formatRepoStatus(active, gh);
}

async function runRepoSwitch(repo) {
  const bridge = await import('./repoBridge.js');
  const sb = await getSbClient();
  if (!sb) return '❌ Supabase client unavailable for repo switch';
  const r = await bridge.setActiveRepo(sb, repo);
  if (!r.ok) return '❌ ' + r.error;
  const gh = await bridge.githubRepoStatus(r.repo);
  return (
    '✅ Agent EXECUTED · repo switch\n\n' +
    bridge.formatRepoStatus({ repo: r.repo, source: 'db' }, gh)
  );
}

async function runCreateBlueprintAgent(args, ctx) {
  const title = String((args && args.title) || 'Founder blueprint').trim().slice(0, 120);
  const goal = String((args && args.goal) || '').trim().slice(0, 800);
  const notes = String((args && args.notes) || '').trim().slice(0, 500);
  const uid = ctx && ctx.from ? ctx.from.id : null;
  try {
    const vault = await import('./blueprintVault.js');
    const r = await vault.saveBlueprint({ title: title, goal: goal || title, notes: notes, userId: uid });
    const persist = r.persisted ? 'saved' : 'draft (DB optional)';
    return (
      '✅ *Blueprint draft* · `' + (r.id || '') + '`\n' +
      '📌 ' + (r.title || title) + '\n' +
      '🎯 ' + (r.goal || goal || '—').slice(0, 500) + '\n\n' +
      '_' + persist + ' · GODMODEAUTO OFF · not published_\n' +
      'List: `blueprints` · Show: `show blueprint ' + (r.id || '') + '`'
    );
  } catch (e) {
    const id = 'bp_' + Date.now().toString(36);
    return (
      '✅ *Blueprint draft* · `' + id + '`\n' +
      '📌 ' + title + '\n' +
      '🎯 ' + (goal || '—').slice(0, 500) + '\n\n' +
      '_local draft · vault unavailable · GODMODEAUTO OFF_'
    );
  }
}

function toolsHelp() {
  return [
    '🛠 Agent-15/16 · prod hardening · social FB · digest',
    '',
    '• create vercel project named my-worker',
    '• hull status · list projects · seal · healcheck',
    '• deploy now → confirm deploy',
    '• deep research <topic> · search the web <q>',
    '• scrape https://example.com and summarize',
    '• scrape URL and save (neural memory)',
    '• chain: create vercel project named x and seal',
    '• If paused: reply with the missing value (survives cold start)',
    '• deep research TOPIC and save',
    '• switch repo owner/name · git status',
    '• macros · macro seal-check · macro repo-seal',
    '• test heal hint → heal → resume chain',
    '• swarm research topic1 | topic2 | topic3',
    '• resume chain · resume chain retry · chain status',
    '• chain fails → auto-retry transient · code → heal hint',
    '• cancel — abort pending/chain',
    '• blueprint / create blueprint <title> · blueprints · show blueprint id',
  ].join('\n');
}

async function executeOne(intent, ctx) {
  switch (intent.id) {
    case 'hull_create':
      return await runHullCreate(intent.args.name);
    case 'hull_status':
      return await runHullStatus(ctx);
    case 'hull_list':
      return await runHullList(ctx);
    case 'deploy_now':
      return await runDeployNow();
    case 'researchdeep':
      return await runResearchDeep(intent.args.topic, ctx);
    case 'askweb':
      return await runAskWeb(intent.args.q);
    case 'shadow_draft':
      return await runShadowDraft(intent.args.text, ctx);
    case 'seal':
      return await runSeal(ctx);
    case 'healcheck':
      return await runHealcheck();
    case 'env_list':
      return await runEnvList(ctx);
    case 'scrape_sum':
      return await runScrapeSum(intent.args.url, intent.args.save, ctx);
    case 'repo_switch':
      return await runRepoSwitch(intent.args.repo);
    case 'repo_status':
      return await runRepoStatus();
    case 'macro':
      return await runMacro(intent.args.name, ctx, uidFromCtx(ctx));
    case 'macro_list':
      return await runMacroList();
    case 'heal_drill':
      throw new TypeError('Simulated code error: drillFn is not a function');
    case 'swarm_research':
      // Hull B skill id: research (agentSwarm resolves researchdeep→research)
      return (await import('./agentSwarm.js')).swarmResearchTopics(intent.args.topics, ctx);
    case 'swarm_aggregate':
      return (await import('./swarmAggregate.js')).aggregateRecent({
        limit: 8,
        ids: (intent.args && intent.args.ids) || [],
        ownerId: ctx && ctx.from ? String(ctx.from.id) : '',
      });
    case 'swarm_schedule':
      return (await import('./swarmAggregate.js')).scheduleSwarm({
        topics: (intent.args && intent.args.topics) || [],
        cronExpr: (intent.args && intent.args.cron) || '0 1 * * *',
        ownerId: ctx && ctx.from ? String(ctx.from.id) : '',
      });
    case 'swarm_schedules':
      return (await import('./swarmAggregate.js')).listSchedules();
    case 'swarm_digest':
      return (await import('./swarmAggregate.js')).jobSwarmDigest().then(function (r) {
        return '✅ Swarm digest ran · ' + JSON.stringify(r);
      });
    case 'swarm_run_schedule':
      return (await import('./swarmScheduler.js')).runScheduleNow(ctx);
    case 'repos':
      return (await import('./repoAgent.js')).listRepos();
    case 'switch_repo':
      return (await import('./repoAgent.js')).switchRepo(intent.args.name);
    case 'repo_status':
      return (await import('./repoAgent.js')).repoStatus();
    case 'repo_write':
      return (await import('./repoAgent.js')).queueRepoWrite({
        path: intent.args.path,
        content: intent.args.content,
        userId: ctx && ctx.from ? String(ctx.from.id) : '',
      });
    case 'confirm_repo_write': {
      const ap = await import('./agentPending.js');
      const uid = ctx && ctx.from ? String(ctx.from.id) : '';
      let pending = null;
      if (typeof ap.takePendingAction === 'function') {
        pending = await ap.takePendingAction(uid);
      }
      if (!pending || pending.action !== 'repo_write') {
        return 'No pending repo write. Use: repo write path | content';
      }
      const ra = await import('./repoAgent.js');
      const r = await ra.applyRepoWrite(pending.payload || {});
      return '✅ Repo write applied\n' + JSON.stringify(r).slice(0, 500);
    }
    case 'social_post':
      return (await import('./socialPathA.js')).socialPost(intent.args.text);
    case 'social_help':
      return (await import('./socialPathA.js')).socialHelp();
    case 'social_fbcheck':
      return (await import('./socialPathA.js')).socialFbCheck();
    case 'social_digest':
      return (await import('./socialPathA.js')).socialDigest();
    case 'prod_status':
      return (await import('./prodHardening.js')).prodStatus();
    case 'cron_health':
      return (await import('./prodHardening.js')).cronHealth();
    case 'resume_help':
      return (await import('./prodHardening.js')).saferResumeHelp();
    case 'deploy_tips':
      return (await import('./prodHardening.js')).deployLimitTips();
    case 'keep_alive': {
      const ka = await import('./keepAlive.js');
      const r = await ka.runKeepAlive();
      return ka.formatKeepAliveReport(r);
    }
    case 'open_hub': {
      const base =
        process.env.BOT_PUBLIC_URL ||
        process.env.PUBLIC_BASE_URL ||
        (process.env.VERCEL_PROJECT_PRODUCTION_URL
          ? 'https://' + String(process.env.VERCEL_PROJECT_PRODUCTION_URL).replace(/^https?:\/\//, '')
          : 'https://radiant-queen-pasiya-max-v2.vercel.app');
      const root = String(base).replace(/\/$/, '');
      const raw = String((intent.args && intent.args.text) || '');
      let path = '/bot/hub.html';
      if (/phone/i.test(raw)) path = '/bot/phone.html';
      else if (/desktop|pc\b/i.test(raw)) path = '/bot/desktop.html';
      else if (/build/i.test(raw)) path = '/bot/build.html';
      const url = root + path;
      return (
        '🖥 MINI APP\n' +
        url +
        '\n\nHub (stable entry): ' +
        root +
        '/bot/hub.html\n' +
        'Deep links: hub.html?go=desktop|phone|build'
      );
    }
    case 'skill_run': {
      const sk = await import('./hullSkills.js');
      const name = intent.args.name;
      const rest = intent.args.rest || '';
      const payload = { query: rest, text: rest, url: rest };
      if (name === 'httpget' || name === 'browse') payload.url = rest;
      const result = await sk.runSkill(name, payload, {});
      return '🛰 Skill · ' + name + '\n' + (typeof result === 'string' ? result : JSON.stringify(result).slice(0, 3500));
    }
    case 'god_mode': {
      const godRoutes = await import('./godRoutes.js');
      return godRoutes.tryHandle(intent.args.raw || '', ctx);
    }
    case 'mission_control': {
      const missionRoutes = await import('./missionRoutes.js');
      const out = await missionRoutes.tryHandle(intent.args.raw || '', ctx);
      return out != null ? out : '❌ Mission Control empty';
    }
    case 'swarm_status':
      try {
        const hr = await import('./hullRouter.js');
        if (typeof hr.handleHullJobsCmd === 'function') {
          return await hr.handleHullJobsCmd('/hulljobs', ctx);
        }
        if (typeof hr.listJobs === 'function') {
          const rows = await hr.listJobs({ limit: 10 });
          return typeof hr.formatJobs === 'function' ? hr.formatJobs(rows) : JSON.stringify(rows).slice(0, 3000);
        }
      } catch (e) {
        return 'swarm status: ' + (e.message || e) + '\nTry /hulljobs';
      }
      return 'Try /hulljobs';
    case 'create_blueprint':
      return await runCreateBlueprintAgent(intent.args, ctx);
    case 'list_blueprints': {
      const vault = await import('./blueprintVault.js');
      const r = await vault.listBlueprints({ limit: 10 });
      return vault.formatList(r.items || [], r.note || r.error || '');
    }
    case 'show_blueprint': {
      const vault = await import('./blueprintVault.js');
      const row = await vault.getBlueprint(intent.args && intent.args.id);
      return vault.formatOne(row);
    }
    case 'blueprint_help':
      return [
        'Blueprint Vault + Business Pack · 42A',
        '',
        '• create blueprint <title>',
        '• blueprints · show blueprint bp_xxx',
        '• proposal from blueprint bp_xxx',
        '• know <q> · search knowledge <q>',
        '• send alert <message>',
        '• business help',
        '',
        'Draft only · GODMODEAUTO OFF',
      ].join('\n');
    case 'know_search': {
      const bp = await import('./businessPack42.js');
      return await bp.hardKnowledgeSearch(intent.args && intent.args.query);
    }
    case 'alerts_clear': {
      const ah = await import('./alertsHygiene.js');
      const r = await ah.markAlertsSeen(100);
      if (!r.ok) return 'Alerts clear failed: ' + (r.error || 'unknown');
      return (
        '✅ Alerts marked seen: ' +
        r.updated +
        '\nStation / immune unseen count should drop on next check.'
      );
    }
    case 'alerts_help': {
      return [
        '*Alerts · 50B*',
        '· `alerts clear` — mark founder alerts as seen',
        '· `send alert <text>` — queue draft alert',
        '· `alert high <text>` — high priority draft',
        '',
        '_Does not delete history · GODMODEAUTO OFF_',
      ].join('\n');
    }
    case 'sinhala_guide': {
      const g = await import('./sinhalaGuide.js');
      return g.fullGuide();
    }
    case 'send_alert': {
      const bp = await import('./businessPack42.js');
      const uid = ctx && ctx.from ? ctx.from.id : null;
      return await bp.queueFounderAlert({
        message: intent.args && intent.args.message,
        priority: (intent.args && intent.args.priority) || 'normal',
        userId: uid,
      });
    }
    case 'proposal_from_blueprint': {
      const bp = await import('./businessPack42.js');
      return await bp.proposalFromBlueprint(intent.args && intent.args.id);
    }
    case 'business_help': {
      const bp = await import('./businessPack42.js');
      return bp.businessHelp();
    }
    case 'code_lab': {
      const lab = await import('./codeLab.js');
      const raw = String((intent.args && intent.args.raw) || '').trim();
      if (!raw || /^(?:\/?(?:codetest2?|codelab|code\s*lab|judge|problem)|run\s+code|test\s+code)\s*$/i.test(raw)) {
        return lab.helpText();
      }
      // problem *
      if (/^\/?problem\b/i.test(raw)) {
        if (/^\/?problem\s+list\b/i.test(raw)) {
          const r = await lab.problemList();
          if (!r.ok) return '❌ ' + (r.error || 'list failed');
          const items = r.items || [];
          if (!items.length) return 'No stored problems. Create: problem create Title | python | 1 2 => 3';
          return ['📋 Stored problems', '']
            .concat(items.slice(0, 15).map(function (p) {
              return '• `' + (p.problem || p.id || p.slug || '?') + '` · ' + (p.title || p.slug || '');
            }))
            .join('\n');
        }
        if (/^\/?problem\s+run\b/i.test(raw)) {
          const m = raw.match(/^\/?problem\s+run\s+(\S+)\s*[|\-]?\s*([\s\S]+)$/i);
          if (!m) return 'Usage: problem run <id|slug> | <code>';
          const result = await lab.problemRun({ problemId: m[1], code: lab.extractCode(m[2]) });
          return lab.formatJudgeReport(result);
        }
        if (/^\/?problem\s+create\b/i.test(raw)) {
          const rest = raw.replace(/^\/?problem\s+create\s*/i, '');
          const parts = rest.split('|').map(function (s) { return s.trim(); });
          const title = parts[0] || 'Problem';
          let lang = 'python';
          let testsRaw = '';
          if (parts.length >= 3) { lang = parts[1]; testsRaw = parts.slice(2).join('\n'); }
          else if (parts.length === 2) testsRaw = parts[1];
          const tests = lab.parseTests(testsRaw);
          const r = await lab.problemCreate({ title: title, lang: lang, tests: tests });
          if (!r.ok) return '❌ ' + (r.error || 'create failed');
          return [
            '✅ Problem created',
            'ID: `' + (r.id || r.slug || '?') + '`',
            r.slug ? 'Slug: `' + r.slug + '`' : '',
            'Published: ' + (r.published ? 'yes' : 'draft'),
            'Run: problem run ' + (r.slug || r.id) + ' | <code>',
          ].filter(Boolean).join('\n');
        }
        return lab.helpText();
      }
      // judge / codetest2
      if (/^\/?(codetest2|judge|run\s*tests?)\b/i.test(raw)) {
        const parsed = lab.parseJudgeMessage(raw);
        if (!parsed.code || !parsed.tests.length) {
          return 'Usage: codetest2 python | a,b=map(int,input().split());print(a+b) | 1 2 => 3';
        }
        const result = await lab.runTests({
          code: parsed.code,
          lang: parsed.lang,
          tests: parsed.tests,
          checker: parsed.checker,
        });
        return lab.formatJudgeReport(result);
      }
      // plain run
      const langM2 = raw.match(
        /^(?:\/?(?:codetest|codelab|code\s*lab)|run\s+code|test\s+code)\s+(\w+)\b/i
      );
      const lang2 = langM2 ? langM2[1] : null;
      const code2 = lab.extractCode(raw);
      if (!code2) return lab.helpText();
      const result2 = await lab.runInSandbox({ code: code2, lang: lang2 || undefined });
      return lab.formatReport(result2, { code: code2, lang: lang2 });
    }
    case 'tools':
      return toolsHelp();
    default:
      return null;
  }
}

/**
 * Run chain; pause on needInput instead of skipping ahead.
 */
async function runChain(steps, ctx, uid, startIndex) {
  const { withHealRetry, classifyError, guessFileFromError } = await import('./agentHeal.js');
  const lines = ['🔗 Agent-6 CHAIN · ' + steps.length + ' steps'];
  const autoHeal = String(process.env.AGENT_CHAIN_HEAL || '1') === '1';

  for (let i = startIndex || 0; i < steps.length; i++) {
    const s = steps[i];
    if (s.id === 'deploy_now') {
      await setPending(uid, 'deploy_now');
      await chainSave(uid, { steps: steps, index: i + 1, waiting: 'confirm_deploy' });
      lines.push((i + 1) + '. deploy → reply: confirm deploy');
      return lines.join('\n').slice(0, 4000);
    }
    const attempt = await withHealRetry(async function () {
      return executeOne(s, ctx);
    }, {
      maxTransient: 1,
      onCode: async function (err) {
        /* log only — no auto-apply */
      },
    });

    if (!attempt.ok) {
      const kind = attempt.kind || classifyError(attempt.error);
      const hint = attempt.fileHint || guessFileFromError(attempt.error);
      lines.push((i + 1) + '. ' + s.label + ' ❌ ' + String(attempt.error && attempt.error.message ? attempt.error.message : attempt.error).slice(0, 160));
      if (attempt.retries) lines.push('   (retried ' + attempt.retries + 'x transient)');
      if (autoHeal && kind === 'code' && hint) {
        lines.push('🩹 HEAL HINT: /debug file ' + hint + ' :: fix ' + String(attempt.error && attempt.error.message ? attempt.error.message : 'error').slice(0, 80) + ' --local');
        lines.push('   Then: /debug apply <id>  →  wait Ready  →  say: resume chain');
      }
      // Agent-8: persist resume point (survives cold start)
      await chainSave(uid, {
        steps: steps,
        index: i + 1,
        failedIndex: i,
        waiting: 'resume_after_heal',
        intentId: s.id,
        lastError: String(attempt.error && attempt.error.message ? attempt.error.message : attempt.error).slice(0, 200),
        fileHint: hint || null,
      });
      lines.push('Chain paused for heal.');
      lines.push('After /debug apply → say: resume chain  (continues at step ' + (i + 2) + ')');
      lines.push('Or: resume chain retry  (re-run failed step ' + (i + 1) + ')');
      return lines.join('\n').slice(0, 4000);
    }

    const out = attempt.result;
    if (out && typeof out === 'object' && out.needInput) {
      await chainSave(uid, {
        steps: steps,
        index: i,
        waiting: s.id === 'hull_create' ? 'project_name' : 'input',
        intentId: s.id,
      });
      lines.push((i + 1) + '. ' + s.label + ' ⏸ PAUSED');
      lines.push(out.prompt || 'Reply with the missing value.');
      return lines.join('\n').slice(0, 4000);
    }
    lines.push((i + 1) + '. ' + s.label + ' ✅' + (attempt.retries ? ' (retry ok)' : ''));
    if (out) lines.push(String(out).slice(0, 900));
  }
  await chainClear(uid);
  lines.push('✅ Chain complete');
  return lines.join('\n').slice(0, 4000);
}

/**
 * CRITICAL export — telegram.js imports this.
 */
export async function tryAgentExecute({ text, ctx }) {
  // PIPELINE 12C WRAP — classify + log on handled replies
  const __pipeT0 = Date.now();
  const __pipeRaw = String(text || '').trim();
  async function __pipeReturn(out) {
    if (out == null || out === '') return out;
    try {
      const pe = await import('./pipelineEngine.js');
      await pe.finalizePipeline({
        text: __pipeRaw,
        reply: out,
        ms: Date.now() - __pipeT0,
        stage: 'execute',
      });
    } catch (_) {}
    return out;
  }

  if (!isFounder(ctx)) return null;
  if (ctx && ctx.chat && ctx.chat.type && ctx.chat.type !== 'private') return null;

  const uid = String(ctx && ctx.from ? ctx.from.id : '');
  // Support both normal text and document/photo captions
  const raw = String(
    text ||
    (ctx && ctx.message && ctx.message.text) ||
    (ctx && ctx.message && ctx.message.caption) ||
    (ctx && ctx.update && ctx.update.message && ctx.update.message.text) ||
    (ctx && ctx.update && ctx.update.message && ctx.update.message.caption) ||
    ''
  ).trim();

  // ═══ Wave 51B · Sinhala guide + alerts clear — BEFORE any other gate / LLM ═══
  try {
    const r0 = raw.replace(/^\//, '').trim();
    if (
      /^(සිංහල)(\s|$)/i.test(r0) ||
      /^(මෙනු)(\s|$)/i.test(r0) ||
      /^(sinhala)(\s|$)/i.test(r0) ||
      /^(sinhala\s+help|help\s+si|guide\s*si|full\s+guide|founder\s+guide)\b/i.test(r0)
    ) {
      const g = await import('./sinhalaGuide.js');
      return await __pipeReturn(g.fullGuide());
    }
    if (/^alerts?\s+(clear|seen)\b/i.test(r0) || /^clear\s+alerts?\b/i.test(r0)) {
      const ah = await import('./alertsHygiene.js');
      const r = await ah.markAlertsSeen(100);
      if (!r.ok) return await __pipeReturn('Alerts clear failed: ' + (r.error || 'unknown'));
      return await __pipeReturn(
        '✅ Alerts marked seen: ' + r.updated + (r.note ? ' (' + r.note + ')' : '')
      );
    }
  } catch (e) {
    console.error('51B early gate', e && e.message ? e.message : e);
  }

  // ═══ Wave 11 HARD GATE — mission + healer never hit the LLM ═══
  try {
    const rt = String(raw || '').trim().replace(/^\//, '');

    // ═══ Wave 39A · Queen Station ═══
    if (/^(station|hq|controlroom)\b/i.test(rt)) {
      try {
        const stationRoutes = await import('./stationRoutes.js');
        const out = await stationRoutes.tryHandle(rt, ctx);
        if (out != null && out !== '') return out;
        return '🏛 Try: station help · station status · station pulse';
      } catch (e) {
        return '❌ Station: ' + (e.message || e);
      }
    }

    // ═══ Wave 38A · Website Bot-Builder funnel ═══
    if (/^(funnel|weblead|botbuilder)\b/i.test(rt)) {
      try {
        const webLeadRoutes = await import('./webLeadRoutes.js');
        const out = await webLeadRoutes.tryHandle(rt, ctx);
        if (out != null && out !== '') return out;
        return '🌐 Try: funnel help · funnel seed · funnel status';
      } catch (e) {
        return '❌ Funnel: ' + (e.message || e);
      }
    }
    // Morning Pack — never fall through to LLM

    // ═══ Wave 36B · Signal Desk ═══
    if (/^(signal|signals)\b/i.test(rt)) {
      try {
        const signalRoutes = await import('./signalRoutes.js');
        const sOut = await (signalRoutes.tryHandle || signalRoutes.trySignalHandle)(rt, ctx);
        if (sOut != null && sOut !== '') return sOut;
        return '📡 Try: signal help · signal list · signal test';
      } catch (e) {
        return '❌ Signal: ' + (e.message || e);
      }
    }

    // ═══ Wave 36C · Upstash Cache hard-gate ═══
    if (/^(cache|upstash|redis)\b/i.test(rt)) {
      try {
        const upstashRoutes = await import('./upstashRoutes.js');
        const cOut = await upstashRoutes.tryHandle(rt, ctx);
        if (cOut != null && cOut !== '') return cOut;
        return '⚡ Try: cache help · cache ping · cache set k v';
      } catch (e) {
        return '❌ Cache: ' + (e.message || e);
      }
    }

    // ═══ Setup-2 · Pipeline Desk + Content Calendar ═══
    if (/^(desk)\b/i.test(rt) || /^inbox\s+reply\b/i.test(rt)) {
      try {
        const pipelineDeskRoutes = await import('./pipelineDeskRoutes.js');
        const dOut = await pipelineDeskRoutes.tryHandle(rt, ctx);
        if (dOut != null && dOut !== '') return dOut;
        return '🛎️ Try: desk help · desk reply <inboxId>';
      } catch (e) {
        return '❌ Desk: ' + (e.message || e);
      }
    }
    if (/^(content)\b/i.test(rt)) {
      try {
        const contentCalendarRoutes = await import('./contentCalendarRoutes.js');
        const cOut = await contentCalendarRoutes.tryHandle(rt, ctx);
        if (cOut != null && cOut !== '') return cOut;
        return '🗓 Try: content help · content today';
      } catch (e) {
        return '❌ Content: ' + (e.message || e);
      }
    }

    // ═══ Setup-3 · COO + Incident + Deploy Gate ═══
    if (/^(coo)\b/i.test(rt)) {
      try {
        const cooRoutes = await import('./cooRoutes.js');
        const out = await (cooRoutes.tryHandle || cooRoutes.tryCooHandle)(rt, ctx);
        if (out != null && out !== '') return out;
        return '👑 Try: coo · coo board · coo help';
      } catch (e) {
        return '❌ COO: ' + (e.message || e);
      }
    }
    if (/^(incident|inc)\b/i.test(rt)) {
      try {
        const incidentRoutes = await import('./incidentRoutes.js');
        const out = await (incidentRoutes.tryHandle || incidentRoutes.tryIncidentHandle)(rt, ctx);
        if (out != null && out !== '') return out;
        return '🛡 Try: incident scan · incident help';
      } catch (e) {
        return '❌ Incident: ' + (e.message || e);
      }
    }
    if (/^(dgate)\b/i.test(rt) || /^deploy\s+(gate|advice|gatekeeper)\b/i.test(rt.replace(/\s+/g, ' '))) {
      try {
        const deployGateRoutes = await import('./deployGateRoutes.js');
        const out = await (deployGateRoutes.tryHandle || deployGateRoutes.tryDeployGateHandle)(rt, ctx);
        if (out != null && out !== '') return out;
        return '🚧 Try: deploy gate · deploy advice · dgate';
      } catch (e) {
        return '❌ DeployGate: ' + (e.message || e);
      }
    }


    // ═══ Setup-4 · Publish Bus + Channel Autopilot ═══
    if (/^(publish|pub)\b/i.test(rt)) {
      try {
        const publishBusRoutes = await import('./publishBusRoutes.js');
        const out = await publishBusRoutes.tryHandle(rt, ctx);
        if (out != null && out !== '') return out;
        return '🚌 Try: publish help · publish pack | topic';
      } catch (e) {
        return '❌ Publish: ' + (e.message || e);
      }
    }
    if (/^(channel)\b/i.test(rt)) {
      try {
        const channelAutopilotRoutes = await import('./channelAutopilotRoutes.js');
        const out = await channelAutopilotRoutes.tryHandle(rt, ctx);
        if (out != null && out !== '') return out;
        // null → fall through to receptionist channel post/list
      } catch (e) {
        return '❌ ChannelAuto: ' + (e.message || e);
      }
    }

    // ═══ Setup-5 · Revenue + Proposal + Knowledge ═══
    if (/^(revenue|pipeline)\b/i.test(rt)) {
      try {
        const revenueRoutes = await import('./revenueRoutes.js');
        const out = await revenueRoutes.tryHandle(rt, ctx);
        if (out != null && out !== '') return out;
        return '💰 Try: revenue · revenue board · revenue help';
      } catch (e) {
        return '❌ Revenue: ' + (e.message || e);
      }
    }
    if (/^(proposal|proposals)\b/i.test(rt)) {
      try {
        // Wave 42 — proposal from blueprint BEFORE generic proposal menu
        const mFrom = rt.match(/^proposal\s+from\s+blueprint\s+(\S+)/i);
        if (mFrom) {
          const bp = await import('./businessPack42.js');
          return await bp.proposalFromBlueprint(mFrom[1]);
        }
        const proposalRoutes = await import('./proposalRoutes.js');
        const out = await proposalRoutes.tryHandle(rt, ctx);
        if (out != null && out !== '') return out;
        return '📄 Try: proposal pack | Client | amount | scope · proposal from blueprint bp_xxx';
      } catch (e) {
        return '❌ Proposal: ' + (e.message || e);
      }
    }
    if (/^(know|knowledge|search\s+knowledge)\b/i.test(rt)) {
      try {
        // Wave 42 hard path first (no LLM invent)
        const m = rt.match(/^(?:know|knowledge|search\s+knowledge)\s+(.+)$/i);
        if (m && m[1]) {
          const bp = await import('./businessPack42.js');
          return await bp.hardKnowledgeSearch(m[1].trim());
        }
        const knowledgeRoutes = await import('./knowledgeRoutes.js');
        const out = await knowledgeRoutes.tryHandle(rt, ctx);
        if (out != null && out !== '') return out;
        const bp2 = await import('./businessPack42.js');
        return bp2.businessHelp();
      } catch (e) {
        return 'Knowledge: ' + (e.message || e);
      }
    }

    if (/^(graph|memgraph)\b/i.test(rt)) {
      try {
        const memoryGraphRoutes = await import('./memoryGraphRoutes.js');
        const out = await memoryGraphRoutes.tryHandle(rt, ctx);
        if (out != null && out !== '') return out;
        return '🗂 Try: graph help · graph add person | Name | note';
      } catch (e) {
        return '❌ Graph: ' + (e.message || e);
      }
    }

    // ═══ Wave 36A · GitHub Ops (keep after 36A deploy) ═══
    if (/^(gops|githubops|ghops)\b/i.test(rt)) {
      try {
        const gopsRoutes = await import('./gopsRoutes.js');
        const gOut = await gopsRoutes.tryHandle
          ? await gopsRoutes.tryHandle(rt, ctx)
          : await gopsRoutes.tryGopsHandle(rt, ctx);
        if (gOut != null && gOut !== '') return gOut;
        return '🛠 Try: gops help · gops repo · gops issues · gops actions';
      } catch (e) {
        return '❌ GOps: ' + (e.message || e);
      }
    }

    if (/^(yt|youtube)\b/i.test(rt)) {
      try {
        const youtubeRoutes = await import('./youtubeRoutes.js');
        const yOut = await youtubeRoutes.tryHandle(rt, ctx);
        if (yOut != null && yOut !== '') return yOut;
        return '🎬 Try: yt help · yt draft Title | description · yt pack <id>';
      } catch (e) {
        return '❌ YouTube: ' + (e.message || e);
      }
    }

    if (/^(substack)\b/i.test(rt)) {
      try {
        const substackRoutes = await import('./substackRoutes.js');
        const sOut = await substackRoutes.tryHandle(rt, ctx);
        if (sOut != null && sOut !== '') return sOut;
        return '📰 Try: substack help · substack draft Title | body · substack list';
      } catch (e) {
        return '❌ Substack: ' + (e.message || e);
      }
    }

    if (/^(blog)\b/i.test(rt)) {
      try {
        const blogRoutes = await import('./blogRoutes.js');
        const bOut = await blogRoutes.tryHandle(rt, ctx);
        if (bOut != null && bOut !== '') return bOut;
        return '📝 Try: blog help · blog draft Title | body · blog list';
      } catch (e) {
        return '❌ Blog: ' + (e.message || e);
      }
    }

if (/^(inbox|receptionist|channel|reception)\b/i.test(rt)) {
      try {
        const receptionistRoutes = await import('./receptionistRoutes.js');
        const rOut = await receptionistRoutes.tryHandle(rt, ctx);
        if (rOut != null && rOut !== '') return rOut;
        return '🛎️ Try: inbox list · inbox help · channel draft <text>';
      } catch (e) {
        return '❌ Receptionist: ' + (e.message || e);
      }
    }

if (/^(lead|leads)\b/i.test(rt)) {
      try {
        const leadsRoutes = await import('./leadsRoutes.js');
        const lOut = await leadsRoutes.tryHandle(rt, ctx);
        if (lOut != null && lOut !== '') return lOut;
      } catch (e) {
        return '❌ Lead: ' + (e.message || e);
      }
    }

if (/^(wiki)\b/i.test(rt)) {
      try {
        const wikiRoutes = await import('./wikiRoutes.js');
        const wOut = await wikiRoutes.tryHandle(rt, ctx);
        if (wOut != null && wOut !== '') return wOut;
      } catch (e) {
        return '❌ Wiki: ' + (e.message || e);
      }
    }

if (/^(architect|arch)\b/i.test(rt)) {
      try {
        const architectRoutes = await import('./architectRoutes.js');
        const aOut = await architectRoutes.tryHandle(rt, ctx);
        if (aOut != null && aOut !== '') return aOut;
      } catch (e) {
        return '❌ Architect: ' + (e.message || e);
      }
    }

if (/^(forge|codeforge)\b/i.test(rt)) {
      try {
        const codeForgeRoutes = await import('./codeForgeRoutes.js');
        const fOut = await codeForgeRoutes.tryHandle(rt, ctx);
        if (fOut != null && fOut !== '') return fOut;
      } catch (e) {
        return '❌ Forge: ' + (e.message || e);
      }
    }

if (/^(vision|scan|explain)\b/i.test(rt) || /^කියවන්න\b/i.test(rt)) {
      try {
        const visionRoutes = await import('./visionRoutes.js');
        const vOut = await visionRoutes.tryHandle(rt, ctx);
        if (vOut != null && vOut !== '') return vOut;
      } catch (e) {
        return '❌ Vision: ' + (e.message || e);
      }
    }

if (/^(decide|decision|decisions)\b/i.test(rt)) {
      try {
        const decisionsRoutes = await import('./decisionsRoutes.js');
        const dOut = await decisionsRoutes.tryHandle(rt, ctx);
        if (dOut != null && dOut !== '') return dOut;
        return '❌ Decide empty.';
      } catch (e) {
        return '❌ Decide: ' + (e.message || e);
      }
    }

if (/^(queen)\b/i.test(rt)) {
      try {
        const queenRoutes = await import('./queenRoutes.js');
        const qOut = await queenRoutes.tryHandle(rt, ctx);
        if (qOut != null && qOut !== '') return qOut;
        return '❌ Queen empty.';
      } catch (e) {
        return '❌ Queen: ' + (e.message || e);
      }
    }

if (/^(mega)\b/i.test(rt)) {
      try {
        const megaRoutes = await import('./megaRoutes.js');
        const mOut = await megaRoutes.tryHandle(rt, ctx);
        if (mOut != null && mOut !== '') {
          return typeof __pipeReturn === 'function' ? await __pipeReturn(mOut) : mOut;
        }
        return typeof __pipeReturn === 'function' ? await __pipeReturn('❌ Mega empty.') : '❌ Mega empty.';
      } catch (e) {
        const msg = '❌ Mega: ' + (e && e.message ? e.message : e);
        return typeof __pipeReturn === 'function' ? await __pipeReturn(msg) : msg;
      }
    }

    if (/^(morning)\b/i.test(rt)) {
      try {
        const platformRoutes = await import('./platformRoutes.js');
        const pOut = await platformRoutes.tryHandle(rt, ctx);
        if (pOut != null && pOut !== '') {
          return typeof __pipeReturn === 'function' ? await __pipeReturn(pOut) : pOut;
        }
        return typeof __pipeReturn === 'function'
          ? await __pipeReturn('❌ Morning Pack empty.')
          : '❌ Morning Pack empty.';
      } catch (e) {
        const msg = '❌ Morning Pack: ' + (e && e.message ? e.message : e);
        return typeof __pipeReturn === 'function' ? await __pipeReturn(msg) : msg;
      }
    }

                        if (/^(site|webmaster|webmaster)\b/i.test(rt)) {
      const webMasterRoutes = await import('./webMasterRoutes.js');
      const wOut = await webMasterRoutes.tryHandle(rt, ctx);
      if (wOut != null && wOut !== '') return typeof __pipeReturn === 'function' ? await __pipeReturn(wOut) : wOut;
      return typeof __pipeReturn === 'function' ? await __pipeReturn('❌ Site empty.') : '❌ Site empty.';
    }
    if (/^(deploy|guardian)\b/i.test(rt) && !/^deploy\s+(gate|advice|gatekeeper)\b/i.test(rt)) {
      const deployRoutes = await import('./deployRoutes.js');
      const dOut = await deployRoutes.tryHandle(rt, ctx);
      if (dOut != null && dOut !== '') return typeof __pipeReturn === 'function' ? await __pipeReturn(dOut) : dOut;
      return typeof __pipeReturn === 'function' ? await __pipeReturn('❌ Deploy Guardian empty.') : '❌ Deploy Guardian empty.';
    }
    if (/^(god|twin|empire|deal|gswarm|unit|web|preset)\b/i.test(rt) || /^(swarm\s+spawn|swarm\s+units|gswarm|web|preset)\b/i.test(rt)) {
      const godRoutes = await import('./godRoutes.js');
      const gOut = await godRoutes.tryHandle(rt, ctx);
      if (gOut != null && gOut !== '') return typeof __pipeReturn === 'function' ? await __pipeReturn(gOut) : gOut;
      return typeof __pipeReturn === 'function' ? await __pipeReturn('❌ GOD returned empty.') : '❌ GOD returned empty.';
    }

    if (/^(swarm|nation|corps|mission|missions)\b/i.test(rt)) {
      const missionRoutes = await import('./missionRoutes.js');
      const missionOut = await missionRoutes.tryHandle(rt, ctx);
      if (missionOut != null && missionOut !== '') return await __pipeReturn(missionOut);
      return await __pipeReturn('❌ Mission Control returned empty. Check missionControl.js + SQL tables.');
    }
    if (/^(heal|immune|playbook|playbooks)\b/i.test(rt)) {
      const healerRoutes = await import('./healerRoutes.js');
      const healOut = await healerRoutes.tryHandle(rt, ctx);
      if (healOut != null && healOut !== '') return await __pipeReturn(healOut);
      return await __pipeReturn('❌ Healer returned empty.');
    }
    if (/^(sentinel|audit|auditor|cyber)\b/i.test(rt)) {
      const sentinelRoutes = await import('./sentinelRoutes.js');
      const sOut = await sentinelRoutes.tryHandle(rt, ctx);
      if (sOut != null && sOut !== '') return await __pipeReturn(sOut);
      return await __pipeReturn('❌ Sentinel returned empty.');
    }
    if (/^(scout|intel)\b/i.test(rt)) {
      const scoutRoutes = await import('./scoutRoutes.js');
      const scOut = await scoutRoutes.tryHandle(rt, ctx);
      if (scOut != null && scOut !== '') return await __pipeReturn(scOut);
      return await __pipeReturn('❌ Scout returned empty.');
    }
    if (/^(codeswarm|codeheal|fixswarm)\b/i.test(rt)) {
      const codeSwarmRoutes = await import('./codeSwarmRoutes.js');
      const csOut = await codeSwarmRoutes.tryHandle(rt, ctx);
      if (csOut != null && csOut !== '') return await __pipeReturn(csOut);
      return await __pipeReturn('❌ Code Swarm returned empty.');
    }
    if (/^(omni|omnimind)\b/i.test(rt)) {
      const omniRoutes = await import('./omniRoutes.js');
      const oOut = await omniRoutes.tryHandle(rt, ctx);
      if (oOut != null && oOut !== '') return typeof __pipeReturn === 'function' ? await __pipeReturn(oOut) : oOut;
      return typeof __pipeReturn === 'function' ? await __pipeReturn('❌ OMNI returned empty.') : '❌ OMNI returned empty.';
    }
    if (/^(coverage|stations)\b/i.test(rt)) {
      const coverageRoutes = await import('./coverageRoutes.js');
      const cOut = await coverageRoutes.tryHandle(rt, ctx);
      if (cOut != null && cOut !== '') return typeof __pipeReturn === 'function' ? await __pipeReturn(cOut) : cOut;
      return typeof __pipeReturn === 'function' ? await __pipeReturn('❌ Coverage returned empty.') : '❌ Coverage returned empty.';
    }
    if (/^(lab|laboratory|researchnet)\b/i.test(rt)) {
      const labRoutes = await import('./labRoutes.js');
      const lOut = await labRoutes.tryHandle(rt, ctx);
      if (lOut != null && lOut !== '') return await __pipeReturn(lOut);
      return await __pipeReturn('❌ Lab returned empty.');
    }
    if (/^(pipeline)\b/i.test(rt)) {
      const pipelineRoutes = await import('./pipelineRoutes.js');
      const pOut = await pipelineRoutes.tryHandle(rt, ctx);
      if (pOut != null && pOut !== '') return await __pipeReturn(pOut);
      return await __pipeReturn('❌ Pipeline returned empty.');
    }
    if (/^(qa|legion)\b/i.test(rt)) {
      const qaRoutes = await import('./qaRoutes.js');
      const qOut = await qaRoutes.tryHandle(rt, ctx);
      if (qOut != null && qOut !== '') return await __pipeReturn(qOut);
      return await __pipeReturn('❌ QA Legion returned empty.');
    }
  } catch (e) {
    const rt = String(raw || '').trim();
    if (/^(swarm|nation|corps|mission|missions)\b/i.test(rt)) {
      return '❌ Mission Control error: ' + (e && e.message ? e.message : e);
    }
    if (/^(heal|immune|playbook|playbooks)\b/i.test(rt)) {
      return '❌ Healer error: ' + (e && e.message ? e.message : e);
    }
    if (/^(sentinel|audit|auditor|cyber)\b/i.test(rt)) {
      return '❌ Sentinel error: ' + (e && e.message ? e.message : e);
    }
    if (/^(scout|intel)\b/i.test(rt)) {
      return '❌ Scout error: ' + (e && e.message ? e.message : e);
    }
  }

  // Agent-18 · cron-job.org manager (list/create/heal/delete)
  try {
    const cronRoutes = await import('./cronRoutes.js');
    const cronOut = await cronRoutes.tryHandle(ctx, raw);
    if (cronOut != null) return cronOut;
  } catch (e) {
    console.error('cronRoutes', e && e.message ? e.message : e);
  }

  // Agent-19 · SnapDeploy Manager (list/status/logs/restart/wake/heal/deploy/quota)
  try {
    const snapRoutes = await import('./snapRoutes.js');
    const snapOut = await snapRoutes.tryHandle(raw);
    if (snapOut != null) return snapOut;
  } catch (e) {
    console.error('snapRoutes', e && e.message ? e.message : e);
  }

  // Agent-20 · Make.com Manager
  try {
    const makeRoutes = await import('./makeRoutes.js');
    const makeOut = await makeRoutes.tryHandle(raw);
    if (makeOut != null) return makeOut;
  } catch (e) {
    console.error('makeRoutes', e && e.message ? e.message : e);
  }

  // Agent-21 · Supabase Storage Vault
  try {
    const vaultRoutes = await import('./vaultRoutes.js');
    const vaultOut = await vaultRoutes.tryHandle(raw, ctx);
    if (vaultOut != null) return vaultOut;
  } catch (e) {
    console.error('vaultRoutes', e && e.message ? e.message : e);
  }

  // Agent-22 · Memory Brain (pgvector)
  try {
    const memoryRoutes = await import('./memoryRoutes.js');
    const memOut = await memoryRoutes.tryHandle(raw, ctx);
    if (memOut != null) return memOut;
  } catch (e) {
    console.error('memoryRoutes', e && e.message ? e.message : e);
  }

  // Agent-23 · God Health Monitor
  try {
    const healthRoutes = await import('./healthRoutes.js');
    const healthOut = await healthRoutes.tryHandle(raw);
    if (healthOut != null) return healthOut;
  } catch (e) {
    console.error('healthRoutes', e && e.message ? e.message : e);
  }

  // Agent-24 · Upstash Redis Cache (safe additive — no-op if env missing)
  try {
    const upstashRoutes = await import('./upstashRoutes.js');
    const cacheOut = await upstashRoutes.tryHandle(raw);
    if (cacheOut != null) return cacheOut;
  } catch (e) {
    console.error('upstashRoutes', e && e.message ? e.message : e);
  }

  // Agent-25 · AI Document Analyst (RAG)
  try {
    const docRoutes = await import('./docRoutes.js');
    const docOut = await docRoutes.tryHandle(raw, ctx);
    if (docOut != null) return docOut;
  } catch (e) {
    console.error('docRoutes', e && e.message ? e.message : e);
  }

  // Agent-26 · Night Operator
  try {
    const nightRoutes = await import('./nightRoutes.js');
    const nightOut = await nightRoutes.tryHandle(raw, ctx);
    if (nightOut != null) return nightOut;
  } catch (e) {
    console.error('nightRoutes', e && e.message ? e.message : e);
  }



  // Phase 5 — Queen Shadow
  try {
    const shadowRoutes = await import('./shadowRoutes.js');
    const shadowOut = await shadowRoutes.tryHandle(raw);
    if (shadowOut != null) return shadowOut;
  } catch (e) {
    console.error('shadowRoutes', e && e.message ? e.message : e);
  }

  // Phase 5 — Second Brain
  try {
    const brainRoutes = await import('./brainRoutes.js');
    const brainOut = await brainRoutes.tryHandle(raw);
    if (brainOut != null) return brainOut;
  } catch (e) {
    console.error('brainRoutes', e && e.message ? e.message : e);
  }

  try {
    const rtD = String(raw || '').trim().replace(/^\//, '');
    // Deploy Gatekeeper wins for gate/advice (never fall to old guardian menu)
    if (/^(dgate)\b/i.test(rtD) || /^deploy\s+(gate|advice|gatekeeper)\b/i.test(rtD)) {
      const deployGateRoutes = await import('./deployGateRoutes.js');
      const gOut = await (deployGateRoutes.tryHandle || deployGateRoutes.tryDeployGateHandle)(rtD, ctx);
      if (gOut != null && gOut !== '') return gOut;
    }
    if (/^(deploy|guardian)\b/i.test(rtD) && !/^deploy\s+(gate|advice|gatekeeper)\b/i.test(rtD)) {
      const deployRoutes = await import('./deployRoutes.js');
      const dOut = await deployRoutes.tryHandle(rtD, ctx);
      if (dOut != null) return dOut;
    }
  } catch (e) { console.error('deployRoutes', e); }

  // Wave 11A · Mission Control — GOD units first
  try {
    const rt0 = String(raw || '').trim().replace(/^\//, '');
    if (/^(god|twin|empire|deal|gswarm|unit|web|preset)\b/i.test(rt0) || /^(swarm\s+spawn|swarm\s+units)\b/i.test(rt0)) {
      const godRoutes = await import('./godRoutes.js');
      const gOut = await godRoutes.tryHandle(rt0, ctx);
      if (gOut != null) return gOut;
    }
    const missionRoutes = await import('./missionRoutes.js');
    const missionOut = await missionRoutes.tryHandle(raw, ctx);
    if (missionOut != null) return missionOut;
  } catch (e) {
    console.error('missionRoutes', e && e.message ? e.message : e);
  }

  // Platform: drive list / mail test / tts / bank list
  try {
    const platformRoutes = await import('./platformRoutes.js');
    const platformOut = await platformRoutes.tryHandle(raw, ctx);
    if (platformOut != null) return platformOut;
  } catch (e) {
    console.error('platformRoutes', e && e.message ? e.message : e);
  }

  // Agent-27 · Evidence Engine Phase 1
  try {
    const thinkRoutes = await import('./thinkRoutes.js');
    const thinkOut = await thinkRoutes.tryHandle(raw, ctx);
    if (thinkOut != null) return thinkOut;
  } catch (e) {
    console.error('thinkRoutes', e && e.message ? e.message : e);
  }

  // Sentry Manager
  try {
    const sentryRoutes = await import('./sentryRoutes.js');
    const sentryOut = await sentryRoutes.tryHandle(raw, ctx);
    if (sentryOut != null) return sentryOut;
  } catch (e) {
    console.error('sentryRoutes', e && e.message ? e.message : e);
  }

  // Agent-31 · Render Manager
  try {
    const renderRoutes = await import('./renderRoutes.js');
    const renderOut = await renderRoutes.tryHandle(raw, ctx);
    if (renderOut != null) return renderOut;
  } catch (e) {
    console.error('renderRoutes', e && e.message ? e.message : e);
  }

  // Command catalog (Sinhala)
  try {
    if (/^(commands?|cmdlist|විධාන)\b/i.test(String(raw || '').trim())) {
      const { formatCommandCatalog } = await import('./commandCatalog.js');
      const admin = String(process.env.ADMIN_ID || process.env.FOUNDER_ID || '').trim();
      const uid = String(ctx?.from?.id || '');
      return formatCommandCatalog({ sinhala: true, founder: !!(admin && uid === admin) });
    }
  } catch (e) {
    console.error('commandCatalog', e && e.message ? e.message : e);
  }

  // Agent-4: resume paused chain if user sends a bare value
  const paused = await chainLoad(uid);
  if (paused && paused.waiting && !raw.startsWith('/')) {
    if (/^(cancel|no|නැ|එපා)\s*$/i.test(raw)) {
      await chainClear(uid);
      await takePending(uid);
      return '✅ Chain/pending cancelled.';
    }
    if (paused.waiting === 'confirm_deploy') {
      if (/^(confirm|yes|ඔව්|හරි)/i.test(raw) || /^confirm\s+deploy/i.test(raw)) {
        await takePending(uid);
        const dep = await runDeployNow();
        const steps = paused.steps || [];
        const next = await runChain(steps, ctx, uid, paused.index || 0);
        return dep + '\n\n' + next;
      }
    }
    if (paused.waiting === 'project_name' || paused.waiting === 'input') {
      const name = extractProjectName(raw);
      if (!name && paused.waiting === 'project_name') {
        return 'Still need a project name (1–48 chars: letters, numbers, - _).';
      }
      const steps = (paused.steps || []).slice();
      const idx = paused.index || 0;
      if (steps[idx] && steps[idx].id === 'hull_create') {
        steps[idx] = {
          id: 'hull_create',
          args: { name: name },
          label: 'Hull create',
        };
      }
      await chainClear(uid);
      return await runChain(steps, ctx, uid, idx);
    }
  }

  const intent = parseAgentIntent(raw);
  if (!intent) {
    const q = String(raw || '').toLowerCase();
    const asksSystem =
      /architecture|stack|system|queen os|what was added|how do you work|self-?aware|පද්දති|අලුතෙන්|මොනවද එකතු/i.test(q);
    if (asksSystem) {
      try {
        const sp = await import('./systemPrompt.js');
        const brief = typeof sp.getSelfAwarenessBlockAsync === 'function'
          ? await sp.getSelfAwarenessBlockAsync()
          : (sp.getSelfAwarenessBlock && sp.getSelfAwarenessBlock());
        return (
          '🏛 *Queen OS — truthful system answer*\n\n' +
          String(brief || '').slice(0, 3500) +
          '\n\n_Commands: station status · health · funnel status_'
        );
      } catch (e) {
        return 'Use `station status` or `health` for live facts.';
      }
    }

    // Mega Guardian — known OS commands must never silent-fallthrough to LLM
    try {
      const mg = await import('./megaGuardian.js');
      if (typeof mg.looksLikeOsCommand === 'function' && mg.looksLikeOsCommand(raw)) {
        const msg = mg.fallthroughMessage
          ? mg.fallthroughMessage(raw)
          : ('🛡 Command-like text was not handled: `' + String(raw).slice(0, 40) + '`. Try the family help menu.');
        return typeof __pipeReturn === 'function' ? await __pipeReturn(msg) : msg;
      }
    } catch (_) {}
    return null;
  }

  try {
    if (intent.id === 'confirm_pending') {
      const action = await takePending(uid);
      if (!action) return 'No pending action.';
      if (action === 'deploy_now') return await runDeployNow();
      return 'Unknown pending cleared.';
    }
    if (intent.id === 'cancel_pending') {
      try { await clearPending(uid); } catch (_) {}
      await chainClear(uid);
      return '✅ Pending/chain cancelled.';
    }
    if (intent.id === 'deploy_now') {
      await setPending(uid, 'deploy_now');
      return '⚠ CONFIRM GATE · deploy\nReply: confirm deploy\nOr: cancel';
    }


    if (intent.id === 'chain_status') {
      const st = await chainLoad(uid);
      if (!st || !st.steps) return 'No paused chain.';
      const steps = st.steps || [];
      const idx = typeof st.index === 'number' ? st.index : 0;
      const lines = [
        '⏸ CHAIN STATUS',
        'steps: ' + steps.length,
        'next index: ' + idx + (idx < steps.length ? ' (' + (steps[idx].label || steps[idx].id) + ')' : ' (done)'),
        'waiting: ' + (st.waiting || '—'),
        st.lastError ? 'lastError: ' + st.lastError : '',
        st.fileHint ? 'fileHint: ' + st.fileHint : '',
        '',
        'resume chain · resume chain retry · cancel',
      ];
      return lines.filter(Boolean).join('\n');
    }
    if (intent.id === 'resume_chain') {
      const st = await chainLoad(uid);
      if (!st || !st.steps) return 'No paused chain. Run a chain first.';
      const steps = st.steps;
      let idx = typeof st.index === 'number' ? st.index : 0;
      // Default after heal: skip failed step (index already stored as i+1).
      // "resume chain retry" re-runs failed step.
      if (st.waiting === 'resume_after_heal' && !intent.args.retry) {
        if (typeof st.failedIndex === 'number') idx = st.failedIndex + 1;
        else idx = Math.max(idx, 0);
      }
      if (intent.args.retry && typeof st.failedIndex === 'number') {
        idx = st.failedIndex;
      }
      if (idx >= steps.length) {
        await chainClear(uid);
        return '✅ Chain already past last step — cleared pause state.';
      }
      await chainSave(uid, { steps: steps, index: idx, waiting: null });
      return await runChain(steps, ctx, uid, idx);
    }
    if (intent.id === 'swarm_aggregate' || intent.id === 'swarm_schedule' || intent.id === 'swarm_schedules' || intent.id === 'swarm_digest' || intent.id === 'swarm_run_schedule' || intent.id === 'repos' || intent.id === 'switch_repo' || intent.id === 'repo_status' || intent.id === 'repo_write' || intent.id === 'confirm_repo_write' || intent.id === 'social_post' || intent.id === 'social_help' || intent.id === 'social_fbcheck' || intent.id === 'social_digest' || intent.id === 'skill_run' || intent.id === 'prod_status' || intent.id === 'cron_health' || intent.id === 'resume_help' || intent.id === 'deploy_tips' || intent.id === 'open_hub' || intent.id === 'keep_alive') {
      return await executeOne(intent, ctx);
    }
    if (intent.id === 'swarm_research') {
      return await executeOne(intent, ctx);
    }
    if (intent.id === 'chain') {
      return await runChain(intent.args.steps || [], ctx, uid, 0);
    }

    // Single hull_create with missing name → pause (Agent-4)
    if (intent.id === 'hull_create' && !intent.args.name) {
      await chainSave(uid, {
        steps: [intent],
        index: 0,
        waiting: 'project_name',
        intentId: 'hull_create',
      });
      return '⏸ Project name required.\nReply with a name only (e.g. pasiya-worker-3).';
    }

    const out = await executeOne(intent, ctx);
    if (out && typeof out === 'object' && out.needInput) {
      await chainSave(uid, {
        steps: [intent],
        index: 0,
        waiting: intent.id === 'hull_create' ? 'project_name' : 'input',
        intentId: intent.id,
      });
      return '⏸ ' + (out.prompt || 'Reply with the missing value.');
    }
    if (out) return out;
    return '❌ Agent: empty handler for ' + intent.id;
  } catch (e) {
    return '❌ Agent failed (' + intent.label + '): ' + (e.message || e);
  }
}

export default {
  tryAgentExecute: tryAgentExecute,
  parseAgentIntent: parseAgentIntent,
  toolsHelp: toolsHelp,
  isFounder: isFounder,
};
