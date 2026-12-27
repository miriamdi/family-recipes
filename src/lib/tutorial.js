// Guides (category "מדריכים"): text, images and videos in any order, no ingredients needed.
//
// Everything is kept in the recipe's `steps` (one line each), so no extra database column is needed:
//   a line that is only a video address  -> a video player
//   a line that is only an image address -> an image
//   "## text"                            -> a heading
//   "- text"                             -> a bullet
//   anything else                        -> a paragraph
import { supabase } from './supabaseClient';
import { compressImage } from './imageUtils';

export const TUTORIAL_CATEGORY = 'מדריכים';
export const TUTORIAL_EMOJI = '📖';
export const isTutorialCategory = (category) => String(category || '').trim() === TUTORIAL_CATEGORY;

const BUCKET = 'recipes-images';
export const MAX_VIDEO_MB = 50; // the most Supabase's free plan accepts per file
const VIDEO_TYPES = { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' };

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

// While a file is uploading, a line like this holds its place in the text of the form.
const UPLOADING = 'uploading:';
export const newUploadLine = (kind) => `${UPLOADING}${kind}:${Math.random().toString(36).slice(2, 10)}`;
export const isUploadLine = (line) => String(line || '').startsWith(UPLOADING);

export const hasRealIngredients = (ingredients) =>
  Array.isArray(ingredients) && ingredients.some(i => i && (typeof i === 'string' ? i.trim() : String(i.product_name || i.name || '').trim()));

// Group text lines into blocks: { type: 'heading' | 'text', text } | { type: 'list', items } | { type: 'media', url }
export function toBlocks(lines) {
  const blocks = [];
  for (const raw of lines) {
    const line = String(raw || '').trim();
    if (!line) continue;
    const heading = line.match(/^#+\s*(.+)$/);
    const bullet = line.match(/^[-•*]\s+(.+)$/);
    const last = blocks[blocks.length - 1];
    if (parseMedia(line)) blocks.push({ type: 'media', url: line });
    else if (heading) blocks.push({ type: 'heading', text: heading[1] });
    else if (bullet && last?.type === 'list') last.items.push(bullet[1]);
    else if (bullet) blocks.push({ type: 'list', items: [bullet[1]] });
    else blocks.push({ type: 'text', text: line });
  }
  return blocks;
}

// Upload a video file; returns its public address. Throws an Error with a Hebrew message.
export async function uploadVideo(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (!VIDEO_TYPES[ext]) throw new Error('אפשר להעלות סרטוני MP4, MOV או WebM');
  if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
    throw new Error(`הסרטון גדול מדי (${Math.ceil(file.size / 1024 / 1024)}MB, אפשר עד ${MAX_VIDEO_MB}MB). אפשר לקצר אותו, או להעלות ליוטיוב ולהדביק כאן קישור.`);
  }
  const path = `videos/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: VIDEO_TYPES[ext] });
  if (error) throw new Error('העלאת הסרטון נכשלה: ' + error.message);
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

// Shrink an image and upload it; returns its public address. Throws an Error with a Hebrew message.
export async function uploadTutorialImage(file) {
  if (!file.type.startsWith('image/')) throw new Error('אפשר להעלות כאן רק תמונות');
  let blob;
  try {
    blob = await compressImage(file);
  } catch {
    throw new Error('לא הצלחנו לפתוח את התמונה. כדאי לנסות תמונת JPG או PNG.');
  }
  const path = `tutorials/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg' });
  if (error) throw new Error('העלאת התמונה נכשלה: ' + error.message);
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

// Delete uploaded guide images and videos that are no longer used (best effort; links to other sites are skipped).
export async function removeMediaFiles(urls) {
  const marker = `/storage/v1/object/public/${BUCKET}/`;
  const paths = (urls || []).filter(u => u.includes(marker)).map(u => u.split(marker)[1])
    .filter(p => /^(?:videos|tutorials)\//.test(p));
  if (!paths.length || !supabase) return;
  const { error } = await supabase.storage.from(BUCKET).remove(paths);
  if (error) console.warn('Could not delete unused files:', error.message);
}
