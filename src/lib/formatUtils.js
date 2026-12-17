// formatUtils.js - helpers for formatting numeric amounts into cooking-friendly fractions
function gcd(a, b) {
  return b ? gcd(b, a % b) : a;
}

export function formatAmountToFraction(amount) {
  if (amount == null || amount === '') return '';
  const n = Number(amount);
  if (!isFinite(n)) return String(amount);

  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  const integerPart = Math.floor(abs);
  let frac = abs - integerPart;

  // If fraction is extremely close to 0 or 1, treat as integer
  if (frac < 1e-8) return sign + String(integerPart);

  // Kitchen denominators (5 and 10 so that 1.1 -> 1⅒ and 2.4 -> 2⅖)
  const dens = [2, 3, 4, 5, 6, 8, 10, 12];
  let best = { num: 0, den: 1, delta: 1 };
  for (const den of dens) {
    const num = Math.round(frac * den);
    const approx = num / den;
    const delta = Math.abs(frac - approx);
    if (num >= 0 && num <= den && delta < best.delta) {
      best = { num, den, delta };
    }
  }

  // If best numerator equals denominator, increment integer part
  if (best.num === best.den) {
    return sign + String(integerPart + 1);
  }

  // If no close fraction (e.g. 0.15), show a decimal with up to 2 places instead of a misleading fraction
  const maxAcceptable = 0.01;
  if (best.delta > maxAcceptable || best.num === 0) {
    // show as decimal but trim trailing zeros
    const dec = Math.round(n * 100) / 100;
    return String(dec);
  }

  // Reduce fraction
  const g = gcd(best.num, best.den);
  const num = best.num / g;
  const den = best.den / g;

  const fracPartAscii = `${num}/${den}`;

  // Map common reduced fractions to single unicode vulgar fraction characters
  const unicodeMap = {
    '1/2': '½',
    '1/3': '⅓',
    '2/3': '⅔',
    '1/4': '¼',
    '3/4': '¾',
    '1/5': '⅕',
    '2/5': '⅖',
    '3/5': '⅗',
    '4/5': '⅘',
    '1/6': '⅙',
    '5/6': '⅚',
    '1/8': '⅛',
    '3/8': '⅜',
    '5/8': '⅝',
    '7/8': '⅞',
    '1/10': '⅒'
  };

  const unicodeChar = unicodeMap[fracPartAscii];

  // Use LEFT-TO-RIGHT MARK to ensure integer stays to the left of the fraction
  const LRM = '\u200E';

  if (unicodeChar) {
    if (integerPart > 0) return sign + `${integerPart}${LRM}${unicodeChar}`;
    return sign + unicodeChar;
  }

  // No single character for this fraction (e.g. 3/10, 7/12): draw it with small raised/lowered digits, "³⁄₁₀"
  const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  const SUB = '₀₁₂₃₄₅₆₇₈₉';
  const pretty = `${String(num).replace(/\d/g, d => SUP[d])}\u2044${String(den).replace(/\d/g, d => SUB[d])}`;
  if (integerPart > 0) return sign + `${integerPart}${LRM}${pretty}`;
  return sign + pretty;
}

export default { formatAmountToFraction };

