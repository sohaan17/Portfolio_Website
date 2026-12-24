import { json, listProjects } from '../../_lib.js';

export async function onRequestGet({ env }) {
  return json({ projects: await listProjects(env) });
}
