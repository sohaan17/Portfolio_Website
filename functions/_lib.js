const SESSION_COOKIE = 'admin_session';
const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;

export function json(data, init = {}) {
  const headers = new Headers(init.headers || {});
  headers.set('content-type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(data), { ...init, headers });
}

export function error(message, status = 400) {
  return json({ error: message }, { status });
}

export function parseJson(value, fallback) {
  try {
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

export function parseCookies(request) {
  const cookies = {};
  for (const part of (request.headers.get('cookie') || '').split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    cookies[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return cookies;
}

export async function getSession(request, env) {
  const token = parseCookies(request)[SESSION_COOKIE];
  if (!token) return null;

  return env.DB.prepare(
    `SELECT id, csrf_token AS csrfToken, expires_at AS expiresAt
     FROM sessions
     WHERE id = ? AND expires_at > datetime('now')`
  ).bind(token).first();
}

export async function requireAdmin(request, env, { csrf = false } = {}) {
  const session = await getSession(request, env);
  if (!session) return { response: error('Unauthorized', 401) };

  if (csrf && request.headers.get('X-CSRF-Token') !== session.csrfToken) {
    return { response: error('Invalid CSRF token', 403) };
  }

  return { session };
}

export function sessionCookie(token) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_MAX_AGE_SECONDS}`;
}

export function expiredSessionCookie() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

function base64ToBytes(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function constantTimeEqual(left, right) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left[index] ^ right[index];
  }
  return difference === 0;
}

export async function verifyPassword(password, storedHash) {
  const parts = String(storedHash || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2-sha256') return false;

  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 1) return false;

  try {
    const salt = base64ToBytes(parts[2]);
    const expected = base64ToBytes(parts[3]);
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      key,
      expected.length * 8
    );
    return constantTimeEqual(new Uint8Array(bits), expected);
  } catch {
    return false;
  }
}

export async function readProjectScreenshots(env, projectIds) {
  if (!projectIds.length) return new Map();

  const placeholders = projectIds.map(() => '?').join(',');
  const result = await env.DB.prepare(
    `SELECT project_id AS projectId, image_url AS imageUrl, sort_order AS sortOrder
     FROM project_screenshots
     WHERE project_id IN (${placeholders})
     ORDER BY project_id, sort_order, id`
  ).bind(...projectIds).all();

  const screenshots = new Map();
  for (const row of result.results) {
    if (!screenshots.has(row.projectId)) screenshots.set(row.projectId, []);
    screenshots.get(row.projectId).push(row.imageUrl);
  }
  return screenshots;
}

export function mapProject(row, screenshots = []) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    shortDescription: row.short_description,
    detailedDescription: row.detailed_description,
    technologies: parseJson(row.technologies, []),
    githubUrl: row.github_url,
    demoUrl: row.demo_url,
    featured: Boolean(row.featured),
    category: row.category,
    projectDate: row.project_date,
    thumbnailUrl: row.thumbnail_url,
    heroSubtitle: row.hero_subtitle,
    sortOrder: row.sort_order,
    screenshots,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const PROJECT_COLUMNS = `
  id, slug, title, short_description, detailed_description, technologies,
  github_url, demo_url, featured, category, project_date, thumbnail_url,
  hero_subtitle, sort_order, created_at, updated_at`;

export async function listProjects(env) {
  const result = await env.DB.prepare(
    `SELECT ${PROJECT_COLUMNS} FROM projects ORDER BY featured DESC, sort_order ASC, id ASC`
  ).all();
  const screenshotMap = await readProjectScreenshots(env, result.results.map((row) => row.id));
  return result.results.map((row) => mapProject(row, screenshotMap.get(row.id) || []));
}

export async function getProjectById(env, id) {
  const row = await env.DB.prepare(`SELECT ${PROJECT_COLUMNS} FROM projects WHERE id = ?`).bind(id).first();
  if (!row) return null;
  const screenshotMap = await readProjectScreenshots(env, [id]);
  return mapProject(row, screenshotMap.get(id) || []);
}

export async function getProjectBySlug(env, slug) {
  const row = await env.DB.prepare(`SELECT ${PROJECT_COLUMNS} FROM projects WHERE slug = ?`).bind(slug).first();
  if (!row) return null;
  const screenshotMap = await readProjectScreenshots(env, [row.id]);
  return mapProject(row, screenshotMap.get(row.id) || []);
}

export function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function projectValues(input, current = {}) {
  const value = (name, fallback = '') => Object.prototype.hasOwnProperty.call(input, name) ? input[name] : fallback;
  return {
    title: String(value('title', current.title) || '').trim(),
    slug: String(value('slug', current.slug) || '').trim(),
    shortDescription: String(value('shortDescription', current.shortDescription) || '').trim(),
    detailedDescription: String(value('detailedDescription', current.detailedDescription) || '').trim(),
    category: String(value('category', current.category || 'General') || 'General').trim(),
    projectDate: String(value('projectDate', current.projectDate || '') || '').trim(),
    heroSubtitle: String(value('heroSubtitle', current.heroSubtitle || '') || '').trim(),
    githubUrl: String(value('githubUrl', current.githubUrl || '') || '').trim() || null,
    demoUrl: String(value('demoUrl', current.demoUrl || '') || '').trim() || null,
    featured: Boolean(value('featured', current.featured)),
    sortOrder: Number(value('sortOrder', current.sortOrder || 0) || 0),
    technologies: Array.isArray(value('technologies', current.technologies))
      ? value('technologies', current.technologies).map((item) => String(item).trim()).filter(Boolean)
      : current.technologies || [],
    thumbnailUrl: String(value('thumbnailUrl', current.thumbnailUrl || '') || '').trim() || null,
  };
}

export function sameList(left, right) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

export { SESSION_COOKIE };
