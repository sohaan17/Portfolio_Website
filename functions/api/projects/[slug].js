import { error, json, getProjectBySlug } from '../../_lib.js';

export async function onRequestGet({ env, params }) {
  const project = await getProjectBySlug(env, params.slug);
  return project ? json({ project }) : error('Project not found', 404);
}
