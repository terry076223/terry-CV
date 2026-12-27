export const MAX_PBKDF2_ITERATIONS = 100000;
export const SESSION_TTL_SECONDS = 28800; // 8 hours
export const PROD_COOKIE_NAME = '__Host-cv_session';
export const LOCAL_COOKIE_NAME = 'cv_session';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });

export function constantTimeEqual(a, b) {
  const bytesA = typeof a === 'string' ? textEncoder.encode(a) : a;
  const bytesB = typeof b === 'string' ? textEncoder.encode(b) : b;

  if (!(bytesA instanceof Uint8Array) || !(bytesB instanceof Uint8Array)) {
    return false;
  }

  const maxLen = Math.max(bytesA.length, bytesB.length);
  let diff = bytesA.length ^ bytesB.length;
  for (let i = 0; i < maxLen; i += 1) {
    const valA = i < bytesA.length ? bytesA[i] : 0;
    const valB = i < bytesB.length ? bytesB[i] : 0;
    diff |= valA ^ valB;
  }
  return diff === 0;
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(str) {
  if (typeof str !== 'string' || str.length === 0) {
    return null;
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(str) || str.length % 4 !== 0) {
    return null;
  }
  try {
    const binary = atob(str);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function bytesToBase64Url(bytes) {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(str) {
  if (typeof str !== 'string' || str.length === 0 || !/^[A-Za-z0-9_-]+$/.test(str)) {
    return null;
  }
  const paddedLength = Math.ceil(str.length / 4) * 4;
  const base64 = str.replace(/-/g, '+').replace(/_/g, '/').padEnd(paddedLength, '=');
  return base64ToBytes(base64);
}

export function isAuthConfigured(env) {
  return Boolean(
    env &&
      typeof env.ADMIN_USERNAME === 'string' &&
      env.ADMIN_USERNAME.trim().length > 0 &&
      typeof env.ADMIN_PASSWORD_HASH === 'string' &&
      env.ADMIN_PASSWORD_HASH.trim().length > 0 &&
      typeof env.SESSION_SECRET === 'string' &&
      env.SESSION_SECRET.trim().length > 0,
  );
}

export async function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || password.length === 0 || typeof storedHash !== 'string') {
    return false;
  }

  const parts = storedHash.trim().split('$');
  if (parts.length !== 4) {
    return false;
  }

  const [algorithm, iterStr, saltB64, dkB64] = parts;
  if (algorithm !== 'pbkdf2_sha256') {
    return false;
  }

  if (!/^[1-9]\d*$/.test(iterStr)) {
    return false;
  }

  const iterations = Number(iterStr);
  // Enforce Cloudflare workerd hard limit (<= 100,000 iterations) before calling deriveBits.
  if (!Number.isSafeInteger(iterations) || iterations <= 0 || iterations > MAX_PBKDF2_ITERATIONS) {
    return false;
  }

  const saltBytes = base64ToBytes(saltB64);
  const expectedDk = base64ToBytes(dkB64);
  if (!saltBytes || !expectedDk || saltBytes.length < 8 || expectedDk.length < 16) {
    return false;
  }

  try {
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      textEncoder.encode(password),
      'PBKDF2',
      false,
      ['deriveBits'],
    );
    const derivedBuffer = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt: saltBytes,
        iterations,
      },
      keyMaterial,
      expectedDk.length * 8,
    );
    const derivedBytes = new Uint8Array(derivedBuffer);
    return constantTimeEqual(derivedBytes, expectedDk);
  } catch {
    return false;
  }
}

export async function applyLoginFailureDelay(minMs = 400, maxMs = 600) {
  const low = Math.max(0, Math.floor(minMs));
  const high = Math.max(low, Math.floor(maxMs));
  const span = high - low + 1;
  const randomBuf = new Uint32Array(1);
  crypto.getRandomValues(randomBuf);
  const delayMs = low + (randomBuf[0] % span);
  await new Promise((resolve) => setTimeout(resolve, delayMs));
  return delayMs;
}

export function getSessionCookieConfig(request) {
  try {
    const url = new URL(request.url);
    const hostname = url.hostname.toLowerCase();
    const isLocalHttp =
      url.protocol === 'http:' &&
      (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1');
    if (isLocalHttp) {
      return { name: LOCAL_COOKIE_NAME, secure: false };
    }
  } catch {
    // Default to strict production settings.
  }
  return { name: PROD_COOKIE_NAME, secure: true };
}

async function signHmacSha256(message, secret) {
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, textEncoder.encode(message));
  return new Uint8Array(signature);
}