// Parse user-entered amount strings (e.g. "1 1/4", "3/4", "1.25") into a decimal number
export function parseAmountToDecimal(input) {
  if (input == null || input === '') return 0;
  if (typeof input === 'number') return input;
  let s = String(input).trim();
  if (s === '') return 0;

  // Support unicode vulgar fraction characters (e.g. ½, ⅓, ¾) and mixed forms like "1½"
  const unicodeToFraction = {
    '½': [1, 2],
    '⅓': [1, 3],
    '⅔': [2, 3],
    '¼': [1, 4],
    '¾': [3, 4],
    '⅕': [1, 5],
    '⅖': [2, 5],
    '⅗': [3, 5],
    '⅘': [4, 5],
    '⅙': [1, 6],
    '⅚': [5, 6],
    '⅛': [1, 8],
    '⅜': [3, 8],
    '⅝': [5, 8],
    '⅞': [7, 8],
    '⅒': [1, 10]
  };

  // If string contains a unicode fraction, convert to an equivalent numeric expression
  // Replace any unicode vulgar fraction characters with ascii "num/den" tokens (add spaces to separate)
  for (const [char, parts] of Object.entries(unicodeToFraction)) {
    if (s.includes(char)) {
      const [num, den] = parts;
      s = s.split(char).join(` ${num}/${den} `);
    }
  }

  // Raised/lowered-digit fractions made by formatAmountToFraction ("1³⁄₁₀") -> " 3/10 "
  s = s.replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹]+)\s*[\u2044/]\s*([₀₁₂₃₄₅₆₇₈₉]+)/g, (m, a, b) =>
    ` ${[...a].map(c => '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)).join('')}/${[...b].map(c => '₀₁₂₃₄₅₆₇₈₉'.indexOf(c)).join('')} `);

  // Handle signs: if leading '-' then apply to the full sum
  const negative = s.trim().startsWith('-');
  if (negative) s = s.trim().slice(1).trim();

  // Find numeric tokens: fractions like 1/2 or decimals/integers like 2 or 2.5
  const tokens = s.match(/-?\d+\/\d+|-?\d+(?:[.,]\d+)?/g);
  if (!tokens || tokens.length === 0) {
    const f = parseFloat(s.replace(',', '.'));
    return Number.isFinite(f) ? (negative ? -f : f) : 0;
  }

  // Sum all tokens: fractions are converted, decimals parsed. This allows inputs like "1 1/2", "1/2 2", "2½", "½2"
  let total = 0;
  for (const t of tokens) {
    if (t.includes('/')) {
      const parts = t.split('/');
      const n = parseFloat(parts[0]);
      const d = parseFloat(parts[1]) || 1;
      if (d === 0) continue;
      total += n / d;
    } else {
      const v = parseFloat(t.replace(',', '.'));
      if (Number.isFinite(v)) total += v;
    }
  }
  return negative ? -total : total;
}

// Format a duration in minutes as Hebrew text.
// Up to 60 minutes: minutes. Over 60: hours, rounded to the nearest half hour
// (80 -> שעה וחצי, 70 -> שעה, 100 -> שעה וחצי, 110 -> שעתיים). Whole days: days.
// Returns null when there is no valid positive value.
export function formatMinutesHebrew(mins) {
  if (mins == null || mins === '') return null;
  const raw = Math.round(Number(mins));
  if (!Number.isFinite(raw) || raw <= 0) return null;
  if (raw < 60) return raw === 1 ? 'דקה' : `${raw} דקות`;
  const m = Math.round(raw / 30) * 30;
  if (m % 1440 === 0) {
    const d = m / 1440;
    return d === 1 ? 'יום' : d === 2 ? 'יומיים' : `${d} ימים`;
  }
  const h = Math.floor(m / 60);
  const hours = h === 1 ? 'שעה' : h === 2 ? 'שעתיים' : `${h} שעות`;
  return m % 60 === 30 ? `${hours} וחצי` : hours;
}

