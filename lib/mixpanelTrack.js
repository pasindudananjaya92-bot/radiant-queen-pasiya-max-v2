/**
 * Wave 46 — Mixpanel track + profiles (project token)
 */
const MP_TRACK = 'https://api.mixpanel.com/track';
const MP_ENGAGE = 'https://api.mixpanel.com/engage';

export function mixpanelToken() {
  return String(process.env.MIXPANEL_TOKEN || process.env.MIXPANEL_PROJECT_TOKEN || '').trim();
}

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
    const res = await fetch(MP_TRACK, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const text = await res.text().catch(() => '');
    return { ok: res.ok && String(text).includes('1'), status: res.status, body: text.slice(0, 80) };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

export async function trackBotCommand(ctx, command, extra = {}) {
  return track('bot_command', {
    distinct_id: String(ctx && ctx.from ? ctx.from.id : 'unknown'),
    command: String(command || '').slice(0, 80),
    chat_type: ctx && ctx.chat ? ctx.chat.type || '' : '',
    username: ctx && ctx.from ? ctx.from.username || '' : '',
    ...extra,
  });
}

export async function trackNamed(ctx, eventName, extra = {}) {
  return track(eventName, {
    distinct_id: String(ctx && ctx.from ? ctx.from.id : 'unknown'),
    username: ctx && ctx.from ? ctx.from.username || '' : '',
    ...extra,
  });
}

export async function setUserProfile(distinctId, props = {}) {
  const token = mixpanelToken();
  if (!token) return { ok: false, skipped: true, reason: 'no MIXPANEL_TOKEN' };
  try {
    const payload = [
      {
        $token: token,
        $distinct_id: String(distinctId),
        $set: {
          ...props,
          last_seen_bot: new Date().toISOString(),
        },
      },
    ];
    const body = 'data=' + encodeURIComponent(JSON.stringify(payload));
    const res = await fetch(MP_ENGAGE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const text = await res.text().catch(() => '');
    return { ok: res.ok && String(text).includes('1'), body: text.slice(0, 40) };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

export async function handleMixpanelStatus(ctx) {
  const token = mixpanelToken();
  const hasQuery = !!(
    process.env.MIXPANEL_SERVICE_USER &&
    process.env.MIXPANEL_SERVICE_SECRET &&
    process.env.MIXPANEL_PROJECT_ID
  );
  if (!token) {
    await ctx.reply(
      [
        'Mixpanel: NOT configured',
        'Set MIXPANEL_TOKEN on Vercel',
        'Optional: MIXPANEL_SERVICE_USER / SECRET / PROJECT_ID for stats',
      ].join('\n')
    );
    return true;
  }
  await ctx.reply(
    [
      'Mixpanel: configured',
      'Token: ' + token.slice(0, 6) + '...',
      'Service Account: ' + (hasQuery ? 'yes' : 'NO'),
      'Commands: mixpanel test | stats | top-events | funnel-data | export | cohorts | profile | alerts',
    ].join('\n')
  );
  return true;
}

export async function handleMixpanelTest(ctx) {
  const r = await trackBotCommand(ctx, 'mixpanel_test', { source: 'manual' });
  await trackNamed(ctx, 'mixpanel_test', { source: 'manual' });
  await setUserProfile(ctx.from && ctx.from.id, {
    $name: (ctx.from && ctx.from.first_name) || 'Founder',
    username: (ctx.from && ctx.from.username) || '',
  });
  if (r.skipped) {
    await ctx.reply('Mixpanel token missing. Set MIXPANEL_TOKEN.');
    return true;
  }
  await ctx.reply(
    r.ok
      ? 'OK Mixpanel test sent (bot_command + mixpanel_test + profile).'
      : 'Mixpanel send failed: ' + (r.error || r.body || r.status)
  );
  return true;
}
