import { verifySessionFromRequest } from '../../_lib/auth.js';
import { createCloudinaryUploadSignature } from '../../_lib/cloudinary.js';
import { verifyCsrf } from '../../_lib/csrf.js';
import { jsonError, jsonOk, methodNotAllowed, readJsonBody } from '../../_lib/http.js';

export async function onRequestPost(context) {
  const { request, env = {} } = context;

  const session = await verifySessionFromRequest(request, env);
  if (!session) {
    return jsonError(401, 'UNAUTHORIZED', '請重新登入');
  }

  const csrf = verifyCsrf(request, env);
  if (!csrf.ok) {
    return csrf.response;
  }

  const parsed = await readJsonBody(request, 8192);
  if (!parsed.ok) {
    return parsed.response;
  }

  const signed = await createCloudinaryUploadSignature(env, parsed.data);
  if (!signed.ok) {
    return signed.response;
  }

  return jsonOk(signed.data, 200);
}

export async function onRequest(context) {
  if (context.request.method === 'POST') {
    return onRequestPost(context);
  }
  return methodNotAllowed(['POST']);
}