// Split text into plain-text and number parts, so each number can be scaled on its own.
// "2-3" -> [2, "-", 3]; mixed numbers ("1 1/2", "1½") and fractions stay one number.
const NUMBER_PART = /\d+(?:[.,]\d+)?\s*[½¼¾⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞⅒]|\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?|[½¼¾⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞⅒]/g;
// Units that mark a number in free text (e.g. an ingredient comment) as an amount that should scale.
// Add words here to extend the rules. Longer forms go first so "כוסות" wins over "כוס".
export const SCALABLE_UNITS = [
  'גרם', 'גר\'', 'ג\'', 'ק"ג', 'ק״ג', 'קילו', 'קילוגרם',
  'מ"ל', 'מ״ל', 'מיליליטר', 'ליטר', 'ל\'',
  'כוסות', 'כוס', 'כפות', 'כף', 'כפיות', 'כפית',
  'יחידות', 'יחידה', 'יח\'', 'חבילות', 'חבילה', 'שקיות', 'שקית', 'קופסאות', 'קופסה',
  'g', 'gr', 'kg', 'ml', 'l',
];
const escapeRe = (u) => u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NUM_SRC = NUMBER_PART.source;
// A number, or a range of numbers ("200-250", "2 עד 3"), followed by one of the units
const UNIT_AMOUNT = new RegExp(
  `(?:${NUM_SRC})(?:\\s*(?:-|–|עד|או)\\s*(?:${NUM_SRC}))*\\s*-?\\s*(?:${SCALABLE_UNITS.map(escapeRe).join('|')})(?![A-Za-z\u05D0-\u05EA])`,
  'gi'
);
// Words before a number that mark it as an alternative/approximate amount: "(או 4)", "(כ-3)", "(בערך 2)".
// Add words here to extend the rules.
export const AMOUNT_PREFIXES = ['או', 'כ-', 'כ', 'בערך', 'לפחות', 'עוד', '~'];
// Numbers followed by these are not amounts even after a prefix ("או 180 מעלות", "כ-3%").
export const NOT_AMOUNT_AFTER = ['%', 'מעלות', 'מעלה', 'דקות', 'דקה', 'שעות', 'שעה', 'ס"מ', 'ס״מ', 'אחוז'];
const PREFIX_AMOUNT = new RegExp(
  `(?:^|[^A-Za-z\u05D0-\u05EA])(?:${AMOUNT_PREFIXES.map(escapeRe).join('|')})\\s*(?:${NUM_SRC})(?:\\s*(?:-|–|עד|או)\\s*(?:${NUM_SRC}))*(?!\\s*(?:${NOT_AMOUNT_AFTER.map(escapeRe).join('|')})|[\\d/.,])`,
  'gi'
);
// A comment that is only a number or range, e.g. "(4)" or "(3-4)"
const ONLY_NUMBER = new RegExp(`^\\s*(?:${NUM_SRC})(?:\\s*(?:-|–|עד|או)\\s*(?:${NUM_SRC}))*\\s*$`);

// options.onlyWithUnit: mark as scalable only numbers that look like amounts: "<number> <unit>" (SCALABLE_UNITS),
// "<prefix> <number>" (AMOUNT_PREFIXES, e.g. "או 4"), or a text that is only a number/range;
// otherwise every number is scalable.
export function splitNumberParts(text, options = {}) {
  const s = text == null ? '' : String(text);
  let ranges = null;
  if (options.onlyWithUnit) {
    if (ONLY_NUMBER.test(s)) ranges = [[0, s.length]];
    else ranges = [...s.matchAll(UNIT_AMOUNT), ...s.matchAll(PREFIX_AMOUNT)].map(m => [m.index, m.index + m[0].length]);
  }
  const parts = [];
  let last = 0;
  for (const m of s.matchAll(NUMBER_PART)) {
    if (m.index > last) parts.push({ text: s.slice(last, m.index), value: null });
    const scalable = !ranges || ranges.some(([a, b]) => m.index >= a && m.index < b);
    parts.push({ text: m[0], value: scalable ? parseAmountToDecimal(m[0]) : null });
    last = m.index + m[0].length;
  }
  if (last < s.length) parts.push({ text: s.slice(last), value: null });
  return parts;
}

