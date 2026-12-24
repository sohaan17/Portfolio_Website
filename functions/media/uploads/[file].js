export async function onRequestGet({ env, params }) {
  const file = String(params.file || '');
  if (!file || file.includes('..') || file.includes('/')) return new Response('Not found', { status: 404 });

  const object = await env.UPLOADS.get(`uploads/${file}`);
  if (!object) return new Response('Not found', { status: 404 });

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('etag', object.httpEtag);
  headers.set('cache-control', 'public, max-age=31536000, immutable');
  return new Response(object.body, { headers });
}
