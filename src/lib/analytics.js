import { supabase } from './supabaseClient';

// Anonymous usage counting for the admin's stats page (#/stats).
// Each browser gets a random id; no names, emails or IP addresses are sent.
// Needs supabase/setup/09_analytics.sql; until it is run, logging fails quietly.

const VISITOR_STORAGE = 'analytics.visitorId';

function visitorId() {
  try {
    let id = localStorage.getItem(VISITOR_STORAGE);
    if (!id) {
      id = (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
      localStorage.setItem(VISITOR_STORAGE, id);
    }
    return id;
  } catch {
    return null;
  }
}

const device = () => (window.matchMedia?.('(max-width: 768px)').matches ? 'mobile' : 'desktop');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function send(params) {
  const visitor = visitorId();
  // Local development (npm run dev) is not counted.
  if (!supabase || !visitor || import.meta.env.DEV) return;
  try {
    await supabase.rpc('log_site_event', { p_visitor: visitor, p_device: device(), ...params });
  } catch {
    // counting must never break the site
  }
}

// Links made by the "share on WhatsApp" button end in ?s=wa (see whatsappShareUrl).
const SHARE_MARK = 's=wa';

export function logPageView(pathname, search = '') {
  if (pathname.startsWith('/stats')) return;
  const m = pathname.match(/^\/recipe\/([^/]+)/);
  const recipeId = m && UUID_RE.test(m[1]) ? m[1] : null;
  send({ p_kind: 'view', p_path: pathname, p_recipe_id: recipeId });
  const fromWhatsApp = search.includes(SHARE_MARK) || /whatsapp/i.test(document.referrer || '');
  if (recipeId && fromWhatsApp) send({ p_kind: 'wa_open', p_recipe_id: recipeId });
}

// The first ticked checkbox on a recipe page: someone is cooking it. Once per recipe per page load
// (the database also keeps only one per visitor every 6 hours).
const cooked = new Set();
export function logCooked(recipeId) {
  if (!recipeId || cooked.has(recipeId)) return;
  cooked.add(recipeId);
  send({ p_kind: 'cook', p_recipe_id: recipeId });
}

export function logShare(recipeId) {
  if (recipeId) send({ p_kind: 'share', p_recipe_id: recipeId });
}

// Weekly menu: a whole new menu was drawn, or a recipe was taken out of a meal.
export function logMenuRedraw() {
  send({ p_kind: 'menu_new' });
}
export function logMenuSwap(removedRecipeId) {
  if (removedRecipeId && UUID_RE.test(removedRecipeId)) send({ p_kind: 'menu_swap', p_recipe_id: removedRecipeId });
}

// Views per recipe ({ [recipeId]: count }) for the eye counter. One request per page load, shared.
let viewsPromise = null;
export function fetchRecipeViews() {
  if (!supabase) return Promise.resolve({});
  if (!viewsPromise) {
    viewsPromise = supabase.rpc('get_recipe_views').then(({ data, error }) => {
      if (error) { viewsPromise = null; return {}; }
      return Object.fromEntries((data || []).map(r => [r.recipe_id, Number(r.views)]));
    });
  }
  return viewsPromise;
}

// Every recipe has a small page of its own, so WhatsApp can show its photo (see build/sharePages.js).
// The page is made when the site is published, so a brand-new recipe doesn't have one yet.
const sharePageUrl = (recipeId) => `${window.location.origin}${import.meta.env.BASE_URL}r/${recipeId}/`;

export async function hasSharePage(recipeId) {
  if (!import.meta.env.PROD || !UUID_RE.test(recipeId)) return false;
  try {
    return (await fetch(sharePageUrl(recipeId), { method: 'HEAD' })).ok;
  } catch {
    return false;
  }
}

export function whatsappShareUrl(recipeId, title, useSharePage = false) {
  const link = useSharePage
    ? sharePageUrl(recipeId)
    : `${window.location.origin}${import.meta.env.BASE_URL}#/recipe/${recipeId}?${SHARE_MARK}`;
  return `https://wa.me/?text=${encodeURIComponent(`${title}\n${link}`)}`;
}

export function logSearch(term) {
  const t = (term || '').trim();
  if (t.length < 2) return;
  send({ p_kind: 'search', p_term: t });
}