// Singular / plural forms of units and counted ingredients. After scaling, the word must match the amount:
// 1 (or less, e.g. ½) -> singular ("1 כוס", "½ כף"); more than 1 -> plural ("2 כוסות", "1½ כפות").
// Add pairs here to extend the rules.
export const NOUN_FORMS = [
  ['כוס', 'כוסות'], ['כף', 'כפות'], ['כפית', 'כפיות'],
  ['יחידה', 'יחידות'], ['חבילה', 'חבילות'], ['שקית', 'שקיות'], ['קופסה', 'קופסאות'], ['קופסא', 'קופסאות'],
  ['פחית', 'פחיות'], ['צנצנת', 'צנצנות'], ['בקבוק', 'בקבוקים'], ['מיכל', 'מיכלים'], ['גביע', 'גביעים'],
  ['חתיכה', 'חתיכות'], ['פרוסה', 'פרוסות'], ['קוביה', 'קוביות'], ['קובייה', 'קוביות'], ['כיכר', 'כיכרות'],
  ['שן', 'שיניים'], ['ענף', 'ענפים'], ['צרור', 'צרורות'], ['מקל', 'מקלות'], ['עלה', 'עלים'], ['גבעול', 'גבעולים'],
  ['ביצה', 'ביצים'], ['חלמון', 'חלמונים'], ['חלבון', 'חלבונים'],
  ['תפוח', 'תפוחים'], ['בצל', 'בצלים'], ['גזר', 'גזרים'], ['עגבניה', 'עגבניות'], ['עגבנייה', 'עגבניות'],
  ['מלפפון', 'מלפפונים'], ['לימון', 'לימונים'], ['תפוז', 'תפוזים'], ['בננה', 'בננות'], ['תמר', 'תמרים'],
  ['קישוא', 'קישואים'], ['חציל', 'חצילים'], ['פלפל', 'פלפלים'], ['תפוח אדמה', 'תפוחי אדמה'],
  ['ליטר', 'ליטרים'], ['קילו', 'קילוגרמים'],
];
const FORM_LOOKUP = new Map();
for (const [one, many] of NOUN_FORMS) {
  if (!FORM_LOOKUP.has(one)) FORM_LOOKUP.set(one, [one, many]);
  if (!FORM_LOOKUP.has(many)) FORM_LOOKUP.set(many, [one, many]);
}
// Some plural forms are not used after a number in recipes ("2 ליטר", "2 קילו"), so only singularize these.
const KEEP_SINGULAR_AFTER_NUMBER = new Set(['ליטר', 'קילו']);

// Return `word` in the form that matches `amount` (unknown words are returned unchanged).
export function agreeWithAmount(word, amount) {
  if (word == null || amount == null || !(amount > 0)) return word;
  const w = String(word).trim();
  const forms = FORM_LOOKUP.get(w);
  if (!forms) return word;
  const [one, many] = forms;
  if (amount <= 1 + 1e-9) return one;
  return KEEP_SINGULAR_AFTER_NUMBER.has(one) ? (w === many ? many : one) : many;
}

// Largest number in an amount text ("1-2" -> 2), used to pick singular/plural for a range.
export function maxAmountValue(text) {
  const vals = splitNumberParts(text).map(p => p.value).filter(v => v != null && v > 0);
  return vals.length ? Math.max(...vals) : null;
}

// Unit conversion after scaling: switch to the unit that reads best for the new amount.
// size = how many of the group's smallest unit; min / max = smallest / largest amount to switch to this unit
// (a recipe's own unit is kept when nothing else fits);
// steps = the unit is used only if the amount is a multiple of one of these (a "nice" kitchen amount);
// round = whole numbers (grams, ml) are always fine and get rounded.
// 1000 גרם -> 1 ק"ג, ½ ק"ג -> 500 גרם, 1500 מ"ל -> 1½ ליטר, 6 כפיות -> 2 כפות, 8 כפות -> ½ כוס, ½ כף -> 1½ כפיות.
export const UNIT_GROUPS = [
  [
    { names: ['ק"ג', 'ק״ג', 'קילו', 'קילוגרם', 'קילוגרמים', 'kg'], size: 1000, out: 'ק"ג', min: 1, steps: [0.25] },
    { names: ['גרם', 'גר\'', 'ג\'', 'גר', 'gr', 'g'], size: 1, out: 'גרם', round: true },
  ],
  [
    { names: ['ליטר', 'ליטרים', 'l'], size: 1000, out: 'ליטר', min: 1, steps: [0.25] },
    { names: ['מ"ל', 'מ״ל', 'מיליליטר', 'ml'], size: 1, out: 'מ"ל', round: true },
  ],
  [
    // 1 כוס = 16 כפות = 48 כפיות
    { names: ['כוס', 'כוסות'], size: 48, out: 'כוס', min: 0.25, steps: [0.25, 1 / 3] },
    { names: ['כף', 'כפות'], size: 3, out: 'כף', min: 1, max: 8, steps: [0.5] },
    { names: ['כפית', 'כפיות'], size: 1, out: 'כפית', max: 6, steps: [0.25] },
  ],
];
const isMultipleOf = (v, step) => Math.abs(v / step - Math.round(v / step)) < 1e-6;

