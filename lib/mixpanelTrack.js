/**
 * Wave 45B — Mixpanel (FREE: up to 1M events/month)
 * Env: MIXPANEL_TOKEN (project token from Mixpanel settings)
 * Silent no-op if token missing.
 */
const MP_URL = 'https://api.mixpanel.com/track';

export function mixpanelToken() {
  return String(process.env.MIXPANEL_TOKEN || process.env.MIXPANEL_PROJECT_TOKEN || '').trim();
}

/**
 * Track one event. Never throws to caller.
 * @param {string} event
 * @param {object} props
 */
export async function track(event, props = {}) {
  const token = mixpanelToken();
  if (!token) return { ok: false, skipped: true, reason: 'no MIXPANEL_TOKEN' };
  try {
    const payload = [
      {
        event: String(event || 'bot_event').slice(0, 120),
        properties: {
          token,
          time: Math.floor(Date.now() / 1000),
          distinct_id: String(props.distinct_id || props.user_id || 'founder'),
          ...props,
        },
      },
    ];
    const body = 'data=' + encodeURIComponent(JSON.stringify(payload));
    const res = await fetch(MP_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const text = await res.text().catch(() => '');
    return { ok: res.ok && (text === '1' || text.includes('1')), status: res.status, body: text.slice(0, 80) };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

export async function trackBotCommand(ctx, command, extra = {}) {
  return track('bot_command', {
    distinct_id: String(ctx?.from?.id || 'unknown'),
    command: String(command || '').slice(0, 80),
    chat_type: ctx?.chat?.type || '',
    username: ctx?.from?.username || '',
    ...extra,
  });
}

export async function handleMixpanelStatus(ctx) {
  const token = mixpanelToken();
  if (!token) {
    await ctx.reply(
      [
        '📈 Mixpanel: NOT configured',
        '',
        '1) https://mixpanel.com → Create project (Free · 1M events/mo)',
        '2) Settings → Project Token',
        '3) Vercel env: MIXPANEL_TOKEN = <token>',
        '4) Redeploy',
        '',
        'Then: mixpanel test',
      ].join('\n')
    );
    return true;
  }
  await ctx.reply(
    '📈 Mixpanel: configured\nToken: ' +
      token.slice(0, 6) +
      '…\nFree plan: up to 1M events/month\nTest: mixpanel test'
  );
  return true;
}

export async function handleMixpanelTest(ctx) {
  const r = await trackBotCommand(ctx, 'mixpanel_test', { source: 'manual' });
  if (r.skipped) {
    await ctx.reply('Mixpanel token missing. Set MIXPANEL_TOKEN on Vercel.');
    return true;
  }
  await ctx.reply(
    r.ok
      ? '✅ Mixpanel test event sent (bot_command / mixpanel_test). Check Mixpanel Live View.'
      : '❌ Mixpanel send failed: ' + (r.error || r.body || r.status)
  );
  return true;
}
