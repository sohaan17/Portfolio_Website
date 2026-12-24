import { error, getSession, json } from '../../../_lib.js';

export async function onRequestGet({ request, env }) {
  const session = await getSession(request, env);
  if (!session) return error('Unauthorized', 401);
  return json({ csrfToken: session.csrfToken });
}