// The UNIT_GROUPS entry for a unit word ("כוסות" -> the cup entry), or null.
function unitEntry(word) {
  const w = (word || '').trim();
  if (!w) return null;
  for (const group of UNIT_GROUPS) {
    const e = group.find(g => g.names.includes(w));
    if (e) return e;
  }
  return null;
}

// Round a scaled amount to something you can measure, by its unit:
// grams/ml: ½ under 10, whole under 100, nearest 5 above; cups: ¼ or ⅓; כף: ½; כפית: ¼;
// anything else (eggs, units, packages): ½ from 1 up, ¼ below 1.
// Never rounds down to 0: a tiny amount is returned as is.
export function roundAmount(value, unitWord) {
  const v = Number(value);
  if (!Number.isFinite(v) || v <= 0) return v;
  const e = unitEntry(unitWord);
  let r;
  if (e && e.round) {
    r = v < 10 ? Math.round(v * 2) / 2 : v < 100 ? Math.round(v) : Math.round(v / 5) * 5;
  } else {
    const steps = e ? e.steps : (v >= 1 ? [0.5] : [0.25]);
    r = steps.map(st => Math.round(v / st) * st).reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
  }
  return r > 0 ? r : v;
}

// True when rounding changed an amount enough to say "about" (3% or more).
export function isApproximate(exact, rounded) {
  return exact > 0 && Math.abs(rounded - exact) / exact >= 0.03;
}

// values: the amounts as written (before scaling); unit: the unit as written.
// Returns { ratio, unit } — multiply each written amount by scale * ratio and show `unit` (then round it
// with roundAmount) — or null when the unit is not convertible. ratio is 1 when the unit stays the same.
// First choice: the biggest unit where the amount is already a nice kitchen amount (500 גרם x2 -> 1 ק"ג).
// Otherwise the biggest unit where rounding changes it by at most 10% (0.1 כוס -> כ-1½ כפות).
export function convertScaledUnit(values, unit, scale) {
  const u = (unit || '').trim();
  const vals = (values || []).filter(v => v > 0);
  if (!u || !vals.length) return null;
  for (const group of UNIT_GROUPS) {
    const from = group.find(g => g.names.includes(u));
    if (!from) continue;
    const pick = (to) => ({ ratio: from.size / to.size, unit: to === from ? u : to.out });
    const amountsIn = (to) => vals.map(v => v * scale * from.size / to.size);
    const usable = (to) => amountsIn(to).every(a => (!to.min || a >= to.min - 1e-9) && (!to.max || a <= to.max + 1e-9));
    for (const to of group) {
      if (!usable(to)) continue;
      if (to.round || amountsIn(to).every(a => to.steps.some(st => isMultipleOf(a, st)))) return pick(to);
    }
    for (const to of group) {
      if (!usable(to)) continue;
      if (amountsIn(to).every(a => Math.abs(roundAmount(a, to.out) - a) / a <= 0.1)) return pick(to);
    }
    return { ratio: 1, unit: u };
  }
  return null;
}

// Servings to display for a recipe row, or null when unknown.
// servings_text holds what was typed; an empty string means it was left blank in the form
// (the numeric `servings` column is then just the database's placeholder 1). NULL means an older
// row with only the numeric column.
export function servingsFromRow(row) {
  const txt = row?.servings_text;
  if (typeof txt === 'string') return txt.trim() ? txt : null;
  return row?.servings ?? null;
}
