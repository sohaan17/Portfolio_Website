import { error, json, sessionCookie, verifyPassword } from '../../../_lib.js';

export async function onRequestPost({ request, env }) {
  const body = await request.json().catch(() => ({}));
  const password = String(body.password || '');
  const config = await env.DB.prepare('SELECT password_hash AS passwordHash FROM admin_config WHERE id = 1').first();

  if (!config || !(await verifyPassword(password, config.passwordHash))) {
    return error('Invalid password', 401);
  }

  const sessionId = crypto.randomUUID();
  const csrfToken = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');

  await env.DB.prepare(
    'INSERT INTO sessions (id, csrf_token, expires_at) VALUES (?, ?, ?)'
  ).bind(sessionId, csrfToken, expiresAt).run();

  return json(
    { csrfToken },
    { headers: { 'Set-Cookie': sessionCookie(sessionId) } }
  );
}
