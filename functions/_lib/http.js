export const SECURITY_HEADERS = Object.freeze({
  'Cache-Control': 'no-store',
  'Pragma': 'no-cache',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
});

export function buildHeaders(extraHeaders = {}, contentType = 'application/json; charset=utf-8') {
  const headers = new Headers();

  if (contentType) {
    headers.set('Content-Type', contentType);
  }

  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(key, value);
  }

  if (extraHeaders instanceof Headers) {
    extraHeaders.forEach((value, key) => {
      if (key.toLowerCase() === 'set-cookie') {
        headers.append(key, value);
      } else {
        headers.set(key, value);
      }
    });
  } else if (Array.isArray(extraHeaders)) {
    for (const [key, value] of extraHeaders) {
      if (value === undefined || value === null) continue;
      if (String(key).toLowerCase() === 'set-cookie') {
        headers.append(key, String(value));
      } else {
        headers.set(key, String(value));
      }
    }
  } else if (extraHeaders && typeof extraHeaders === 'object') {
    for (const [key, value] of Object.entries(extraHeaders)) {
      if (value === undefined || value === null) continue;
      if (key.toLowerCase() === 'set-cookie') {
        if (Array.isArray(value)) {
          for (const item of value) {
            headers.append(key, String(item));
          }
        } else {
          headers.append(key, String(value));
        }
      } else {
        headers.set(key, String(value));
      }
    }
  }

  // Re-assert mandatory security headers so callers cannot accidentally weaken them.
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(key, value);
  }

  return headers;
}

export function jsonOk(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify({ ok: true, data }), {
    status,
    headers: buildHeaders(extraHeaders),
  });
}

export function jsonError(status, code, message, details = undefined, extraHeaders = {}) {
  const error = details !== undefined ? { code, message, details } : { code, message };
  return new Response(JSON.stringify({ ok: false, error }), {
    status,
    headers: buildHeaders(extraHeaders),
  });
}

export function methodNotAllowed(allowed) {
  const list = Array.isArray(allowed) ? allowed : [allowed];
  const allowHeader = list.join(', ');
  return jsonError(
    405,
    'METHOD_NOT_ALLOWED',
    `Method not allowed. Allowed: ${allowHeader}`,
    { allowed: list },
    { Allow: allowHeader },
  );
}

export async function readJsonBody(request, maxBytes = 65536, { requireObject = true } = {}) {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader !== null && contentLengthHeader.trim() !== '') {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return {
        ok: false,
        response: jsonError(413, 'PAYLOAD_TOO_LARGE', 'Request payload exceeds size limit', {
          maxBytes,
        }),
      };
    }
  }

  let bytes;
  try {
    if (request.body && typeof request.body.getReader === 'function') {
      const reader = request.body.getReader();
      const chunks = [];
      let total = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        total += value.byteLength;
        if (total > maxBytes) {
          try {
            await reader.cancel();
          } catch {
            // Ignore stream cancellation error.
          }
          return {
            ok: false,
            response: jsonError(413, 'PAYLOAD_TOO_LARGE', 'Request payload exceeds size limit', {
              maxBytes,
            }),
          };
        }
        chunks.push(value);
      }

      bytes = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
    } else {
      const buffer = await request.arrayBuffer();
      if (buffer.byteLength > maxBytes) {
        return {
          ok: false,
          response: jsonError(413, 'PAYLOAD_TOO_LARGE', 'Request payload exceeds size limit', {
            maxBytes,
          }),
        };
      }
      bytes = new Uint8Array(buffer);
    }
  } catch {
    return {
      ok: false,
      response: jsonError(400, 'INVALID_PAYLOAD', 'Failed to read request body'),
    };
  }

  if (bytes.byteLength === 0) {
    return {
      ok: false,
      response: jsonError(400, 'INVALID_PAYLOAD', 'Request body must be valid JSON'),
    };
  }

  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return {
      ok: false,
      response: jsonError(400, 'INVALID_PAYLOAD', 'Request body must be valid UTF-8'),
    };
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return {
      ok: false,
      response: jsonError(400, 'INVALID_PAYLOAD', 'Malformed JSON payload'),
    };
  }

  if (requireObject && (typeof data !== 'object' || data === null || Array.isArray(data))) {
    return {
      ok: false,
      response: jsonError(400, 'INVALID_PAYLOAD', 'JSON body must be an object'),
    };
  }

  return { ok: true, data, byteLength: bytes.byteLength };
}
