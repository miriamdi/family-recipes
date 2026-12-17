// Turns free recipe text (a WhatsApp message, a pasted web page, a typed card) into form fields.
// No AI: plain rules for how Hebrew (and English) family recipes are usually written.
//
// parseRecipeText(text) -> { title, ingredients, steps, servings, prep, total }
//   ingredients: [{ type: 'ingredient', product_name, unit, amount, comment } | { type: 'subtitle', text }]
//   steps: [string]
//   servings: string ('' when not found)
//   prep / total: minutes as a string ('' when not found)

import { parseAmountToDecimal } from './formatUtils.js';

// ---------- text cleanup ----------

const clean = (s) => String(s ?? '')
  .replace(/\r/g, '')
  .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '') // direction marks
  .replace(/[\u00a0\t]/g, ' ')
  .replace(/[״“”„]/g, '"')
  .replace(/[׳‘’`]/g, "'")
  .replace(/[–—]/g, '-')
  .replace(/(?<!\d)\*+|\*+(?!\d)/g, '').replace(/~+/g, '') // WhatsApp bold / strike (keeps sizes like 20*20)
  .replace(/(^|\s)_+|_+(?=\s|$|:)/g, '$1'); // WhatsApp italics

// Bullets, checkmarks and decorative emoji at the start of a line (keeps digits, letters, fractions, "(").
const stripBullet = (s) => s.replace(/^[^\p{L}\p{N}(]+/u, '').trim();

// "1." "2)" "א." "שלב 3:" at the start of a step
const stripStepNumber = (s) => s
  .replace(/^(?:שלב|step)\s*\d+\s*[:.)-]?\s*/i, '')
  .replace(/^(?:\d{1,2}|[א-י])\s*[.)]\s*/, '')
  .replace(/^\d{1,2}\s*-\s+/, '')
  .trim();

// ---------- numbers and units ----------

const FRACS = '½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞⅒';
// 1 | 1.5 | 1,5 | 1 1/2 | 1/2 | ½ | 1½ | 2-3 (range)
const NUM = `(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?(?:\\s*[${FRACS}])?|[${FRACS}])`;
const AMOUNT_RE = new RegExp(`^(${NUM})(?:\\s*-\\s*(${NUM}))?`);
// "2+1/3", "2 ו-1/3": a whole number plus a fraction
const PLUS_RE = /^(\d+)\s*(?:\+|ו-?)\s*(\d+\/\d+|[½⅓⅔¼¾])(?=$|\s)/;

const WORD_AMOUNTS = [
  ['שלושת רבעי', 0.75], ['שלושה רבעים', 0.75], ['שלושה רבעי', 0.75],
  ['חצי', 0.5], ['רבע', 0.25], ['שליש', 1 / 3], ['שני שליש', 2 / 3], ['שני שלישים', 2 / 3],
  ['אחד', 1], ['אחת', 1], ['שניים', 2], ['שתיים', 2], ['שני', 2], ['שתי', 2],
  ['שלושה', 3], ['שלוש', 3], ['ארבעה', 4], ['ארבע', 4], ['חמישה', 5], ['חמש', 5],
  ['שישה', 6], ['שש', 6], ['שבעה', 7], ['שבע', 7], ['שמונה', 8], ['תשעה', 9], ['תשע', 9],
  ['עשרה', 10], ['עשר', 10], ['תריסר', 12],
  ['half', 0.5], ['quarter', 0.25], ['one', 1], ['two', 2], ['three', 3], ['four', 4],
].sort((a, b) => b[0].length - a[0].length);

// Units as people write them. Longest first so "כפית" wins over "כף".
const UNITS = [
  'כפיות', 'כפית', "כפי'", 'כפות', 'כף', "כפ'", 'כוסות', 'כוס', "כ'", 'ספלים', 'ספל',
  'גרם', 'גרמים', "גר'", 'גר', "ג'", 'ק"ג', 'קג', 'קילוגרם', 'קילו', 'מ"ל', 'מל', 'ליטרים', 'ליטר', "ל'",
  'יחידות', 'יחידה', "יח'", 'שקיות', 'שקית', 'שקיקים', 'שקיק', 'חבילות', 'חבילה', 'קופסאות', 'קופסות', 'קופסה', 'קופסא',
  'פחיות', 'פחית', 'מיכלים', 'מיכל', 'גביעים', 'גביע', 'צנצנת', 'בקבוק', 'שיני', 'שן', 'צרורות', 'צרור',
  'ענפים', 'ענף', 'חופנים', 'חופן', 'קורט', 'קמצוץ', 'פרוסות', 'פרוסה', 'חתיכות', 'חתיכה', 'מקלות', 'מקל',
  'ראשי', 'ראש', 'אשכולות', 'אשכול', 'טיפות', 'טיפה', 'עלים', 'עלי',
  'tablespoons', 'tablespoon', 'teaspoons', 'teaspoon', 'tbsp', 'tsp', 'cups', 'cup', 'grams', 'gram', 'gr', 'g',
  'kg', 'ml', 'liters', 'liter', 'l', 'oz', 'lbs', 'lb', 'pinch', 'cloves', 'clove', 'cans', 'can', 'packages', 'package', 'sticks', 'stick',
].sort((a, b) => b.length - a.length);
// Units that are too short or ambiguous to accept without an amount right before them.
const UNITS_NEED_AMOUNT = new Set(["כ'", "ל'", "ג'", 'גר', 'l', 'g', 'gr', 'can', 'stick', 'ראשי', 'עלי', 'שיני']);
const NO_AMOUNT_UNITS = new Set(['קורט', 'קמצוץ', 'pinch']);

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const UNIT_ALT = UNITS.map(escapeRe).join('|');
// A unit must end at a word boundary (space, punctuation or end), and may be glued to the number ("200גרם").
const UNIT_RE = new RegExp(`^(${UNIT_ALT})(?=$|[\\s,.;:()\\-/])`, 'i');

const toAmountString = (token) => {
  const dec = parseAmountToDecimal(String(token).replace(',', '.'));
  return Number.isFinite(dec) && dec > 0 ? String(Math.round(dec * 10000) / 10000) : '';
};

// Reads an amount at the start of s. Returns { amount, raw, rest } or null.
function readAmount(s) {
  let str = s.replace(/^(?:כ-|כ־|כ(?=\d)|~|בערך\s+|about\s+)/i, '');
  const plus = str.match(PLUS_RE);
  if (plus) {
    const amount = toAmountString(`${plus[1]} ${plus[2]}`);
    if (amount) return { amount, raw: plus[0], range: false, rest: str.slice(plus[0].length).trim() };
  }
  const m = str.match(AMOUNT_RE);
  if (m) {
    const amount = toAmountString(m[1]);
    if (amount) return { amount, raw: m[0].trim(), range: Boolean(m[2]), rest: str.slice(m[0].length).trim() };
  }
  for (const [word, value] of WORD_AMOUNTS) {
    if (str.startsWith(word) && /^($|[\s,-])/.test(str.slice(word.length))) {
      return { amount: String(Math.round(value * 10000) / 10000), raw: word, range: false, rest: str.slice(word.length).trim() };
    }
  }
  return null;
}

function readUnit(s) {
  const m = s.replace(/^-\s*/, '').match(UNIT_RE);
  if (!m) return null;
  const lead = s.length - s.replace(/^-\s*/, '').length;
  return { unit: m[1], rest: s.slice(lead + m[1].length).trim() };
}

// "וחצי" / "ורבע" after a unit or number: "כוס וחצי", "2 וחצי כוסות"
function readAndAHalf(s) {
  const m = s.match(/^ו-?\s*(חצי|רבע|שליש)(?=$|[\s,])/);
  if (!m) return null;
  return { add: { 'חצי': 0.5, 'רבע': 0.25, 'שליש': 1 / 3 }[m[1]], rest: s.slice(m[0].length).trim() };
}

const addTo = (amount, add) => String(Math.round(((parseFloat(amount) || 0) + add) * 10000) / 10000);

// ---------- one ingredient line ----------

export function parseIngredientLine(line) {
  let l = stripBullet(clean(line)).replace(/^\d{1,2}\s*[.)]\s+(?=\D)/, ''); // drop list numbering "1. "
  // "וקורט סוכר" (continuing the previous line): drop the "ו"
  if (/^ו-?\S/.test(l)) { const rest = l.replace(/^ו-?/, ''); if (readAmount(rest) || readUnit(rest)) l = rest; }
  let amount = '';
  let unit = '';
  const comments = [];

  // Comments in parentheses, anywhere
  l = l.replace(/\(([^)]*)\)/g, (_, c) => { if (c.trim()) comments.push(c.trim()); return ' '; }).replace(/\s+/g, ' ').trim();

  const a = readAmount(l);
  if (a) {
    amount = a.amount;
    if (a.range) comments.push(a.raw);
    l = a.rest;
    const h = readAndAHalf(l);
    if (h) { amount = addTo(amount, h.add); l = h.rest; }
  }

  const u = readUnit(l);
  if (u && (amount || !UNITS_NEED_AMOUNT.has(u.unit))) {
    unit = u.unit;
    l = u.rest;
    if (!amount && !NO_AMOUNT_UNITS.has(unit)) amount = '1'; // "כוס סוכר" = one cup
    const h = readAndAHalf(l);
    if (h) { amount = addTo(amount, h.add); l = h.rest; }
    // "כפיות/שקית": another unit after a slash is a remark
    const alt = l.match(/^\/\s*(\S+)\s*/);
    if (alt) { comments.push(`או ${alt[1]}`); l = l.slice(alt[0].length); }
    // "כפות גדושות", "כוס מלאה": how full the measure is is a remark
    const full = l.match(/^(גדושה|גדושות|שטוחה|שטוחות|מלאה|מלאות|heaping|level|packed)(?=$|\s)\s*/i);
    if (full) { comments.push(full[1]); l = l.slice(full[0].length); }
    l = l.replace(/^של\s+/, '').replace(/^of\s+/i, '');
  }

  // Amount written after the name: "קמח - 3 כוסות", "סוכר: כוס", "ביצים 3", "חמאה 200 גרם"
  if (!amount && !unit) {
    const tail = l.match(/^(.+?)(?:\s*[-:]\s*|\s+)(?=\S)(.+)$/);
    if (tail) {
      const name = tail[1].trim();
      let rest = tail[2].trim();
      const ta = readAmount(rest);
      let tAmount = '';
      let tUnit = '';
      if (ta) {
        tAmount = ta.amount;
        if (ta.range) comments.push(ta.raw);
        rest = ta.rest;
        const h = readAndAHalf(rest);
        if (h) { tAmount = addTo(tAmount, h.add); rest = h.rest; }
      }
      const tu = readUnit(rest);
      if (tu && (tAmount || !UNITS_NEED_AMOUNT.has(tu.unit))) {
        tUnit = tu.unit;
        rest = tu.rest;
        if (!tAmount && !NO_AMOUNT_UNITS.has(tUnit)) tAmount = '1';
        const h = readAndAHalf(rest);
        if (h) { tAmount = addTo(tAmount, h.add); rest = h.rest; }
      }
      // Accept only if what follows the name is just amount/unit (plus maybe a short remark)
      if ((tAmount || tUnit) && name && !readAmount(name)) {
        amount = tAmount;
        unit = tUnit;
        l = name;
        if (rest) comments.push(rest.replace(/^[,\-:]\s*/, ''));
      }
    }
  }

  // Remark after a comma, " - ", a full stop or "אפשר": "ביצים, גדולות", "חמאה - רכה", "יין אדום אפשר גם לבן"
  const sep = l.match(/^(.+?)\s*(?:,|\s-\s|\.\s|\s(?=אפשר\s|ניתן\s|או לחילופין\s))\s*(.+)$/);
  if (sep) {
    l = sep[1];
    comments.unshift(sep[2]);
  }
  // "לפי הטעם" at the end is a remark, not part of the name
  const taste = l.match(/^(.+?)\s+(לפי הטעם|לפי הצורך|to taste)[.!]?$/i);
  if (taste) { l = taste[1]; comments.push(taste[2]); }

  return {
    type: 'ingredient',
    product_name: l.replace(/[\s,.;:-]+$/, '').trim(),
    unit,
    amount,
    comment: comments.filter(Boolean).join(', '),
  };
}

// ---------- times and servings ----------

// "30 דקות", "שעה וחצי", "1.5 שעות", "שעה ו-20 דקות", "45 min", "30-40 דקות" (upper end), "40" (minutes)
export function parseDurationMinutes(text) {
  let s = clean(text).toLowerCase();
  if (!s) return '';
  // Ranges: keep the upper end ("30-40 דקות" -> "40 דקות")
  s = s.replace(/(\d+(?:[.,]\d+)?)\s*-\s*(\d+(?:[.,]\d+)?)/g, '$2');
  let total = 0;
  let found = false;
  const num = (x) => parseFloat(String(x).replace(',', '.'));

  const wordHours = [
    [/שלושת רבעי שעה/, 0.75], [/חצי שעה/, 0.5], [/רבע שעה/, 0.25],
    [/שעתיים וחצי/, 2.5], [/שעתיים ורבע/, 2.25], [/שעתיים/, 2],
    [/(?:^|\s)שעה וחצי/, 1.5], [/(?:^|\s)שעה ורבע/, 1.25], [/(?:^|\s)שעה(?=$|[\s,.])/, 1],
  ];
  const dayWords = [[/יומיים/, 2], [/(?:^|\s)יום(?=$|[\s,.])/, 1]];

  let m;
  const daysRe = /(\d+(?:[.,]\d+)?)\s*(?:ימים|יום|days?)/;
  if ((m = s.match(daysRe))) { total += num(m[1]) * 1440; found = true; s = s.replace(m[0], ' '); }
  else for (const [re, d] of dayWords) if (re.test(s)) { total += d * 1440; found = true; s = s.replace(re, ' '); break; }

  const hoursRe = /(\d+(?:[.,]\d+)?|[½¼¾])\s*(?:שעות|שעה|ש'|hours?|hrs?|h)(?:\s*ו-?\s*(חצי|רבע))?/;
  if ((m = s.match(hoursRe))) {
    const h = m[1] === '½' ? 0.5 : m[1] === '¼' ? 0.25 : m[1] === '¾' ? 0.75 : num(m[1]);
    total += (h + (m[2] === 'חצי' ? 0.5 : m[2] === 'רבע' ? 0.25 : 0)) * 60;
    found = true;
    s = s.replace(m[0], ' ');
  } else {
    for (const [re, h] of wordHours) if (re.test(s)) { total += h * 60; found = true; s = s.replace(re, ' '); break; }
  }

  const minRe = /(\d+)\s*(?:דקות|דקה|דק'|ד'|minutes?|mins?|m)(?=$|[\s,.])/;
  if ((m = s.match(minRe))) { total += num(m[1]); found = true; }
  else if (!found && (m = s.match(/^\s*(\d+)\s*$/))) { total = num(m[1]); found = true; }

  return found && total > 0 ? String(Math.round(total)) : '';
}

// "4" | "6-8" | "ל-6 מנות" -> "6" | "20 עוגיות" stays "20 עוגיות"
export function parseServings(text) {
  const s = clean(text).trim().replace(/^(?:ל-?|כ-?|מספיק ל-?|יוצא(?:ות)?\s+(?:כ-?)?|מתקבלות\s+(?:כ-?)?)/, '').trim();
  const m = s.match(/^(\d+(?:\s*-\s*\d+)?)\s*(?:מנות|מנה|סועדים|איש|אנשים|servings|people)?\.?$/i);
  if (m) return m[1].replace(/\s+/g, '');
  return s.replace(/^(\S+\s+\S+)\s+אנשים$/, '$1');
}

// ---------- section headers ----------

const H = {
  title: /^(?:שם המתכון|שם|כותרת|title|name)$/i,
  servings: /^(?:מספר מנות|מנות|כמות|תפוקה|servings|yield|serves)$/i,
  prep: /^(?:זמן עבודה|זמן הכנה|זמן עבודה פעיל|prep(?:aration)? time|prep)$/i,
  total: /^(?:זמן כולל|סה"כ זמן|סה"כ|סך הכל|סך הכול|זמן סה"כ|total time|total|cook time)$/i,
  difficulty: /^(?:רמת קושי|רמת הקושי|קושי|difficulty)$/i,
  ignore: /^(?:כשרות|זמן אפייה|זמן בישול|זמן המתנה|זמן התפחה|זמן קירור)$/i,
  ingredients: /^(?:מצרכים|המצרכים|מרכיבים|המרכיבים|רכיבים|הרכיבים|חומרים|החומרים|מה צריך|מה צריך\?|רשימת מצרכים|ingredients|you will need)$/i,
  steps: /^(?:אופן ההכנה|אופן הכנה|הוראות הכנה|הוראות|ההוראות|דרך ההכנה|דרך הכנה|ההכנה|הכנה|שלבי הכנה|שלבי ההכנה|instructions|directions|method|steps|preparation)$/i,
};
const VALUE_KINDS = ['title', 'servings', 'prep', 'total', 'difficulty', 'ignore'];
// Value labels that recipe sites glue to their value with no colon: "זמן הכנה21 דק'", "מנות4 אנשים", "רמת קושיקל"
const GLUED_VALUE = /^(זמן הכנה|זמן עבודה|זמן כולל|זמן אפייה|מספר מנות|מנות|רמת קושי|כשרות)\s*(.+)$/;
// "מצרכים לבצק:" -> ingredients header + subtitle "לבצק"
const ING_WITH_SUB = /^(?:מצרכים|מרכיבים|רכיבים|ingredients)\s+((?:ל|for\s).+)$/i;
// "מצרכים להכנת אורז אדום", "החומרים ל 12 אזני המן:" -> ingredients header (+ the dish name or the yield)
const ING_FOR = /^(?:ה)?(?:מצרכים|מרכיבים|רכיבים|חומרים)\s+(?:להכנת|להכנה של|עבור|ל-?\s*(?=\d))\s*(.{1,70}?)\s*:?$/;
// "איך מכינים אורז אדום?", "אופן הכנת העוגה:" -> steps header (+ the dish name)
const STEPS_FOR = /^(?:איך מכינים|איך להכין|אופן הכנת|אופן ההכנה של|כך מכינים|הכנת ה?מתכון)\s*(.{0,70}?)\s*[?:]?$/;
// A value label alone on its line; the value is on the next line ("זמן הכנה" / "10 דקות")
const LABEL_ONLY = { 'זמן הכנה': 'prep', 'זמן עבודה': 'prep', 'זמן כולל': 'total', 'סה"כ זמן': 'total', 'מנות': 'servings', 'מספר מנות': 'servings', 'כמות': 'servings', 'רמת קושי': 'difficulty', 'רמת הקושי': 'difficulty', 'בישול/אפייה': 'ignore', 'זמן בישול': 'ignore', 'זמן אפייה': 'ignore', 'כשר מסוג': 'ignore', 'כשרות': 'ignore' };

// Returns { kind, rest } when the line is a header ("מצרכים:", "זמן הכנה: 20 דקות", "אופן ההכנה"), else null.
function readHeader(line) {
  const bare = line.replace(/[\s:]+$/, '');
  if (LABEL_ONLY[bare]) return { kind: 'label', label: LABEL_ONLY[bare] };
  const ingFor = line.match(ING_FOR);
  if (ingFor) return /^\d/.test(ingFor[1]) ? { kind: 'ingredients', servings: ingFor[1] } : { kind: 'ingredients', titleHint: ingFor[1] };
  const stepsFor = line.match(STEPS_FOR);
  if (stepsFor && line.length < 90) return { kind: 'steps', titleHint: stepsFor[1].replace(/\?$/, '').trim() };
  const m = line.match(/^(.{1,30}?)\s*(?::|-\s|$)\s*(.*)$/);
  if (m) {
    const head = m[1].replace(/[\s:.-]+$/, '').trim();
    const rest = m[2].trim();
    const hasColon = /^.{1,30}?\s*(?::|-\s)/.test(line);
    for (const kind of Object.keys(H)) {
      if (!H[kind].test(head)) continue;
      // A bare "הכנה" header followed by a time is the prep time, not the steps
      if (kind === 'steps' && /^(?:הכנה|ההכנה)$/.test(head) && rest && parseDurationMinutes(rest) && rest.length < 25) return { kind: 'prep', rest };
      // Value headers need a value or a colon; "שם" alone on a line is not a header
      if (VALUE_KINDS.includes(kind) && !hasColon) break;
      return { kind, rest };
    }
    const sub = head.match(ING_WITH_SUB);
    if (sub && (hasColon || !rest)) return { kind: 'ingredients', sub: sub[1].trim(), rest };
  }
  const g = line.match(GLUED_VALUE);
  if (g && line.length < 40) {
    const label = g[1];
    const kind = /זמן הכנה|זמן עבודה/.test(label) ? 'prep' : label === 'זמן כולל' ? 'total' : /מנות/.test(label) ? 'servings' : label === 'רמת קושי' ? 'difficulty' : 'ignore';
    // Times and servings must start with a number or a time word; difficulty must be one of the levels
    if ((kind === 'prep' || kind === 'total') && !parseDurationMinutes(g[2])) return null;
    if (kind === 'servings' && !/^\d/.test(g[2])) return null;
    if (kind === 'difficulty' && !/^(?:קל|בינוני|קשה|קלה|בינונית)/.test(g[2])) return null;
    return { kind, rest: g[2].trim() };
  }
  return null;
}

const DIFFICULTY = { 'קל': 'easy', 'קלה': 'easy', 'קל מאוד': 'easy', 'בינוני': 'medium', 'בינונית': 'medium', 'קשה': 'hard', 'מאתגר': 'hard', easy: 'easy', medium: 'medium', hard: 'hard' };
const parseDifficulty = (t) => DIFFICULTY[clean(t).trim().toLowerCase().replace(/[.!]$/, '')] || '';

// Header words that may appear in the middle of a one-paragraph message
const INLINE_HEADERS = /\s((?:מצרכים|המצרכים|מרכיבים|רכיבים|אופן ההכנה|אופן הכנה|הוראות הכנה|הוראות|דרך ההכנה|ingredients|instructions|directions|method)\s*:)/gi;

// ---------- page noise (text copied from recipe websites) ----------

// Icon names that some sites put before labels ("schedule", "timer", "restaurant_menu")
const ICON_WORDS = /^(?:schedule|timer|restaurant_menu|restaurant|group|groups|verified|list_alt|people|person|kitchen|local_dining|print|share|star|bookmark|favorite|access_time)(?=[֐-׿]|$)/i;
// Whole lines that are never part of a recipe
const JUNK = /₪|קוד קופון|טיימר|^\d{1,2}:\d{2}:\d{2}$|^\+$|הוסף למחברת|טבלת מידות|צפי(?:י)?ה בתמונות|^לצפייה ב|^השיבו|^ביטול$|^הוספת תגובה|^משיב\/ה|★|☆|דירוגים|דרגו|אהבתם\?|הורידו עכשיו|באפליקציה של|K צופים|^\d+(?:\.\d+)?\s*K$|צופים$|^נכתב על ידי|^על ידי |^פורסם:|^עודכן לאחרונה|^לחצו? כאן|הדפסת (?:ה)?מתכון|^שתפו|^שיתוף|להצטרף לקבוצת|^מחפשים עוד|^לפני המתכון|^\d{1,2}\s+(?:ינואר|פברואר|מרץ|אפריל|מאי|יוני|יולי|אוגוסט|ספטמבר|אוקטובר|נובמבר|דצמבר)\s+\d{4}$|^(?:ינואר|פברואר|מרץ|אפריל|מאי|יוני|יולי|אוגוסט|ספטמבר|אוקטובר|נובמבר|דצמבר)\s+\d{1,2},?\s+\d{4}$|^\d{4}$/;
// Photo captions: "שניצל, צילום: ...", "... | צילום: ..."
const CAPTION = /(?:,|\||-)?\s*(?:צילום|קרדיט|photo)\s*:.*$/i;
// After the steps have started, these mean the recipe is over (comments, newsletter, related posts)
const FOOTER = /^(?:דרגו את המתכון|גולשים משתפים|תגיות$|נסו גם את אלו|ספרי מתכונים|מבצע מיוחד|מוצרים שאני|כל התגובות|הכנתם\?|הכנתם\?\?|תייגו|מה מבשלים|שדרגו את המטבח|בהתחברות אני מסכים|נרשמת בהצלחה|אם אהבתם|תגובות|השאירו תגובה|כתבו תגובה|\d+\s+תגובות|מחפשים (?:עוד|מתכוני)|לחצו? כאן|הערות(?:,| ו| וטיפים|:|$)|טיפים(?::|$)|הערות, הארות|קבלו עוד|עוד מתכונים|מתכונים נוספים|אולי יעניין אותך|כתבות נוספות|related|comments|notes:?$|tips:?$)/i;

const cleanLine = (l) => l.replace(ICON_WORDS, '').trim();

// ---------- line classification ----------

const STEP_VERBS = /(?:^|\s)(?:מחממים|מערבבים|מוסיפים|מקציפים|אופים|מבשלים|מטגנים|שמים|יוצקים|מניחים|לשים|לשה|מרתיחים|מגישים|מצננים|מפזרים|חותכים|קוצצים|טוחנים|מגררים|מסננים|משרים|מכניסים|מוציאים|מעבירים|מקררים|מורחים|ממלאים|מגלגלים|מקפלים|מתבלים|מאדים|צולים|קולים|ממיסים|מתיכים|משמנים|מרפדים|מכסים|מחלקים|יוצרים|מכינים|טורפים|מערבלים|משטחים|לחמם|לערבב|להוסיף|להקציף|לאפות|לבשל|לטגן|לצקת|להניח|להרתיח|להגיש|לצנן|לפזר|לחתוך|לקצוץ|לסנן|להשרות|להכניס|להוציא|להעביר|לקרר|למרוח|למלא|לגלגל|לתבל|להמיס|לשמן|לרפד|לכסות|לחלק|ליצור|להכין|preheat|mix|stir|add|bake|cook|whisk|pour|combine|place|serve|heat|beat|fold|chop|boil)(?=$|[\s,.])/i;

const wordCount = (l) => l.replace(/\([^)]*\)/g, ' ').trim().split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
const looksLikeStep = (l) => STEP_VERBS.test(l) || l.length > 80 || (/[.!]$/.test(l) && l.split(/\s+/).length > 6);
const startsWithAmountOrUnit = (l) => {
  const s = stripBullet(l).replace(/^ו-?(?=\S)/, '');
  if (readAmount(s)) return true;
  const u = readUnit(s);
  return Boolean(u && !UNITS_NEED_AMOUNT.has(u.unit));
};
const looksLikeIngredient = (l) => startsWithAmountOrUnit(l) || (!looksLikeStep(stripBullet(l)) && wordCount(l) <= 6);
// A sub-heading inside the ingredients: "לבצק:", "לציפוי", "למלית קינמון:", "לשכבת טראפלס עליונה (לא חובה):"
const isSubtitle = (l) => {
  const s = stripBullet(l);
  if (/\d/.test(s.replace(/\([^)]*\)/g, ''))) return false;
  if (/:$/.test(s)) return wordCount(s) <= 5;
  return /^(?:ל|עבור\s|for\s)\S/i.test(s) && wordCount(s) <= 4 && !readUnit(s) && !/[.,]/.test(s);
};
const subtitleText = (l) => stripBullet(l).replace(/:$/, '').trim();
// Pan size or yield written above the ingredients: "תבנית 20*20 ס"מ", "40-50 עוגיות", "(מתאים ל 2 תבניות ...)"
const isYieldLine = (l) => {
  const s = stripBullet(l).replace(/^\((.*)\)$/, '$1');
  if (s.length > 90 || wordCount(s) > 14) return false;
  return /(?:^|[\s(])(?:\d+\s+)?תבני(?:ת|ות)(?=$|[\s,])|^מתאים ל|^מספיק ל|^יוצא(?:ות|ים)?\s/.test(s)
    || /^(?:כ-?)?\d+(?:\s*-\s*\d+)?\s*(?:עוגיות|יחידות|מנות|כדורים|מאפינס|לחמניות|פיתות|חלות|רוגלעך|קציצות|סועדים|servings|cookies|muffins)(?=$|[\s(,])/.test(s);
};
// A remark that ended up between the ingredients: long, and does not start with an amount
const isNoteLine = (l) => !startsWithAmountOrUnit(l) && wordCount(l) > 8;

// "2 כוסות קמח, כוס סוכר, 3 ביצים" -> three lines. Only when at least two parts start with an amount or unit,
// so "ביצים, גדולות" stays one ingredient with a remark.
function splitIngredientList(line) {
  // Split on commas outside brackets only: "שמנת (קרה מאוד, 35% שומן)" is one ingredient
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const ch of line) {
    if (ch === '(' || ch === '[') depth++;
    if ((ch === ')' || ch === ']') && depth) depth--;
    if (depth === 0 && /[,;،]/.test(ch)) { if (cur.trim()) parts.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  if (parts.length < 2) return [line];
  const starts = parts.filter(p => startsWithAmountOrUnit(p)).length;
  return starts >= 2 ? parts : [line];
}

// One long step paragraph -> sentences
function splitSteps(lines) {
  if (lines.length !== 1 || lines[0].length < 50) return lines;
  const parts = lines[0].split(/(?<=[.!])\s+(?=\S)/).map(s => s.trim()).filter(Boolean);
  return parts.length > 1 ? parts : lines;
}

// A good title line: short, not an ingredient, not a sentence
const titleOk = (l) => l && l.length <= 80 && !startsWithAmountOrUnit(l) && !/[.!?]$/.test(l) && !JUNK.test(l) && !isYieldLine(l) && wordCount(l) >= 1;
const tidyTitle = (l) => stripBullet(l.replace(CAPTION, '')).replace(/[\s:|,-]+$/, '').trim();

// ---------- main ----------

export function parseRecipeText(text) {
  let body = clean(text);
  // Put headers that appear mid-paragraph on their own line
  body = body.replace(INLINE_HEADERS, '\n$1\n');

  const allLines = body.split('\n').map(l => cleanLine(l.trim())).filter(Boolean);
  const out = { title: '', ingredients: [], steps: [], servings: '', prep: '', total: '', difficulty: '' };
  if (!allLines.length) return out;

  // Photo captions often carry the dish name ("עוגת אלפחורס, צילום: ..."): keep the first as a title fallback
  const captionTitle = (() => {
    const c = allLines.find(l => CAPTION.test(l) && tidyTitle(l));
    return c ? tidyTitle(c) : '';
  })();
  const isJunk = (l) => JUNK.test(l) || /^(?:צילום|קרדיט)\s*:/.test(l) || /\|\s*צילום/.test(l);

  const ingLines = []; // strings or { subtitle }
  const stepLines = [];
  const loose = []; // lines before the first ingredients/steps header, in order
  const looseBeforeIng = []; // loose lines seen before the ingredients header (for the title)
  let section = null;
  let sawIngHeader = false;
  let sawStepsHeader = false;
  let pendingLabel = null; // a label whose value is on the next line
  let titleHint = '';

  for (const raw of allLines) {
    const line = raw;
    // The recipe is over once the steps have started and a footer appears
    if (section === 'steps' && stepLines.length && FOOTER.test(stripBullet(line))) break;
    if (isJunk(line)) continue;
    if (pendingLabel) {
      const kind = pendingLabel;
      pendingLabel = null;
      if (kind === 'prep' && parseDurationMinutes(line)) { if (!out.prep) out.prep = parseDurationMinutes(line); continue; }
      if (kind === 'total' && parseDurationMinutes(line)) { if (!out.total) out.total = parseDurationMinutes(line); continue; }
      if (kind === 'servings' && /^\d/.test(line) && line.length < 40) { if (!out.servings) out.servings = parseServings(line); continue; }
      if (kind === 'difficulty' && parseDifficulty(line)) { if (!out.difficulty) out.difficulty = parseDifficulty(line); continue; }
      if (kind === 'ignore' && line.length < 30) continue;
    }
    // Steps that start without a heading: a cooking sentence after a few ingredients
    if (section === 'ingredients' && !sawStepsHeader && ingLines.length >= 2 && !startsWithAmountOrUnit(line) && (STEP_VERBS.test(line) || line.length > 100) && !readHeader(stripBullet(line))) {
      section = 'steps';
    }
    const h = readHeader(stripBullet(line) || line);
    if (h) {
      if (h.kind === 'label') { pendingLabel = h.label; continue; }
      if (h.titleHint && !titleHint) titleHint = h.titleHint;
      if (h.servings && !out.servings) out.servings = parseServings(h.servings);
      if (h.kind === 'title') { if (h.rest) out.title = h.rest; else section = 'title'; continue; }
      if (h.kind === 'servings') { if (h.rest && !out.servings) out.servings = parseServings(h.rest); continue; }
      if (h.kind === 'prep') { if (h.rest && !out.prep) out.prep = parseDurationMinutes(h.rest); continue; }
      if (h.kind === 'total') { if (h.rest && !out.total) out.total = parseDurationMinutes(h.rest); continue; }
      if (h.kind === 'difficulty') { if (h.rest && !out.difficulty) out.difficulty = parseDifficulty(h.rest); continue; }
      if (h.kind === 'ignore') continue;
      if (h.kind === 'ingredients') {
        if (!sawIngHeader) looseBeforeIng.push(...loose);
        sawIngHeader = true;
      } else {
        sawStepsHeader = true;
      }
      section = h.kind;
      if (h.sub) ingLines.push({ subtitle: h.sub });
      if (h.rest) (section === 'ingredients' ? ingLines : stepLines).push(h.rest);
      continue;
    }
    if (section === 'title') { if (!out.title) out.title = line; section = null; continue; }
    if (section === 'ingredients') ingLines.push(line);
    else if (section === 'steps') stepLines.push(line);
    else loose.push(line);
  }

  // Servings written loosely ("ל-6 מנות", "יוצאות 20 עוגיות")
  const takeServings = (l) => {
    const s = stripBullet(l);
    const sv = s.match(/^(?:ל-?\s*|מספיק ל-?\s*)?(\d+(?:\s*-\s*\d+)?)\s*(?:מנות|סועדים|איש)\.?$/)
      || s.match(/^(?:ל-?\s*|מספיק ל-?\s*|כמות:\s*)(\d+(?:\s*-\s*\d+)?\s*\S*(?:\s\S+)?)$/) // "ל-30 עוגיות"
      || s.match(/^(?:יוצא(?:ות|ים)?|מתקבלות?|מתקבלים)\s+(?:כ-?)?(\d.{0,25})$/);
    if (sv) { if (!out.servings) out.servings = parseServings(sv[1]); return true; }
    if (isYieldLine(s)) { if (!out.servings) out.servings = parseServings(s.replace(/^\((.*)\)$/, '$1')); return true; }
    return false;
  };

  let titleCandidates = [];
  if (sawIngHeader) {
    // Title: the heading right above "מצרכים", else a photo caption, else the first short line
    const before = (looseBeforeIng.length ? looseBeforeIng : loose).filter(l => !takeServings(l));
    const last = before[before.length - 1];
    titleCandidates = [last, captionTitle, ...before];
  } else if (sawStepsHeader) {
    // Blog style: no "מצרכים" header. The ingredients are the block of ingredient-like lines right above the steps.
    const rest = loose;
    let i = rest.length - 1;
    while (i >= 0) {
      const l = rest[i];
      if (startsWithAmountOrUnit(l) || isSubtitle(l) || isYieldLine(l) || (looksLikeIngredient(l) && !CAPTION.test(l))) { i--; continue; }
      break;
    }
    let block = rest.slice(i + 1);
    // Plain short lines at the top of the block are headings (the recipe name), not ingredients
    const lead = [];
    while (block.length && !startsWithAmountOrUnit(block[0]) && !isSubtitle(block[0]) && !isYieldLine(block[0])) lead.push(block.shift());
    block = block.filter(l => !takeServings(l));
    ingLines.push(...block);
    const above = rest.slice(0, i + 1);
    titleCandidates = [lead[lead.length - 1], above[above.length - 1], captionTitle, ...lead, ...rest];
  } else {
    // No headers at all: title, then ingredient-looking lines, then the rest are steps
    const rest = loose.filter(l => !takeServings(l));
    let i = 0;
    if (rest.length > 1 && titleOk(rest[0]) && !looksLikeStep(rest[0])) {
      titleCandidates = [rest[0]];
      i = 1;
    }
    let inSteps = false;
    for (; i < rest.length; i++) {
      const l = rest[i];
      if (!inSteps) {
        const numberedStep = /^\d{1,2}\s*[.)]\s+\D/.test(l) && ingLines.length > 0 && looksLikeStep(l);
        if (isSubtitle(l)) { ingLines.push(l); continue; }
        if (!numberedStep && (looksLikeIngredient(l) || splitIngredientList(l).length > 1)) { ingLines.push(l); continue; }
        inSteps = true;
      }
      if (FOOTER.test(stripBullet(l)) && stepLines.length) break;
      stepLines.push(l);
    }
  }
  if (titleHint) titleCandidates.unshift(titleHint);
  if (!out.title) {
    const t = titleCandidates.find(c => c && titleOk(tidyTitle(c)));
    out.title = t ? tidyTitle(t) : '';
  } else {
    out.title = tidyTitle(out.title) || out.title;
  }

  const notes = [];
  for (let k = 0; k < ingLines.length; k++) {
    const item = ingLines[k];
    if (typeof item === 'object') { out.ingredients.push({ type: 'subtitle', text: item.subtitle }); continue; }
    // A longer line without an amount, right before an ingredient list, names the next part
    // ("אזני המן במלית פסטו (ל 12 אזני המן)")
    const next = ingLines[k + 1];
    if (typeof next === 'string' && !startsWithAmountOrUnit(item) && !STEP_VERBS.test(item) && wordCount(item) >= 6 && wordCount(item) <= 14 && !/[.!?]$/.test(item) && startsWithAmountOrUnit(next)) {
      out.ingredients.push({ type: 'subtitle', text: subtitleText(item) });
      continue;
    }
    if (takeServings(item)) continue;
    if (isSubtitle(item)) { out.ingredients.push({ type: 'subtitle', text: subtitleText(item) }); continue; }
    if (isNoteLine(item)) { if (!CAPTION.test(item) && !/ - |\|/.test(item)) notes.push(stripBullet(item)); continue; }
    // "לציפוי: כ-1/2 כוס אבקת סוכר" -> the ingredient, with "לציפוי" as its remark
    const labeled = stripBullet(item).match(/^(ל\S+(?:\s\S+)?)\s*:\s*(.+)$/);
    if (labeled && startsWithAmountOrUnit(labeled[2])) {
      const ing = parseIngredientLine(labeled[2]);
      ing.comment = [ing.comment, labeled[1]].filter(Boolean).join(', ');
      out.ingredients.push(ing);
      continue;
    }
    for (const part of splitIngredientList(item)) {
      const ing = parseIngredientLine(part);
      if (ing.product_name || ing.amount) out.ingredients.push(ing);
    }
  }
  // Sub-headings left at the end of the ingredients belong to the steps ("נתחיל בגירסת הפיצה:")
  while (out.ingredients.length && out.ingredients[out.ingredients.length - 1].type === 'subtitle') {
    stepLines.unshift(out.ingredients.pop().text + ':');
  }
  const steps = stepLines
    .filter(s => !/^\d{1,2}\s*[.)]?$/.test(s)) // step numbers on their own line
    .map(stripStepNumber).map(s => stripBullet(s) || s).filter(Boolean);
  // Short label lines after the last real step are page tags ("עוגה", "מתכונים מהירים"), not steps
  while (steps.length > 1 && wordCount(steps[steps.length - 1]) <= 3 && !/[.!:]$/.test(steps[steps.length - 1]) && !STEP_VERBS.test(steps[steps.length - 1])) steps.pop();
  out.steps = splitSteps(steps).concat(notes.map(n => `הערה: ${n}`));
  return out;
}

// The editable preview text shown before applying to the form. parseRecipeText(buildPreviewText(p)) gives p back.
export function buildPreviewText(p) {
  const lines = [];
  if (p.title) lines.push(`שם: ${p.title}`);
  if (p.servings) lines.push(`מנות: ${p.servings}`);
  if (p.prep) lines.push(`זמן עבודה: ${p.prep} דקות`);
  if (p.total) lines.push(`זמן כולל: ${p.total} דקות`);
  if (p.difficulty) lines.push(`רמת קושי: ${{ easy: 'קל', medium: 'בינוני', hard: 'קשה' }[p.difficulty] || p.difficulty}`);
  if (lines.length) lines.push('');
  lines.push('מצרכים:');
  (p.ingredients || []).forEach(ing => {
    if (ing.type === 'subtitle') { lines.push(`${ing.text}:`); return; }
    const amt = ing.amount ? ing.amount + ' ' : '';
    const u = ing.unit ? ing.unit + ' ' : '';
    const c = ing.comment ? ` (${ing.comment})` : '';
    lines.push(`${amt}${u}${ing.product_name}${c}`.trim());
  });
  lines.push('');
  lines.push('הוראות:');
  (p.steps || []).forEach(s => lines.push(s));
  return lines.join('\n');
}
