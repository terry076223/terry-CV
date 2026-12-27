import { buildClearSessionCookie } from '../../_lib/auth.js';
import { verifyCsrf } from '../../_lib/csrf.js';
import { jsonOk, methodNotAllowed } from '../../_lib/http.js';

export async function onRequestPost(context) {
  const { request, env = {} } = context;

  const csrf = verifyCsrf(request, env);
  if (!csrf.ok) {
    return csrf.response;
  }

  const clearCookie = buildClearSessionCookie(request);
  return jsonOk({ loggedOut: true }, 200, { 'Set-Cookie': clearCookie });
}

export async function onRequest(context) {
  if (context.request.method === 'POST') {
    return onRequestPost(context);
  }
  return methodNotAllowed(['POST']);
}
