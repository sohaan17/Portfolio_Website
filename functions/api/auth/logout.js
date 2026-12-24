import { error, expiredSessionCookie, getSession, json, parseCookies } from '../../../_lib.js';

export async function onRequestPost({ request, env }) {
  const session = await getSession(request, env);
  if (session) {
    const token = parseCookies(request).admin_session;
    if (request.headers.get('X-CSRF-Token') !== session.csrfToken) {
      return error('Invalid CSRF token', 403);
    }
    await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(token).run();
  }

  return json({}, { headers: { 'Set-Cookie': expiredSessionCookie() } });
}
