/**
 * Shared OnlineCompiler client (44D) — does not change 44C1 handlers.
 */
export const OC_BASE = 'https://api.onlinecompiler.io';

export function ocKey() {
  return (
    process.env.ONLINECOMPILER_API_KEY ||
    process.env.CODE_RUN_API_KEY ||
    process.env.JUDGE0_API_KEY ||
    ''
  );
}

export async function ocFetch(path, { method = 'GET', body } = {}) {
  const key = ocKey();
  if (!key) {
    return {
      ok: false,
      error:
        'ONLINECOMPILER_API_KEY missing — https://api.onlinecompiler.io/compilers/api-keys/',
    };
  }
  const res = await fetch(OC_BASE + path, {
    method,
    headers: {
      Authorization: key,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error: String(data?.error || data?.detail || data?.message || res.status).slice(0, 400),
      data,
    };
  }
  return { ok: true, data, status: res.status };
}

export async function ocRunCode({ compiler, code, input, files }) {
  const body = { compiler, code, input: input || '' };
  if (files && files.length) body.files = files;
  return ocFetch('/api/run-code-sync/', { method: 'POST', body });
}

export async function ocRunSuite({ compiler, files, preset }) {
  // run-tests with suite preset (pytest / jest / junit)
  const body = {
    compiler: compiler || 'python-3.14-tests',
    suite: preset ? { preset } : { preset: 'pytest' },
    files: files || [],
  };
  // When suite is set, code/tests omitted per docs
  return ocFetch('/api/run-tests/', { method: 'POST', body });
}

export async function ocShareSubmission(submissionId) {
  return ocFetch('/api/submissions/' + encodeURIComponent(submissionId) + '/share/', {
    method: 'POST',
    body: {},
  });
}

export async function ocHealth() {
  try {
    const res = await fetch(OC_BASE + '/api/health/');
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}
