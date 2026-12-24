import { error, getProjectById, json, listProjects, projectValues, requireAdmin, slugify } from '../../../_lib.js';

export async function onRequestGet({ request, env }) {
  const auth = await requireAdmin(request, env);
  if (auth.response) return auth.response;
  return json({ projects: await listProjects(env) });
}

export async function onRequestPost({ request, env }) {
  const auth = await requireAdmin(request, env, { csrf: true });
  if (auth.response) return auth.response;

  const input = await request.json().catch(() => ({}));
  const values = projectValues(input);
  if (!values.title || !values.shortDescription || !values.category) {
    return error('Title, short description, and category are required');
  }

  values.slug = values.slug || slugify(values.title);
  if (!values.slug) return error('A valid slug is required');

  try {
    const result = await env.DB.prepare(
      `INSERT INTO projects (
        slug, title, short_description, detailed_description, technologies,
        github_url, demo_url, featured, category, project_date, thumbnail_url,
        hero_subtitle, sort_order, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
    ).bind(
      values.slug,
      values.title,
      values.shortDescription,
      values.detailedDescription,
      JSON.stringify(values.technologies),
      values.githubUrl,
      values.demoUrl,
      values.featured ? 1 : 0,
      values.category,
      values.projectDate || null,
      values.thumbnailUrl,
      values.heroSubtitle || null,
      values.sortOrder
    ).run();

    const projectId = result.meta.last_row_id;
    const screenshots = Array.isArray(input.screenshots)
      ? input.screenshots.map((url) => String(url).trim()).filter(Boolean)
      : [];
    for (let index = 0; index < screenshots.length; index += 1) {
      await env.DB.prepare(
        'INSERT INTO project_screenshots (project_id, image_url, sort_order) VALUES (?, ?, ?)'
      ).bind(projectId, screenshots[index], index + 1).run();
    }

    return json({ project: await getProjectById(env, projectId) }, { status: 201 });
  } catch (cause) {
    if (String(cause).toLowerCase().includes('unique')) return error('That slug is already in use', 409);
    return error('Unable to create project', 500);
  }
}