export async function createSessionToken(env, nowMs = Date.now()) {
  if (!env?.ADMIN_USERNAME || !env?.SESSION_SECRET) {
    throw new Error('Missing ADMIN_USERNAME or SESSION_SECRET');
  }

  const iat = Math.floor(nowMs / 1000);
  const exp = iat + SESSION_TTL_SECONDS;
  const payload = {
    sub: String(env.ADMIN_USERNAME),
    ver: String(env.SESSION_VERSION || '1'),
    iat,
    exp,
    jti: crypto.randomUUID(),
  };

  const payloadB64 = bytesToBase64Url(textEncoder.encode(JSON.stringify(payload)));
  const sigBytes = await signHmacSha256(payloadB64, String(env.SESSION_SECRET));
  const sigB64 = bytesToBase64Url(sigBytes);

  return {
    token: `${payloadB64}.${sigB64}`,
    payload,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export async function verifySessionToken(token, env, nowMs = Date.now()) {
  if (
    typeof token !== 'string' ||
    !env ||
    typeof env.ADMIN_USERNAME !== 'string' ||
    !env.ADMIN_USERNAME ||
    typeof env.SESSION_SECRET !== 'string' ||
    !env.SESSION_SECRET
  ) {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }

  const [payloadB64, sigB64] = parts;
  const providedSig = base64UrlToBytes(sigB64);
  if (!providedSig) {
    return null;
  }

  let expectedSig;
  try {
    expectedSig = await signHmacSha256(payloadB64, String(env.SESSION_SECRET));
  } catch {
    return null;
  }

  if (!constantTimeEqual(providedSig, expectedSig)) {
    return null;
  }

  const payloadBytes = base64UrlToBytes(payloadB64);
  if (!payloadBytes) {
    return null;
  }

  let payload;
  try {
    payload = JSON.parse(textDecoder.decode(payloadBytes));
  } catch {
    return null;
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return null;
  }

  const expectedSub = String(env.ADMIN_USERNAME);
  const expectedVer = String(env.SESSION_VERSION || '1');
  const nowSec = Math.floor(nowMs / 1000);

  if (typeof payload.sub !== 'string' || !constantTimeEqual(payload.sub, expectedSub)) {
    return null;
  }
  if (typeof payload.ver !== 'string' || !constantTimeEqual(payload.ver, expectedVer)) {
    return null;
  }
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp <= nowSec) {
    return null;
  }
  if (
    typeof payload.iat !== 'number' ||
    !Number.isFinite(payload.iat) ||
    payload.iat > nowSec + 60 ||
    payload.exp < payload.iat
  ) {
    return null;
  }
  if (typeof payload.jti !== 'string' || payload.jti.length === 0) {
    return null;
  }

  return {
    username: payload.sub,
    version: payload.ver,
    iat: payload.iat,
    exp: payload.exp,
    jti: payload.jti,
    expiresAt: new Date(payload.exp * 1000).toISOString(),
  };
}

export function parseCookies(cookieHeader) {
  const cookies = new Map();
  if (typeof cookieHeader !== 'string' || !cookieHeader.trim()) {
    return cookies;
  }
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIndex = pair.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = pair.slice(0, eqIndex).trim();
    const value = pair.slice(eqIndex + 1).trim();
    if (key) {
      cookies.set(key, value);
    }
  }
  return cookies;
}

export async function verifySessionFromRequest(request, env, nowMs = Date.now()) {
  const { name } = getSessionCookieConfig(request);
  const cookies = parseCookies(request.headers.get('cookie') || '');
  const token = cookies.get(name);
  if (!token) {
    return null;
  }
  return verifySessionToken(token, env, nowMs);
}

export function buildSessionCookie(request, token, maxAge = SESSION_TTL_SECONDS) {
  const { name, secure } = getSessionCookieConfig(request);
  const parts = [`${name}=${token}`, 'HttpOnly'];
  if (secure) {
    parts.push('Secure');
  }
  parts.push('SameSite=Strict', 'Path=/', `Max-Age=${maxAge}`);
  return parts.join('; ');
}

export function buildClearSessionCookie(request) {
  return buildSessionCookie(request, '', 0);
}
