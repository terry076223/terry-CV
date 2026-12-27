import {
  applyLoginFailureDelay,
  buildSessionCookie,
  constantTimeEqual,
  createSessionToken,
  isAuthConfigured,
  verifyPassword,
} from '../../_lib/auth.js';
import { verifyCsrf } from '../../_lib/csrf.js';
import { jsonError, jsonOk, methodNotAllowed, readJsonBody } from '../../_lib/http.js';

export async function onRequestPost(context) {
  const { request, env = {} } = context;

  const csrf = verifyCsrf(request, env);
  if (!csrf.ok) {
    return csrf.response;
  }

  if (!isAuthConfigured(env)) {
    return jsonError(503, 'AUTH_NOT_CONFIGURED', 'Authentication service is not configured');
  }

  const parsed = await readJsonBody(request, 8192);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { username: rawUsername, password } = parsed.data;
  const username = typeof rawUsername === 'string' ? rawUsername.trim() : '';

  if (
    username.length < 1 ||
    username.length > 64 ||
    typeof password !== 'string' ||
    password.length < 1 ||
    password.length > 128
  ) {
    return jsonError(400, 'INVALID_PAYLOAD', 'Username and password are required');
  }

  const usernameMatches = constantTimeEqual(username, env.ADMIN_USERNAME.trim());
  const passwordMatches = await verifyPassword(password, env.ADMIN_PASSWORD_HASH);

  if (!usernameMatches || !passwordMatches) {
    await applyLoginFailureDelay(400, 600);
    return jsonError(401, 'INVALID_CREDENTIALS', '帳號或密碼錯誤');
  }

  const session = await createSessionToken(env);
  const cookie = buildSessionCookie(request, session.token);

  return jsonOk(
    {
      authenticated: true,
      username: session.payload.sub,
      expiresAt: session.expiresAt,
    },
    200,
    { 'Set-Cookie': cookie },
  );
}

export async function onRequest(context) {
  if (context.request.method === 'POST') {
    return onRequestPost(context);
  }
  return methodNotAllowed(['POST']);
}
