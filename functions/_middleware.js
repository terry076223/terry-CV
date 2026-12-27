import { buildHeaders } from './_lib/http.js';

function decodePathSafely(rawPathname) {
  const candidates = new Set([rawPathname]);
  let current = rawPathname;
  for (let i = 0; i < 2; i += 1) {
    try {
      const decoded = decodeURIComponent(current);
      if (decoded === current) break;
      candidates.add(decoded);
      current = decoded;
    } catch {
      break;
    }
  }
  return Array.from(candidates);
}

export function isBlockedPath(rawPathname) {
  const pathsToCheck = decodePathSafely(rawPathname);

  for (const candidate of pathsToCheck) {
    const normalized = candidate.replace(/\\/g, '/').toLowerCase();
    const trimmed = normalized.length > 1 ? normalized.replace(/\/+$/, '') : normalized;

    if (trimmed.endsWith('.md') || trimmed.endsWith('.lnk')) {
      return true;
    }

    if (trimmed === '/docs' || trimmed.startsWith('/docs/')) {
      return true;
    }

    if (trimmed === '/_headers' || trimmed.startsWith('/_headers/')) {
      return true;
    }

    if (trimmed === '/functions' || trimmed.startsWith('/functions/')) {
      return true;
    }

    const segments = trimmed.split('/').filter(Boolean);
    for (const seg of segments) {
      if (seg.startsWith('.git') || seg.startsWith('.env')) {
        return true;
      }
      if (seg.endsWith('.md') || seg.endsWith('.lnk')) {
        return true;
      }
    }
  }

  return false;
}

export async function onRequest(context) {
  let pathname = '/';
  try {
    pathname = new URL(context.request.url).pathname;
  } catch {
    return new Response('Not Found', {
      status: 404,
      headers: buildHeaders({}, 'text/plain; charset=utf-8'),
    });
  }

  if (isBlockedPath(pathname)) {
    return new Response('Not Found', {
      status: 404,
      headers: buildHeaders({}, 'text/plain; charset=utf-8'),
    });
  }

  return context.next();
}
