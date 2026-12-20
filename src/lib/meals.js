// Meal tags and the family's weekly menu.
// A recipe can carry ONE meal tag in its `tags` array:
//   'ארוחת צהריים' - a main meal with protein (meat, chicken, fish, eggs, legumes...)
//   'ארוחת ערב'    - a light evening meal (pancakes, pizza, quiche, shakshuka...)
// Breads, desserts and everything else get no meal tag.

export const MEAL_LUNCH = 'ארוחת צהריים';
export const MEAL_DINNER = 'ארוחת ערב';
export const MEAL_TAGS = [MEAL_LUNCH, MEAL_DINNER];

export const DESSERT_CATEGORY = 'קינוחים';
export const BREAD_CATEGORY = 'מאפים ולחמים';
export const DRINKS_CATEGORY = 'משקאות';

// A meal slot can hold this instead of a recipe id: eat what's left from earlier.
export const LEFTOVERS = 'leftovers';

export const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

const tagsOf = (recipe) => (Array.isArray(recipe?.tags) ? recipe.tags.map(t => String(t).trim()) : []);

export function getMealTag(recipe) {
  const tags = tagsOf(recipe);
  return MEAL_TAGS.find(m => tags.includes(m)) || '';
}

// Returns a new tags array with exactly one meal tag (or none when meal is '').
export function withMealTag(tags, meal) {
  const rest = (Array.isArray(tags) ? tags : []).filter(t => !MEAL_TAGS.includes(String(t).trim()));
  return meal ? [...rest, meal] : rest;
}

// Which recipes may fill each kind of slot.
export function poolFor(kind, recipes) {
  const list = Array.isArray(recipes) ? recipes : [];
  const cat = (r) => String(r.category || '').trim();
  if (kind === 'lunch') return list.filter(r => getMealTag(r) === MEAL_LUNCH);
  if (kind === 'dinner') return list.filter(r => getMealTag(r) === MEAL_DINNER);
  // Pancakes or pizza filed under desserts/breads are meals, not the week's dessert/bread.
  if (kind === 'dessert') return list.filter(r => cat(r) === DESSERT_CATEGORY && !getMealTag(r));
  if (kind === 'bread') return list.filter(r => cat(r) === BREAD_CATEGORY && !getMealTag(r));
  // Extra dishes next to a meal (e.g. meatballs + bread): any food that isn't a dessert or a drink.
  if (kind === 'addition') return list.filter(r => cat(r) !== DESSERT_CATEGORY && cat(r) !== DRINKS_CATEGORY);
  return [];
}

// Slot keys stored in the menu object: '0-lunch' ... '6-dinner', 'dessert', 'bread'.
export const slotKey = (day, kind) => `${day}-${kind}`;
export const slotKind = (key) => (key.includes('-') ? key.split('-')[1] : key);
// Extra dishes of a meal slot are stored as an array under '<slot>-add', e.g. '3-lunch-add'.
export const additionsKey = (key) => `${key}-add`;

// Sunday of the current week, as YYYY-MM-DD in local time.
export function currentWeekStart(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - d.getDay());
  return toIsoDate(d);
}

export function toIsoDate(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function dayDate(weekStart, dayIndex) {
  const [y, m, d] = weekStart.split('-').map(Number);
  return new Date(y, m - 1, d + dayIndex);
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// n picks from the pool: every recipe is used once before any repeats,
// and the same recipe never lands on two days in a row (when the pool has 2+).
function pickSequence(pool, n) {
  const ids = pool.map(r => r.id);
  if (ids.length === 0) return Array(n).fill(null);
  const out = [];
  while (out.length < n) {
    let round = shuffle(ids);
    if (round.length > 1 && round[0] === out[out.length - 1]) round = [...round.slice(1), round[0]];
    out.push(...round);
  }
  return out.slice(0, n);
}

export function randomMenu(recipes) {
  const menu = {};
  const lunches = pickSequence(poolFor('lunch', recipes), 7);
  const dinners = pickSequence(poolFor('dinner', recipes), 7);
  for (let day = 0; day < 7; day++) {
    menu[slotKey(day, 'lunch')] = lunches[day];
    menu[slotKey(day, 'dinner')] = dinners[day];
  }
  menu.dessert = pickSequence(poolFor('dessert', recipes), 1)[0];
  menu.bread = pickSequence(poolFor('bread', recipes), 1)[0];
  return menu;
}

// A random recipe for one slot, preferring ones not already in this week's menu.
export function randomForSlot(key, menu, recipes) {
  const pool = poolFor(slotKind(key), recipes);
  if (pool.length === 0) return null;
  const current = menu?.[key];
  const used = new Set(Object.values(menu || {}));
  const fresh = pool.filter(r => !used.has(r.id));
  const others = pool.filter(r => r.id !== current);
  const choices = fresh.length ? fresh : (others.length ? others : pool);
  return choices[Math.floor(Math.random() * choices.length)].id;
}
