// emojiUtils.js — pick an emoji that matches the recipe name, and helpers for titles that carry an emoji.
//
// Titles are stored as "<emoji> <name>" (emoji first). For display we show "<name> <emoji>",
// which puts the emoji on the left in RTL.
//
// Matching rules (deterministic: the same name always gives the same emoji):
// 1) Multi-word phrases are checked first against the whole name ("תפוחי אדמה", "יום הולדת").
// 2) Then the words of the name are checked in order, so the first food word wins
//    (in Hebrew the main noun comes first: "מרק עוף" → soup, "עוגת גזר" → cake).
// 3) A word matches a keyword if it starts with it, optionally after one Hebrew prefix letter (ו/ה/ב/ל/מ/ש/כ).
// 4) Nothing matched → 🍽️ (never a random emoji).
//
// Each entry lists the emoji to use first, then other emojis that also count as "related"
// (an emoji someone picked by hand is kept when it is related to the name).

const DEFAULT_EMOJI = '🍽️';

const PHRASES = [
  { emojis: ['🎂', '🍰', '🧁'], phrases: ['יום הולדת', 'יומולדת', 'birthday'] },
  { emojis: ['🥔', '🍟'], phrases: ['תפוחי אדמה', 'תפוח אדמה', 'potato'] },
  { emojis: ['🫐', '🍓'], phrases: ['פירות יער', 'berries', 'blueberr'] },
  { emojis: ['🍦', '🍨'], phrases: ['soft serve'] },
];

