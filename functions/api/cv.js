import { verifySessionFromRequest } from '../_lib/auth.js';
import { verifyCsrf } from '../_lib/csrf.js';
import { getCvFromGitHub, putCvToGitHub } from '../_lib/github.js';
import { jsonError, jsonOk, methodNotAllowed, readJsonBody } from '../_lib/http.js';
import { MAX_CV_PAYLOAD_BYTES, validateCvUpdatePayload } from '../_lib/validator.js';

export async function onRequestGet(context) {
  const { request, env = {} } = context;

  const session = await verifySessionFromRequest(request, env);
  if (!session) {
    return jsonError(401, 'UNAUTHORIZED', '請重新登入');
  }

  const result = await getCvFromGitHub(env);
  if (!result.ok) {
    return result.response;
  }

  return jsonOk(result.data, 200);
}

export async function onRequestPut(context) {
  const { request, env = {} } = context;

  const session = await verifySessionFromRequest(request, env);
  if (!session) {
    return jsonError(401, 'UNAUTHORIZED', '請重新登入');
  }

  const csrf = verifyCsrf(request, env);
  if (!csrf.ok) {
    return csrf.response;
  }

  const parsed = await readJsonBody(request, MAX_CV_PAYLOAD_BYTES);
  if (!parsed.ok) {
    return parsed.response;
  }

  const validated = validateCvUpdatePayload(parsed.data);
  if (!validated.ok) {
    return validated.response;
  }

  const result = await putCvToGitHub(env, validated.value);
  if (!result.ok) {
    return result.response;
  }

  return jsonOk(result.data, 200);
}

export async function onRequest(context) {
  if (context.request.method === 'GET') {
    return onRequestGet(context);
  }
  if (context.request.method === 'PUT') {
    return onRequestPut(context);
  }
  return methodNotAllowed(['GET', 'PUT']);
}
