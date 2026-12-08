import { supabase } from './supabaseClient';
import { compressImage } from './imageUtils';

const KEY_STORAGE = 'familyKey';
const NAME_STORAGE = 'quickSubmit.senderName';
export const SUBMISSIONS_BUCKET = 'recipe-submissions';

// Reads the family key from the link (#/...?k=KEY) and remembers it on this device,
// so later visits (also to recipe pages) can send without the key in the URL.
export function getFamilyKey() {
  try {
    const query = window.location.hash.split('?')[1] || '';
    const fromUrl = new URLSearchParams(query).get('k');
    if (fromUrl) {
      localStorage.setItem(KEY_STORAGE, fromUrl);
      return fromUrl;
    }
    return localStorage.getItem(KEY_STORAGE);
  } catch {
    return null;
  }
}

export function forgetFamilyKey() {
  try { localStorage.removeItem(KEY_STORAGE); } catch { /* ignore */ }
}

export function getSavedSenderName() {
  try { return localStorage.getItem(NAME_STORAGE) || ''; } catch { return ''; }
}

export function saveSenderName(name) {
  try { localStorage.setItem(NAME_STORAGE, name); } catch { /* ignore */ }
}

// Uploads photos (compressed) to the private bucket and records the submission.
// Throws { badKey: true } when the family key is wrong/changed.
export async function sendSubmission({ key, senderName, title = '', body = '', files = [], targetRecipeId = null }) {
  if (!supabase) throw new Error('no server');
  const paths = [];
  for (const file of files) {
    const blob = await compressImage(file);
    const path = `${key}/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.jpg`;
    const { error } = await supabase.storage.from(SUBMISSIONS_BUCKET).upload(path, blob, { contentType: 'image/jpeg' });
    if (error) {
      if (/row-level security|unauthorized|403/i.test(error.message || '')) throw Object.assign(new Error('bad key'), { badKey: true });
      throw error;
    }
    paths.push(path);
  }

  const { error } = await supabase.rpc('send_submission', {
    p_key: key,
    p_sender_name: senderName,
    p_title: title,
    p_body: body,
    p_image_paths: paths,
    p_target_recipe_id: targetRecipeId,
  });
  if (error) {
    if (/bad family key/i.test(error.message || '')) throw Object.assign(new Error('bad key'), { badKey: true });
    throw error;
  }
  saveSenderName(senderName);
}