const CATALOG = [
  // Baked goods & desserts
  { emojis: ['🍰', '🎂', '🧁', '🥮'], keywords: ['עוגה', 'עוגת', 'עוגות', 'טורט', 'cake', 'cheesecake'] },
  { emojis: ['🍪'], keywords: ['עוגיה', 'עוגייה', 'עוגיות', 'עוגייות', 'עוגיית', 'ביסקוטי', 'cookie'] },
  { emojis: ['🧁'], keywords: ['קאפקייק', 'מאפין', 'cupcake', 'muffin'] },
  { emojis: ['🍩'], keywords: ['סופגני', 'ספינגי', 'ספינג', 'סופינג', 'דונאט', 'donut', 'doughnut'] },
  { emojis: ['🍫'], keywords: ['שוקולד', 'שוקולצ', 'בראוניז', 'בראוני', 'גנאש', 'טראפל', 'chocolate', 'brownie', 'ganache', 'truffle'] },
  { emojis: ['🥞'], keywords: ['פנקייק', 'לביבות', 'לביבה', 'בלינצס', 'בלינצ', 'קרפ', 'חביתיות', 'pancake', 'crepe', 'blintz', 'waffle', 'וופל'] },
  { emojis: ['🥧'], keywords: ['פאי', 'קיש', 'פשטידה', 'פשטידת', 'טארט', 'pie', 'quiche', 'tart'] },
  { emojis: ['🍮'], keywords: ['פודינג', 'מלבי', 'פלאן', 'קרם', 'pudding', 'custard', 'flan'] },
  { emojis: ['🍨', '🍦'], keywords: ['גלידה', 'גלידת', 'סורבה', 'icecream', 'ice cream', 'sorbet'] },
  { emojis: ['🍬', '🍭'], keywords: ['סוכריה', 'סוכריות', 'candy'] },
  { emojis: ['🍯'], keywords: ['דבש', 'honey'] },
  { emojis: ['🍿'], keywords: ['פופקורן', 'popcorn'] },

  // Breads & doughs
  { emojis: ['🍞', '🥖', '🥯', '🥐', '🫓'], keywords: ['לחם', 'לחמני', 'חלה', 'חלות', 'שמרים', 'מחמצת', 'פוקאצה', 'bread', 'brioche', 'בריוש'] },
  { emojis: ['🥖'], keywords: ['בגט', 'baguette'] },
  { emojis: ['🥐', '🥟'], keywords: ['קרואסון', 'מאפה', 'מאפים', 'בורקס', 'בצק', 'בצקים', 'croissant', 'pastry'] },
  { emojis: ['🥯'], keywords: ['בייגל', 'bagel'] },
  { emojis: ['🍘', '🥨'], keywords: ['קרקר', 'קרקרים', 'cracker'] },
  { emojis: ['🥨'], keywords: ['בייגלה', 'פרצל', 'pretzel'] },
  { emojis: ['🫓', '🥙'], keywords: ['פיתה', 'פיתות', 'לאפה', 'מלאווח', 'flatbread', 'pita'] },
  { emojis: ['🍕'], keywords: ['פיצה', 'pizza'] },

  // Mains
  { emojis: ['🍳', '🥚'], keywords: ['שקשוקה', 'חביתה', 'ביצה', 'ביצים', 'פריטטה', 'egg', 'eggs', 'omelet', 'shakshuka', 'frittata'] },
  { emojis: ['🍝'], keywords: ['פסטה', 'ספגטי', 'לזניה', 'ניוקי', 'רביולי', 'pasta', 'spaghetti', 'lasagna', 'gnocchi', 'ravioli'] },
  { emojis: ['🍜'], keywords: ['אטריות', 'נודלס', 'ראמן', 'noodle', 'ramen'] },
  { emojis: ['🍚', '🍛'], keywords: ['אורז', 'מגדרה', 'ריזוטו', 'פלאו', 'rice', 'risotto'] },
  { emojis: ['🍛', '🍲'], keywords: ['קארי', 'תבשיל', 'חמין', 'צולנט', 'curry'] },
  { emojis: ['🍲', '🥣'], keywords: ['מרק', 'קניידל', 'קנידל', 'kneidl', 'matzo ball', 'soup', 'stew'] },
  { emojis: ['🥗', '🥬'], keywords: ['סלט', 'salad'] },
  { emojis: ['🍗'], keywords: ['עוף', 'עופות', 'פרגית', 'פרגיות', 'שניצל', 'כנפיים', 'הודו', 'chicken', 'schnitzel', 'turkey'] },
  { emojis: ['🍖', '🥩'], keywords: ['בשר', 'צלי', 'אסאדו', 'meat', 'roast'] },
  { emojis: ['🥩', '🍖'], keywords: ['סטייק', 'אנטריקוט', 'steak'] },
  { emojis: ['🍔'], keywords: ['המבורגר', 'בורגר', 'burger'] },
  { emojis: ['🌭'], keywords: ['נקניק', 'hotdog', 'sausage'] },
  { emojis: ['🐟', '🍣'], keywords: ['דג', 'דגים', 'סלמון', 'טונה', 'אמנון', 'fish', 'salmon', 'tuna'] },
  { emojis: ['🍣'], keywords: ['סושי', 'sushi'] },
  { emojis: ['🧆'], keywords: ['פלאפל', 'קציצות', 'קציצה', 'falafel', 'meatball'] },
  { emojis: ['🥙'], keywords: ['שווארמה', 'סביח', 'shawarma'] },
  { emojis: ['🥟'], keywords: ['כופתאות', 'כופתא', 'קרפלך', 'פלמני', 'dumpling'] },
  { emojis: ['🌮'], keywords: ['טאקו', 'taco'] },
  { emojis: ['🌯'], keywords: ['בוריטו', 'burrito', 'wrap'] },
  { emojis: ['🥪'], keywords: ['כריך', 'כריכים', 'סנדוויץ', 'טוסט', 'sandwich', 'toast'] },
  { emojis: ['🧀'], keywords: ['גבינה', 'גבינת', 'גבינות', 'cheese'] },
  { emojis: ['🫙'], keywords: ['ריבה', 'רוטב', 'ממרח', 'חמוצים', 'jam', 'sauce', 'spread'] },
  { emojis: ['🍟'], keywords: ['ציפס', 'fries'] },

  // Fruit & vegetables
  { emojis: ['🍋'], keywords: ['לימון', 'לימונדה', 'lemon'] },
  { emojis: ['🍎', '🍏'], keywords: ['תפוח', 'תפוחים', 'apple'] },
  { emojis: ['🍐'], keywords: ['אגס', 'אגסים', 'pear'] },
  { emojis: ['🍊'], keywords: ['תפוז', 'תפוזים', 'קלמנטינ', 'orange'] },
  { emojis: ['🍌'], keywords: ['בננה', 'בננות', 'banana'] },
  { emojis: ['🍉'], keywords: ['אבטיח', 'watermelon'] },
  { emojis: ['🍇'], keywords: ['ענבים', 'grape'] },
  { emojis: ['🍓'], keywords: ['תות', 'תותים', 'strawberr'] },
  { emojis: ['🍒'], keywords: ['דובדבן', 'דובדבנים', 'cherry', 'cherries'] },
  { emojis: ['🍑'], keywords: ['אפרסק', 'אפרסקים', 'peach'] },
  { emojis: ['🥭'], keywords: ['מנגו', 'mango'] },
  { emojis: ['🍍'], keywords: ['אננס', 'pineapple'] },
  { emojis: ['🥥'], keywords: ['קוקוס', 'coconut'] },
  { emojis: ['🫐'], keywords: ['אוכמניות', 'blueberr'] },
  { emojis: ['🥑'], keywords: ['אבוקדו', 'avocado', 'guacamole', 'גואקמולי'] },
  { emojis: ['🥦'], keywords: ['ברוקולי', 'broccoli'] },
  { emojis: ['🥬'], keywords: ['חסה', 'כרוב', 'תרד', 'lettuce', 'cabbage', 'spinach'] },
  { emojis: ['🥒'], keywords: ['מלפפון', 'מלפפונים', 'קישוא', 'קישואים', 'cucumber', 'zucchini'] },
  { emojis: ['🌶️', '🫑'], keywords: ['פלפל', 'פלפלים', 'pepper'] },
  { emojis: ['🥕'], keywords: ['גזר', 'גזרים', 'carrot'] },
  { emojis: ['🧄'], keywords: ['שום', 'garlic'] },
  { emojis: ['🧅'], keywords: ['בצל', 'בצלים', 'onion'] },
  { emojis: ['🍠', '🥔'], keywords: ['בטטה', 'בטטות', 'sweet potato'] },
  { emojis: ['🥔'], keywords: ['פירה', 'mashed'] },
  { emojis: ['🍆'], keywords: ['חציל', 'חצילים', 'eggplant'] },
  { emojis: ['🎃'], keywords: ['דלעת', 'pumpkin'] },
  { emojis: ['🍄'], keywords: ['פטריות', 'פטריה', 'mushroom'] },
  { emojis: ['🌽'], keywords: ['תירס', 'corn'] },
  { emojis: ['🍅'], keywords: ['עגבני', 'tomato'] },
  { emojis: ['🫘'], keywords: ['שעועית', 'עדשים', 'חומוס', 'beans', 'lentil', 'hummus'] },
  { emojis: ['🥜', '🌰'], keywords: ['בוטנים', 'בוטן', 'peanut'] },
  { emojis: ['🌰', '🥜'], keywords: ['אגוזים', 'אגוזי', 'ערמונים', 'nut', 'nuts'] },

  // Drinks
  { emojis: ['☕'], keywords: ['קפה', 'coffee', 'latte'] },
  { emojis: ['🍵'], keywords: ['תה', 'tea'] },
  { emojis: ['🥤', '🧃', '🍹'], keywords: ['משקה', 'שייק', 'סמוטי', 'drink', 'smoothie', 'shake'] },
  { emojis: ['🍹', '🍸'], keywords: ['קוקטייל', 'cocktail'] },

  { emojis: ['🍽️'], keywords: ['ארוחה', 'ארוחת', 'meal'] },
];

