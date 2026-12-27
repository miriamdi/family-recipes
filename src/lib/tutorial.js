// Guides (category "מדריכים"): plain text and/or videos, no ingredients needed.
//
// Everything is kept in the recipe's `steps` (one line each), so no extra database column is needed:
//   a line that is only a video address  -> a video player
//   "## text"                            -> a heading
//   "- text"                             -> a bullet
//   anything else                        -> a paragraph
import { supabase } from './supabaseClient';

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

// Split saved steps into the video addresses and the text lines.
export function splitSteps(steps) {
  const all = Array.isArray(steps) ? steps : (steps ? String(steps).split('\n') : []);
  const isVideo = (s) => parseVideoUrl(s) !== null;
  return { videos: all.filter(isVideo).map(s => s.trim()), lines: all.filter(s => !isVideo(s)) };
}

export const hasRealIngredients = (ingredients) =>
  Array.isArray(ingredients) && ingredients.some(i => i && (typeof i === 'string' ? i.trim() : String(i.product_name || i.name || '').trim()));

// Group text lines into blocks: { type: 'heading' | 'text', text } | { type: 'list', items }
export function toBlocks(lines) {
  const blocks = [];
  for (const raw of lines) {
    const line = String(raw || '').trim();
    if (!line) continue;
    const heading = line.match(/^#+\s*(.+)$/);
    const bullet = line.match(/^[-•*]\s+(.+)$/);
    const last = blocks[blocks.length - 1];
    if (heading) blocks.push({ type: 'heading', text: heading[1] });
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

// Delete uploaded video files that are no longer used (best effort; links to other sites are skipped).
export async function removeVideoFiles(urls) {
  const marker = `/storage/v1/object/public/${BUCKET}/videos/`;
  const paths = (urls || []).filter(u => u.includes(marker)).map(u => 'videos/' + u.split(marker)[1]);
  if (!paths.length || !supabase) return;
  const { error } = await supabase.storage.from(BUCKET).remove(paths);
  if (error) console.warn('Could not delete unused videos:', error.message);
}
