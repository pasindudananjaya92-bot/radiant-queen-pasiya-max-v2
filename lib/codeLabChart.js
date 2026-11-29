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
import os, base64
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
with open(path, "rb") as f:
    print("B64:" + base64.b64encode(f.read()).decode("ascii"))
`.trim();

  const r = await ocRunCode({ compiler: 'python-3.14', code });
  if (!r.ok) return { ok: false, error: r.error || 'chart run failed' };

  const data = r.data || {};
  const files = data.files || [];
  let imageBase64 = null;
  const mime = 'image/png';

  for (const f of files) {
    const name = String(f.name || f.path || '');
    const content = f.content || f.data || '';
    if (content && (/chart\.png|\.png$/i.test(name) || f.encoding === 'base64')) {
      imageBase64 = String(content).replace(/^data:image\/\w+;base64,/, '');
      break;
    }
  }
  if (!imageBase64 && files[0] && files[0].content) {
    imageBase64 = String(files[0].content).replace(/^data:image\/\w+;base64,/, '');
  }

  const stdoutFull = String(data.output || '');
  if (!imageBase64 && stdoutFull.includes('B64:')) {
    const line = stdoutFull.split('\n').find((l) => l.startsWith('B64:'));
    if (line) imageBase64 = line.slice(4).trim();
  }

  const stdoutClean = stdoutFull.replace(/B64:[A-Za-z0-9+/=\s]+/g, '[image]').slice(0, 300);

  return {
    ok: true,
    stdout: stdoutClean,
    stderr: String(data.error || '').slice(0, 300),
    imageBase64,
    mime,
    values: nums,
    textFallback:
      'Chart values: ' +
      nums.join(', ') +
      (imageBase64 ? '' : '\n(Image unavailable — text fallback)'),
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
    } catch (e) {
      console.error('chart photo', e?.message || e);
    }
  }
  await ctx.reply(r.textFallback + (r.stdout ? '\n' + r.stdout : ''));
  return true;
}
