import {
  error,
  getProjectById,
  json,
  projectValues,
  requireAdmin,
  sameList,
} from '../../../../_lib.js';

export async function onRequestPut({ request, env, params }) {
  const auth = await requireAdmin(request, env, { csrf: true });
  if (auth.response) return auth.response;

  const id = Number(params.id);
  if (!Number.isInteger(id)) return error('Invalid project id');

  const current = await getProjectById(env, id);
  if (!current) return error('Project not found', 404);

  const input = await request.json().catch(() => ({}));
  const values = projectValues(input, current);
  if (!values.title || !values.shortDescription || !values.category) {
    return error('Title, short description, and category are required');
  }

  const requestedScreenshots = Array.isArray(input.screenshots)
    ? input.screenshots.map((url) => String(url).trim()).filter(Boolean)
    : null;
  // An empty image field is treated as "unchanged". This prevents a normal text edit
  // from deleting a gallery when an older client/API response omits its image rows.
  const screenshots = requestedScreenshots?.length ? requestedScreenshots : current.screenshots;
  if (!values.thumbnailUrl && current.thumbnailUrl) values.thumbnailUrl = current.thumbnailUrl;

  try {
    await env.DB.prepare(
      `UPDATE projects SET
        slug = ?, title = ?, short_description = ?, detailed_description = ?, technologies = ?,
        github_url = ?, demo_url = ?, featured = ?, category = ?, project_date = ?,
        thumbnail_url = ?, hero_subtitle = ?, sort_order = ?, updated_at = datetime('now')
       WHERE id = ?`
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
      values.sortOrder,
      id
    ).run();

    if (requestedScreenshots?.length && !sameList(requestedScreenshots, current.screenshots)) {
      await env.DB.prepare('DELETE FROM project_screenshots WHERE project_id = ?').bind(id).run();
      for (let index = 0; index < screenshots.length; index += 1) {
        await env.DB.prepare(
          'INSERT INTO project_screenshots (project_id, image_url, sort_order) VALUES (?, ?, ?)'
        ).bind(id, screenshots[index], index + 1).run();
      }
    }

    return json({ project: await getProjectById(env, id) });
  } catch (cause) {
    if (String(cause).toLowerCase().includes('unique')) return error('That slug is already in use', 409);
    return error('Unable to update project', 500);
  }
}

export async function onRequestDelete({ request, env, params }) {
  const auth = await requireAdmin(request, env, { csrf: true });
  if (auth.response) return auth.response;

  const id = Number(params.id);
  if (!Number.isInteger(id)) return error('Invalid project id');
  const project = await getProjectById(env, id);
  if (!project) return error('Project not found', 404);

  await env.DB.prepare('DELETE FROM project_screenshots WHERE project_id = ?').bind(id).run();
  await env.DB.prepare('DELETE FROM projects WHERE id = ?').bind(id).run();
  return json({});
}
