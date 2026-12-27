import { verifySessionFromRequest } from '../../_lib/auth.js';
import { isCloudinaryConfigured } from '../../_lib/cloudinary.js';
import { isGitHubConfigured } from '../../_lib/github.js';
import { jsonError, jsonOk, methodNotAllowed } from '../../_lib/http.js';

export async function onRequestGet(context) {
  const { request, env = {} } = context;

  const session = await verifySessionFromRequest(request, env);
  if (!session) {
    return jsonError(401, 'UNAUTHORIZED', '請重新登入');
  }

  return jsonOk({
    authenticated: true,
    username: session.username,
    expiresAt: session.expiresAt,
    services: {
      cloudinaryConfigured: isCloudinaryConfigured(env),
      githubConfigured: isGitHubConfigured(env),
    },
  });
}

export async function onRequest(context) {
  if (context.request.method === 'GET') {
    return onRequestGet(context);
  }
  return methodNotAllowed(['GET']);
}
