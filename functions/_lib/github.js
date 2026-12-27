import { jsonError } from './http.js';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });

export function isGitHubConfigured(env) {
  return Boolean(
    env &&
      typeof env.GITHUB_TOKEN === 'string' &&
      env.GITHUB_TOKEN.trim().length > 0 &&
      typeof env.GITHUB_OWNER === 'string' &&
      env.GITHUB_OWNER.trim().length > 0 &&
      typeof env.GITHUB_REPO === 'string' &&
      env.GITHUB_REPO.trim().length > 0,
  );
}

export function utf8ToBase64(text) {
  const bytes = textEncoder.encode(text);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToUtf8(base64) {
  const cleaned = String(base64 || '').replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return textDecoder.decode(bytes);
}

function buildContentsUrl(env) {
  const owner = encodeURIComponent(env.GITHUB_OWNER.trim());
  const repo = encodeURIComponent(env.GITHUB_REPO.trim());
  const rawPath = String(env.GITHUB_DATA_PATH || 'cv-data.json').trim().replace(/^\/+/, '');
  const encodedPath = rawPath
    .split('/')
    .filter(Boolean)
    .map(encodeURIComponent)
    .join('/');
  const branch = String(env.GITHUB_BRANCH || 'main').trim() || 'main';

  return {
    url: `https://api.github.com/repos/${owner}/${repo}/contents/${encodedPath}`,
    branch,
  };
}

function buildGitHubHeaders(env, hasJsonBody = false) {
  const headers = {
    Authorization: `Bearer ${env.GITHUB_TOKEN.trim()}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'terry-cv-pages-functions',
  };
  if (hasJsonBody) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

function mapGitHubErrorResponse(res) {
  const retryAfter = res.headers?.get?.('retry-after');
  const rateLimitRemaining = res.headers?.get?.('x-ratelimit-remaining');

  if (res.status === 429 || (res.status === 403 && rateLimitRemaining === '0')) {
    const extraHeaders = retryAfter ? { 'Retry-After': retryAfter } : {};
    return jsonError(
      429,
      'GITHUB_RATE_LIMITED',
      'GitHub API rate limit exceeded; please retry later',
      retryAfter ? { retryAfter } : {},
      extraHeaders,
    );
  }

  if (res.status === 401 || res.status === 403) {
    return jsonError(
      403,
      'GITHUB_PERMISSION_DENIED',
      'GitHub token is missing required repository permissions or has expired',
    );
  }

  return jsonError(
    502,
    'GITHUB_UPSTREAM_ERROR',
    'Failed to communicate with GitHub Contents API',
    { upstreamStatus: res.status },
  );
}

export async function getCvFromGitHub(env, fetchFn = globalThis.fetch) {
  if (!isGitHubConfigured(env)) {
    return {
      ok: false,
      response: jsonError(503, 'GITHUB_NOT_CONFIGURED', 'GitHub integration is not configured'),
    };
  }

  const { url, branch } = buildContentsUrl(env);
  let res;
  try {
    res = await fetchFn(`${url}?ref=${encodeURIComponent(branch)}`, {
      method: 'GET',
      headers: buildGitHubHeaders(env, false),
    });
  } catch {
    return {
      ok: false,
      response: jsonError(502, 'GITHUB_UPSTREAM_ERROR', 'Unable to reach GitHub API'),
    };
  }

  if (!res.ok) {
    return {
      ok: false,
      response: mapGitHubErrorResponse(res),
    };
  }

  let payload;
  try {
    payload = await res.json();
  } catch {
    return {
      ok: false,
      response: jsonError(502, 'GITHUB_UPSTREAM_ERROR', 'Invalid JSON response from GitHub API'),
    };
  }

  if (!payload || typeof payload.sha !== 'string' || typeof payload.content !== 'string') {
    return {
      ok: false,
      response: jsonError(502, 'GITHUB_UPSTREAM_ERROR', 'Unexpected GitHub Contents API response'),
    };
  }

  let cv;
  try {
    const decoded = base64ToUtf8(payload.content);
    cv = JSON.parse(decoded);
  } catch {
    return {
      ok: false,
      response: jsonError(502, 'GITHUB_UPSTREAM_ERROR', 'Failed to decode cv-data.json from GitHub'),
    };
  }

  return {
    ok: true,
    data: {
      sha: payload.sha,
      cv,
      fetchedAt: new Date().toISOString(),
    },
  };
}

export async function putCvToGitHub(
  env,
  { baseSha, commitMessage, cv },
  fetchFn = globalThis.fetch,
) {
  if (!isGitHubConfigured(env)) {
    return {
      ok: false,
      response: jsonError(503, 'GITHUB_NOT_CONFIGURED', 'GitHub integration is not configured'),
    };
  }

  const { url, branch } = buildContentsUrl(env);
  const serialized = `${JSON.stringify(cv, null, 2)}\n`;
  const encodedContent = utf8ToBase64(serialized);

  let res;
  try {
    res = await fetchFn(url, {
      method: 'PUT',
      headers: buildGitHubHeaders(env, true),
      body: JSON.stringify({
        message: commitMessage,
        content: encodedContent,
        sha: baseSha,
        branch,
      }),
    });
  } catch {
    return {
      ok: false,
      response: jsonError(502, 'GITHUB_UPSTREAM_ERROR', 'Unable to reach GitHub API'),
    };
  }

  if (res.status === 409) {
    let latestSha = null;
    try {
      const latestRes = await fetchFn(`${url}?ref=${encodeURIComponent(branch)}`, {
        method: 'GET',
        headers: buildGitHubHeaders(env, false),
      });
      if (latestRes.ok) {
        const latestData = await latestRes.json();
        if (latestData && typeof latestData.sha === 'string') {
          latestSha = latestData.sha;
        }
      }
    } catch {
      // Fall back to latestSha: null if secondary lookup fails.
    }

    return {
      ok: false,
      response: jsonError(
        409,
        'VERSION_CONFLICT',
        'Remote cv-data.json has changed since you loaded it. Please reload before publishing.',
        { latestSha },
      ),
    };
  }

  if (!res.ok) {
    return {
      ok: false,
      response: mapGitHubErrorResponse(res),
    };
  }

  let result;
  try {
    result = await res.json();
  } catch {
    return {
      ok: false,
      response: jsonError(502, 'GITHUB_UPSTREAM_ERROR', 'Invalid JSON response from GitHub API'),
    };
  }

  return {
    ok: true,
    data: {
      newSha: result?.content?.sha || '',
      commitSha: result?.commit?.sha || '',
      publishedAt: new Date().toISOString(),
      deployHint: '已提交至 GitHub，Cloudflare Pages 約 30–90 秒完成正式站更新。',
    },
  };
}
