// Images and videos inside the text of a recipe or guide. No imports here: the build uses this file too.

// { type: 'youtube', id } | { type: 'file' } | null when the text is not just a video address
export function parseVideoUrl(text) {
  const t = String(text || '').trim();
  if (!/^https?:\/\/\S+$/i.test(t)) return null;
  let url;
  try { url = new URL(t); } catch { return null; }
  const host = url.hostname.replace(/^(?:www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = url.pathname.split('/')[1];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = url.searchParams.get('v') || (url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/) || [])[1];
  }
  if (id && /^[\w-]{11}$/.test(id)) return { type: 'youtube', id };
  if (/\.(?:mp4|m4v|webm|mov)$/i.test(url.pathname)) return { type: 'file' };
  return null;
}

// Like parseVideoUrl, and also { type: 'image' } for the address of an image.
export function parseMedia(text) {
  const video = parseVideoUrl(text);
  if (video) return video;
  const t = String(text || '').trim();
  if (!/^https?:\/\/\S+$/i.test(t)) return null;
  try {
    return /\.(?:jpe?g|png|webp|gif|avif)$/i.test(new URL(t).pathname) ? { type: 'image' } : null;
  } catch { return null; }
}

// Split saved steps:
//   media - every image/video address      lines - the text lines only
//   lead  - images/videos before any text   body  - everything after them, in order
export function splitSteps(steps) {
  const all = Array.isArray(steps) ? steps : (steps ? String(steps).split('\n') : []);
  const isMedia = (s) => parseMedia(s) !== null;
  const firstText = all.findIndex(s => !isMedia(s));
  const leadCount = firstText === -1 ? all.length : firstText;
  return {
    media: all.filter(isMedia).map(s => s.trim()),
    lines: all.filter(s => !isMedia(s)),
    lead: all.slice(0, leadCount).map(s => s.trim()),
    body: all.slice(leadCount)
  };
}

// The images of a recipe: its photos ({ image_url }), then the ones inside its text.
export function withTextImages(photos, steps) {
  const inText = splitSteps(steps).media.filter(url => parseMedia(url).type === 'image');
  return [...(photos || []), ...inText.map(url => ({ image_url: url }))];
}

// The image for the card on the home page and for the WhatsApp preview.
// Picked by the recipe's id, so the same recipe always shows the same one.
export function previewImageOf(images, recipeId) {
  if (!Array.isArray(images) || images.length === 0) return null;
  const hash = recipeId.split('').reduce((h, c) => ((h << 5) - h) + c.charCodeAt(0), 0);
  return images[Math.abs(hash) % images.length];
}
