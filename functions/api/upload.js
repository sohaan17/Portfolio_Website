import { error, json, requireAdmin } from '../_lib.js';

const ALLOWED_TYPES = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
]);

export async function onRequestPost({ request, env }) {
  const auth = await requireAdmin(request, env, { csrf: true });
  if (auth.response) return auth.response;

  const form = await request.formData();
  const file = form.get('file');
  if (!(file instanceof File)) return error('An image file is required');

  const extension = ALLOWED_TYPES.get(file.type);
  if (!extension) return error('Only JPEG, PNG, WebP, and GIF images are supported');
  if (file.size > 10 * 1024 * 1024) return error('Images must be 10 MB or smaller');

  const key = `uploads/${Date.now()}-${crypto.randomUUID()}.${extension}`;
  await env.UPLOADS.put(key, file.stream(), {
    httpMetadata: { contentType: file.type, cacheControl: 'public, max-age=31536000, immutable' },
  });

  return json({ url: `/media/${key}` });
}
