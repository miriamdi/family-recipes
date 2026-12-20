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

export function logPageView(pathname) {
  if (pathname.startsWith('/stats')) return;
  const m = pathname.match(/^\/recipe\/([^/]+)/);
  const recipeId = m && UUID_RE.test(m[1]) ? m[1] : null;
  send({ p_kind: 'view', p_path: pathname, p_recipe_id: recipeId });
}

export function logSearch(term) {
  const t = (term || '').trim();
  if (t.length < 2) return;
  send({ p_kind: 'search', p_term: t });
}
