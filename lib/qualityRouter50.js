/**
 * Wave 50 · Quality hard routes (import from agentExecute / telegram early gate)
 * handleQuality50(ctx, text) → true if handled
 */
export async function handleQuality50(ctx, text) {
  const t = String(text || '').trim();
  if (!t) return false;
  try {
    if (/^alerts?\b/i.test(t) || /^clear\s+alerts?\b/i.test(t)) {
      const { handleAlertsCommand } = await import('./alertsHygiene.js');
      return await handleAlertsCommand(ctx, t);
    }
  } catch (e) {
    console.error('quality50', e?.message || e);
  }
  return false;
}

export function isQuality50Text(text) {
  return /^(alerts?|clear\s+alerts?)\b/i.test(String(text || '').trim());
}
