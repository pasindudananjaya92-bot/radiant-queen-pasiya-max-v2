/**
 * 44D · chart | 10, 20, 30  → matplotlib bar chart via OnlineCompiler
 */
import { ocRunCode } from './codeLabOcClient.js';

export const VERSION = '44D-chart';

function parseNumbers(text) {
  const t = String(text || '')
    .replace(/^\/?chart\b/i, '')
    .replace(/^[|\-:]\s*/, '')
    .trim();
  const nums = t
    .split(/[\s,;]+/)
    .map((x) => Number(x))
    .filter((n) => Number.isFinite(n));
  return nums;
}

export async function runChart(numbers) {
  const nums = Array.isArray(numbers) ? numbers : parseNumbers(numbers);
  if (!nums.length) {
    return { ok: false, error: 'Usage: chart | 10, 20, 30, 40' };
  }
  if (nums.length > 40) {
    return { ok: false, error: 'Max 40 numbers' };
  }

  const code = `
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import os
nums = ${JSON.stringify(nums)}
fig, ax = plt.subplots(figsize=(8, 4.5), dpi=120)
ax.bar(range(len(nums)), nums, color="#4f46e5")
ax.set_title("Chart")
ax.set_xlabel("index")
ax.set_ylabel("value")
out = os.environ.get("OUTPUT_DIR", ".")
path = os.path.join(out, "chart.png")
fig.tight_layout()
fig.savefig(path)
print("saved", path)
print("values", nums)
import base64
with open(path, "rb") as f:
    print("B64:" + base64.b64encode(f.read()).decode("ascii"))
`.trim();

  const r = await ocRunCode({ compiler: 'python-3.14', code });
  if (!r.ok) return { ok: false, error: r.error || 'chart run failed' };

  const data = r.data || {};
  const files = data.files || [];
  let imageBase64 = null;
  let mime = 'image/png';
  for (const f of files) {
    const name = String(f.name || f.path || '');
    const content = f.content || f.data || '';
    if (/chart\.png|\\.png$/i.test(name) && content) {
      imageBase64 = f.encoding === 'base64' || !content.includes('�') ? content : Buffer.from(content).toString('base64');
      // if content is raw base64 string
      if (typeof content === 'string' && !content.startsWith('iVBOR') && content.length > 100) {
        imageBase64 = content.replace(/^data:image\/\w+;base64,/, '');
      }
      mime = f.mime || f.mime_type || 'image/png';
      break;
    }
  }

  // Some responses put file bytes as base64 in files[].content with encoding base64
  if (!imageBase64 && files[0] && files[0].content) {
    imageBase64 = String(files[0].content).replace(/^data:image\/\w+;base64,/, '');
  }

  return {
    ok: true,
    stdout: String(data.output || '').slice(0, 500),
    stderr: String(data.error || '').slice(0, 300),
    imageBase64,
    mime,
    values: nums,
    textFallback:
      'Chart values: ' +
      nums.join(', ') +
      (imageBase64 ? '' : '\n_(Image file not returned by sandbox — text fallback)_'),
  };
}

export async function handleChart(ctx, raw) {
  const nums = parseNumbers(raw);
  await ctx.reply('📊 Drawing chart…');
  const r = await runChart(nums);
  if (!r.ok) {
    await ctx.reply('❌ ' + r.error);
    return true;
  }
  if (r.imageBase64) {
    try {
      const buf = Buffer.from(r.imageBase64, 'base64');
      if (buf.length > 500) {
        await ctx.replyWithPhoto(
          { source: buf },
          { caption: 'Chart: ' + r.values.join(', ') }
        );
        return true;
      }
    } catch (_) {}
  }
  await ctx.reply(r.textFallback + (r.stdout ? '\n' + r.stdout : ''));
  return true;
}