const HEBREW_PREFIXES = 'והבלמשכ';

// Leading emoji (+ variation selectors / joiners / skin tones / spaces) at the start of a title.
const LEADING_EMOJI_RE = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|️|‍|\s)+/u;
const FIRST_EMOJI_RE = /\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})?(?:‍\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})?)*/u;

// Lowercase, drop geresh/quotes (צ'יפס → ציפס), turn other punctuation into spaces.
function normalizeName(text = '') {
  return String(text || '')
    .replace(/\p{Extended_Pictographic}|\p{Emoji_Modifier}|️|‍/gu, ' ')
    .toLowerCase()
    .replace(/['"`׳״]/g, '')
    .replace(/[^0-9a-z֐-׿\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Keywords of up to 3 letters must match the whole word (so "תה" doesn't match "תהליך",
// "קיש" doesn't match "קישואים", "egg" doesn't match "eggplant"); longer ones match word starts.
function wordMatches(word, kw) {
  const exact = kw.length <= 3;
  const test = (w) => (exact ? w === kw : w.startsWith(kw));
  if (test(word)) return true;
  if (word.length > kw.length && HEBREW_PREFIXES.includes(word[0]) && test(word.slice(1))) return true;
  return false;
}

// All catalog entries that match the name, best match first.
function matchEntries(name) {
  const clean = normalizeName(name);
  if (!clean) return [];
  const found = [];
  const padded = ` ${clean} `;
  // A matched phrase removes its words, so "תפוחי אדמה" is potato and not also apple.
  let rest = padded;
  for (const entry of PHRASES) {
    for (const p of entry.phrases) {
      if (rest.includes(` ${p}`)) {
        if (!found.includes(entry)) found.push(entry);
        rest = rest.replace(new RegExp(` ${p}\\S*`, 'g'), ' ');
      }
    }
  }
  for (const word of rest.trim().split(' ').filter(Boolean)) {
    for (const entry of CATALOG) {
      if (entry.keywords.some(kw => !kw.includes(' ') && wordMatches(word, kw))) found.push(entry);
    }
  }
  // multi-word keywords in the catalog (e.g. "ice cream", "sweet potato")
  for (const entry of CATALOG) {
    if (entry.keywords.some(kw => kw.includes(' ') && padded.includes(` ${kw}`))) found.push(entry);
  }
  return found;
}

// The emoji that best fits the name, or null when no food word was recognised.
export function matchEmojiForName(name) {
  const entries = matchEntries(name);
  return entries.length ? entries[0].emojis[0] : null;
}

// The emoji for a name; 🍽️ when nothing matches. Always the same for the same name.
export function getEmojiForName(name) {
  return matchEmojiForName(stripLeadingEmoji(name)) || DEFAULT_EMOJI;
}

// Is this emoji one that fits the name (any word of it)?
export function isEmojiRelatedToName(emoji, name) {
  if (!emoji) return false;
  const e = String(emoji).replace(/️/g, '');
  const entries = matchEntries(name);
  return entries.some(entry => entry.emojis.some(x => x.replace(/️/g, '') === e));
}

// Split a stored title into its leading emoji and the name.
export function splitTitleEmoji(title = '') {
  const t = String(title || '');
  const m = t.match(LEADING_EMOJI_RE);
  if (!m) return { name: t.trim(), emoji: '' };
  const lead = m[0].trim();
  const first = lead.match(FIRST_EMOJI_RE);
  return { name: t.slice(m[0].length).trim(), emoji: first ? first[0] : lead };
}

// The emoji to show for a title: keep the stored emoji when it fits the name (or when the name
// has no recognised food word), otherwise use the one that matches the name.
export function resolveTitleEmoji(title = '', fallback = '') {
  const { name, emoji } = splitTitleEmoji(title);
  const stored = emoji || (fallback && String(fallback).length < 5 ? String(fallback) : '');
  const matched = matchEmojiForName(name);
  if (!matched) return stored || DEFAULT_EMOJI;
  if (stored && isEmojiRelatedToName(stored, name)) return stored;
  return matched;
}

// "<name> <emoji>" — the emoji ends up on the left in RTL.
export function displayTitle(title = '', fallback = '') {
  const { name } = splitTitleEmoji(title);
  const emoji = resolveTitleEmoji(title, fallback);
  return emoji ? `${name} ${emoji}` : name;
}

// Kept for older imports: the emoji at the start of the text, or null.
export function extractLeadingEmoji(text = '') {
  return splitTitleEmoji(text).emoji || null;
}

// Remove any leading emoji from the text.
export function stripLeadingEmoji(text = '') {
  if (!text || typeof text !== 'string') return text;
  return splitTitleEmoji(text).name;
}

export default { getEmojiForName, matchEmojiForName, isEmojiRelatedToName, splitTitleEmoji, resolveTitleEmoji, displayTitle, extractLeadingEmoji, stripLeadingEmoji };
