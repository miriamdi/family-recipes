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
  .replace(/[*~]+/g, '') // WhatsApp bold / strike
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
const UNIT_RE = new RegExp(`^(${UNIT_ALT})(?=$|[\\s,.;:()\\-])`, 'i');

const toAmountString = (token) => {
  const dec = parseAmountToDecimal(String(token).replace(',', '.'));
  return Number.isFinite(dec) && dec > 0 ? String(Math.round(dec * 10000) / 10000) : '';
};

// Reads an amount at the start of s. Returns { amount, raw, rest } or null.
function readAmount(s) {
  let str = s.replace(/^(?:כ-|כ־|כ(?=\d)|~|בערך\s+|about\s+)/i, '');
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

  // Remark after a comma or " - ": "ביצים, גדולות", "חמאה - רכה"
  const sep = l.match(/^(.+?)\s*(?:,|\s-\s)\s*(.+)$/);
  if (sep) {
    l = sep[1];
    comments.unshift(sep[2]);
  }
  // "לפי הטעם" at the end is a remark, not part of the name
  const taste = l.match(/^(.+?)\s+(לפי הטעם|לפי הצורך|to taste)$/i);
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
  return s;
}

// ---------- section headers ----------

const H = {
  title: /^(?:שם המתכון|שם|כותרת|title|name)$/i,
  servings: /^(?:מספר מנות|מנות|כמות|תפוקה|servings|yield|serves)$/i,
  prep: /^(?:זמן עבודה|זמן הכנה|זמן עבודה פעיל|prep(?:aration)? time|prep)$/i,
  total: /^(?:זמן כולל|סה"כ זמן|סה"כ|סך הכל|סך הכול|זמן סה"כ|total time|total|cook time)$/i,
  ingredients: /^(?:מצרכים|המצרכים|מרכיבים|המרכיבים|רכיבים|הרכיבים|חומרים|החומרים|מה צריך|מה צריך\?|ingredients|you will need)$/i,
  steps: /^(?:אופן ההכנה|אופן הכנה|הוראות הכנה|הוראות|ההוראות|דרך ההכנה|דרך הכנה|ההכנה|הכנה|שלבי הכנה|instructions|directions|method|steps|preparation)$/i,
};
// "מצרכים לבצק:" -> ingredients header + subtitle "לבצק"
const ING_WITH_SUB = /^(?:מצרכים|מרכיבים|רכיבים|ingredients)\s+((?:ל|for\s).+)$/i;

// Returns { kind, rest } when the line is a header ("מצרכים:", "זמן הכנה: 20 דקות", "אופן ההכנה"), else null.
function readHeader(line) {
  const m = line.match(/^(.{1,30}?)\s*(?::|-\s|$)\s*(.*)$/);
  if (!m) return null;
  const head = m[1].replace(/[\s:.-]+$/, '').trim();
  const rest = m[2].trim();
  const hasColon = /^.{1,30}?\s*(?::|-\s)/.test(line);
  for (const kind of Object.keys(H)) {
    if (!H[kind].test(head)) continue;
    // A bare "הכנה" header followed by a time is the prep time, not the steps
    if (kind === 'steps' && /^(?:הכנה|ההכנה)$/.test(head) && rest && parseDurationMinutes(rest) && rest.length < 25) return { kind: 'prep', rest };
    // Value headers need a value or a colon; "שם" alone on a line is not a header
    if (['title', 'servings', 'prep', 'total'].includes(kind) && !hasColon) return null;
    return { kind, rest };
  }
  const sub = head.match(ING_WITH_SUB);
  if (sub && (hasColon || !rest)) return { kind: 'ingredients', sub: sub[1].trim(), rest };
  return null;
}

// Header words that may appear in the middle of a one-paragraph message
const INLINE_HEADERS = /\s((?:מצרכים|המצרכים|מרכיבים|רכיבים|אופן ההכנה|אופן הכנה|הוראות הכנה|הוראות|דרך ההכנה|ingredients|instructions|directions|method)\s*:)/gi;

// ---------- line classification (for text without headers) ----------

const STEP_VERBS = /(?:^|\s)(?:מחממים|מערבבים|מוסיפים|מקציפים|אופים|מבשלים|מטגנים|שמים|יוצקים|מניחים|לשים|לשה|מרתיחים|מגישים|מצננים|מפזרים|חותכים|קוצצים|טוחנים|מגררים|מסננים|משרים|מכניסים|מוציאים|מעבירים|מקררים|מורחים|ממלאים|מגלגלים|מקפלים|מתבלים|מאדים|צולים|קולים|מניחים|ממיסים|מתיכים|משמנים|מרפדים|מכסים|מחלקים|יוצרים|מכינים|לחמם|לערבב|להוסיף|להקציף|לאפות|לבשל|לטגן|לשים|לצקת|להניח|להרתיח|להגיש|לצנן|לפזר|לחתוך|לקצוץ|לסנן|להשרות|להכניס|להוציא|להעביר|לקרר|למרוח|למלא|לגלגל|לתבל|להמיס|לשמן|לרפד|לכסות|לחלק|ליצור|להכין|preheat|mix|stir|add|bake|cook|whisk|pour|combine|place|serve|heat|beat|fold|chop|boil)(?=$|[\s,.])/i;

const looksLikeStep = (l) => STEP_VERBS.test(l) || l.length > 80 || (/[.!]$/.test(l) && l.split(/\s+/).length > 6);
const looksLikeIngredient = (l) => {
  const s = stripBullet(l);
  if (!s) return false;
  if (readAmount(s)) return true;
  const u = readUnit(s);
  if (u && !UNITS_NEED_AMOUNT.has(u.unit)) return true;
  return !looksLikeStep(s) && s.split(/\s+/).length <= 6;
};
const isSubtitle = (l) => /:$/.test(l) && !/\d/.test(l) && l.replace(/:$/, '').trim().split(/\s+/).length <= 4;
const subtitleText = (l) => stripBullet(l).replace(/:$/, '').trim();

// "2 כוסות קמח, כוס סוכר, 3 ביצים" -> three lines. Only when at least two parts start with an amount or unit,
// so "ביצים, גדולות" stays one ingredient with a remark.
function splitIngredientList(line) {
  const parts = line.split(/\s*[,;،]\s*/).filter(Boolean);
  if (parts.length < 2) return [line];
  const starts = parts.filter(p => readAmount(stripBullet(p)) || readUnit(stripBullet(p))).length;
  return starts >= 2 ? parts : [line];
}

// One long step paragraph -> sentences
function splitSteps(lines) {
  if (lines.length !== 1 || lines[0].length < 50) return lines;
  const parts = lines[0].split(/(?<=[.!])\s+(?=\S)/).map(s => s.trim()).filter(Boolean);
  return parts.length > 1 ? parts : lines;
}

// ---------- main ----------

export function parseRecipeText(text) {
  let body = clean(text);
  // Put headers that appear mid-paragraph on their own line
  body = body.replace(INLINE_HEADERS, '\n$1\n');

  const lines = body.split('\n').map(l => l.trim()).filter(Boolean);
  const out = { title: '', ingredients: [], steps: [], servings: '', prep: '', total: '' };
  if (!lines.length) return out;

  const ingLines = []; // strings or { subtitle }
  const stepLines = [];
  const loose = []; // lines before any ingredients/steps header
  let section = null;
  let sawSectionHeader = false;

  for (const raw of lines) {
    const line = raw;
    const h = readHeader(stripBullet(line) || line);
    if (h) {
      if (h.kind === 'title') { if (h.rest) out.title = h.rest; else section = 'title'; continue; }
      if (h.kind === 'servings') { if (h.rest) out.servings = parseServings(h.rest); continue; }
      if (h.kind === 'prep') { if (h.rest) out.prep = parseDurationMinutes(h.rest); continue; }
      if (h.kind === 'total') { if (h.rest) out.total = parseDurationMinutes(h.rest); continue; }
      section = h.kind;
      sawSectionHeader = true;
      if (h.sub) ingLines.push({ subtitle: h.sub });
      if (h.rest) (section === 'ingredients' ? ingLines : stepLines).push(h.rest);
      continue;
    }
    if (section === 'title') { if (!out.title) out.title = line; section = null; continue; }
    if (section === 'ingredients') ingLines.push(line);
    else if (section === 'steps') stepLines.push(line);
    else loose.push(line);
  }

  // Inline servings / times in loose lines ("ל-6 מנות", "יוצאות 20 עוגיות")
  const looseRest = [];
  for (const l of loose) {
    const s = stripBullet(l);
    const sv = s.match(/^(?:ל-?\s*|מספיק ל-?\s*)?(\d+(?:\s*-\s*\d+)?)\s*(?:מנות|סועדים|איש)\.?$/)
      || s.match(/^(?:ל-?\s*|מספיק ל-?\s*|כמות:\s*)(\d+(?:\s*-\s*\d+)?\s*\S*(?:\s\S+)?)$/) // "ל-30 עוגיות"
      || s.match(/^(?:יוצא(?:ות|ים)?|מתקבלות?|מתקבלים)\s+(?:כ-?)?(\d.{0,25})$/);
    if (sv && !out.servings) { out.servings = parseServings(sv[1]); continue; }
    looseRest.push(l);
  }

  if (sawSectionHeader) {
    // Lines before the first header: the first short one is the title
    if (!out.title && looseRest.length && looseRest[0].length <= 70 && !readAmount(stripBullet(looseRest[0]))) out.title = stripBullet(looseRest[0]) || looseRest[0];
    // Ingredients header missing but steps header present: loose lines after the title are ingredients
    if (!ingLines.length) looseRest.slice(out.title ? 1 : 0).forEach(l => ingLines.push(l));
  } else {
    // No headers at all: title, then ingredient-looking lines, then the rest are steps
    let i = 0;
    if (!out.title && looseRest.length > 1 && looseRest[0].length <= 70 && !readAmount(stripBullet(looseRest[0])) && !looksLikeStep(looseRest[0])) {
      out.title = stripBullet(looseRest[0]) || looseRest[0];
      i = 1;
    }
    let inSteps = false;
    for (; i < looseRest.length; i++) {
      const l = looseRest[i];
      if (!inSteps) {
        const numberedStep = /^\d{1,2}\s*[.)]\s+\D/.test(l) && ingLines.length > 0 && looksLikeStep(l);
        if (isSubtitle(l)) { ingLines.push(l); continue; }
        if (!numberedStep && (looksLikeIngredient(l) || splitIngredientList(l).length > 1)) { ingLines.push(l); continue; }
        inSteps = true;
      }
      stepLines.push(l);
    }
  }

  for (const item of ingLines) {
    if (typeof item === 'object') { out.ingredients.push({ type: 'subtitle', text: item.subtitle }); continue; }
    if (isSubtitle(item)) { out.ingredients.push({ type: 'subtitle', text: subtitleText(item) }); continue; }
    for (const part of splitIngredientList(item)) {
      const ing = parseIngredientLine(part);
      if (ing.product_name || ing.amount) out.ingredients.push(ing);
    }
  }
  out.steps = splitSteps(stepLines.map(stripStepNumber).map(s => stripBullet(s) || s).filter(Boolean));
  return out;
}

// The editable preview text shown before applying to the form. parseRecipeText(buildPreviewText(p)) gives p back.
export function buildPreviewText(p) {
  const lines = [];
  if (p.title) lines.push(`שם: ${p.title}`);
  if (p.servings) lines.push(`מנות: ${p.servings}`);
  if (p.prep) lines.push(`זמן עבודה: ${p.prep} דקות`);
  if (p.total) lines.push(`זמן כולל: ${p.total} דקות`);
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
