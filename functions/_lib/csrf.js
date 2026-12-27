import { jsonError } from './http.js';

function getAllowedOrigins(request, env) {
  const allowed = new Set();

  try {
    allowed.add(new URL(request.url).origin);
  } catch {
    // Ignore malformed request URL; will reject below.
  }

  if (env && typeof env.ALLOWED_ORIGIN === 'string' && env.ALLOWED_ORIGIN.trim()) {
    const parts = env.ALLOWED_ORIGIN.split(',');
    for (const part of parts) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      try {
        allowed.add(new URL(trimmed).origin);
      } catch {
        // Ignore invalid ALLOWED_ORIGIN entries.
      }
    }
  }

  return allowed;
}

export function verifyCsrf(request, env = {}) {
  const csrfHeader = request.headers.get('x-cv-admin-csrf');
  if (csrfHeader !== '1') {
    return {
      ok: false,
      response: jsonError(403, 'CSRF_REJECTED', 'Missing or invalid CSRF header'),
    };
  }

  const originHeader = request.headers.get('origin');
  if (!originHeader || originHeader.trim() === '' || originHeader.trim().toLowerCase() === 'null') {
    return {
      ok: false,
      response: jsonError(403, 'CSRF_REJECTED', 'Missing or invalid Origin header'),
    };
  }

  let normalizedOrigin;
  try {
    normalizedOrigin = new URL(originHeader.trim()).origin;
  } catch {
    return {
      ok: false,
      response: jsonError(403, 'CSRF_REJECTED', 'Malformed Origin header'),
    };
  }

  const allowedOrigins = getAllowedOrigins(request, env);
  if (!allowedOrigins.has(normalizedOrigin) || originHeader.trim() !== normalizedOrigin) {
    return {
      ok: false,
      response: jsonError(403, 'CSRF_REJECTED', 'Origin not allowed'),
    };
  }

  const secFetchSite = request.headers.get('sec-fetch-site');
  if (secFetchSite !== null && secFetchSite.trim() !== '') {
    if (secFetchSite.trim().toLowerCase() !== 'same-origin') {
      return {
        ok: false,
        response: jsonError(403, 'CSRF_REJECTED', 'Cross-site request blocked'),
      };
    }
  }

  return { ok: true };
}
