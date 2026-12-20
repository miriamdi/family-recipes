import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { displayTitle } from '../lib/emojiUtils';
import { formatMinutesHebrew } from '../lib/formatUtils';
import styles from './SiteStats.module.css';
import BackLink from './BackLink';
import Icon from './Icon';

// Site analytics (#/stats), open to everyone. Numbers come from get_site_analytics() in 09_analytics.sql
// and reload every hour while the page is open.
// Order: what the whole family enjoys first (what's hot, the recipe book), then how the site is used,
// and the visit numbers last.

const REFRESH_MS = 60 * 60 * 1000;
const RANGES = [
  { days: 1, label: 'היום' },
  { days: 7, label: '7 ימים' },
  { days: 30, label: '30 יום' },
  { days: 90, label: '90 יום' },
  { days: null, label: 'הכל' },
];
const WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const WEEKDAYS_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const MONTHS = ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'];
const GROWTH_STEPS = [
  { id: 'month', label: 'לפי חודש' },
  { id: 'week', label: 'לפי שבוע' },
  { id: 'day', label: 'לפי יום' },
];

const TZ = (() => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
})();

const fmt = (n) => Number(n || 0).toLocaleString('he-IL');
const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);
const shortDate = (iso) => {
  const [, m, d] = String(iso).slice(0, 10).split('-');
  return `${Number(d)}.${Number(m)}`;
};
const timeAgo = (date) => {
  const m = Math.round((Date.now() - new Date(date).getTime()) / 60000);
  if (m < 1) return 'עכשיו';
  if (m < 60) return `לפני ${m} דק׳`;
  return `לפני ${Math.round(m / 60)} שע׳`;
};
const minutes = (n) => formatMinutesHebrew(n) || '—';
const recipeLink = (r) => <Link to={`/recipe/${r.id}`}>{displayTitle(r.title)}</Link>;

// Date helpers on plain 'YYYY-MM-DD' strings (no time zone surprises).
const toDate = (iso) => { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

// Recipes added per month / week / day, with the running total. growth: [{ day, n }] (days with additions)
function growthSeries(growth, step) {
  if (!growth.length) return [];
  const perDay = new Map(growth.map(g => [String(g.day).slice(0, 10), Number(g.n)]));
  const today = new Date(); today.setHours(0, 0, 0, 0);
  let start = toDate(String(growth[0].day));
  let totalBefore = 0;
  if (step === 'day') {
    // The last 60 days; earlier recipes go into the running total.
    const from = addDays(today, -59);
    if (start < from) {
      growth.forEach(g => { if (toDate(String(g.day)) < from) totalBefore += Number(g.n); });
      start = from;
    }
  }
  const keyOf = (d) => {
    if (step === 'month') return `${d.getFullYear()}-${d.getMonth()}`;
    if (step === 'week') return isoOf(addDays(d, -d.getDay()));
    return isoOf(d);
  };
  const buckets = [];
  const index = new Map();
  for (let d = new Date(start); d <= today; d = addDays(d, 1)) {
    const k = keyOf(d);
    if (!index.has(k)) {
      index.set(k, buckets.length);
      let label;
      let title;
      if (step === 'month') {
        label = `${MONTHS[d.getMonth()]}`;
        title = `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
      } else if (step === 'week') {
        const sunday = addDays(d, -d.getDay());
        label = shortDate(isoOf(sunday));
        title = `השבוע של ${shortDate(isoOf(sunday))}`;
      } else {
        label = shortDate(isoOf(d));
        title = shortDate(isoOf(d));
      }
      buckets.push({ key: k, label, title, value: 0 });
    }
    buckets[index.get(k)].value += perDay.get(isoOf(d)) || 0;
  }
  let running = totalBefore;
  return buckets.map(b => {
    running += b.value;
    return { ...b, title: `${b.title} · סה״כ ${fmt(running)} בספר` };
  });
}

function StatTile({ label, value, note, icon }) {
  return (
    <div className={styles.tile}>
      <div className={styles.tileLabel}>{icon && <Icon name={icon} />} {label}</div>
      <div className={styles.tileValue}>{value}</div>
      {note && <div className={styles.tileNote}>{note}</div>}
    </div>
  );
}

function Section({ title, intro, children }) {
  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>{title}</h2>
      {intro && <p className={styles.sectionIntro}>{intro}</p>}
      {children}
    </section>
  );
}

function Card({ title, note, children, wide }) {
  return (
    <div className={`${styles.card} ${wide ? styles.wide : ''}`}>
      <h3 className={styles.cardTitle}>{title}</h3>
      {note && <p className={styles.cardNote}>{note}</p>}
      {children}
    </div>
  );
}

// Vertical bar chart, one series. items: [{ key, label (axis), title (tooltip), value }]
function BarChart({ items, unit = 'כניסות', dir = 'ltr', showLabel = () => true, caption }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...items.map(i => i.value));
  const peak = items.reduce((best, i) => (i.value > (best?.value ?? 0) ? i : best), null);
  const active = hover != null ? items.find(i => i.key === hover) : null;

  return (
    <figure className={styles.chart}>
      <div className={styles.tooltipRow} aria-live="polite">
        {active
          ? <span><strong>{active.title}</strong> · {fmt(active.value)} {unit}</span>
          : peak
            ? <span className={styles.muted}>שיא: <strong>{peak.title}</strong> · {fmt(peak.value)} {unit}</span>
            : <span className={styles.muted}>אין נתונים עדיין</span>}
      </div>
      <div className={styles.plot} dir={dir} onMouseLeave={() => setHover(null)}>
        {items.map(i => (
          <div
            key={i.key}
            className={styles.barSlot}
            onMouseEnter={() => setHover(i.key)}
            onClick={() => setHover(i.key)}
            aria-label={`${i.title}: ${i.value} ${unit}`}
            role="img"
          >
            <div
              className={`${styles.bar} ${hover === i.key ? styles.barActive : ''}`}
              style={{ height: i.value ? `${Math.max(2, (i.value / max) * 100)}%` : 0 }}
            />
          </div>
        ))}
      </div>
      <div className={styles.axis} dir={dir}>
        {items.map((i, idx) => (
          <div key={i.key} className={styles.axisLabel}>{showLabel(i, idx) ? i.label : ''}</div>
        ))}
      </div>
      <details className={styles.tableToggle}>
        <summary>הצגה כטבלה</summary>
        <table className={styles.table}>
          {caption && <caption>{caption}</caption>}
          <tbody>
            {items.map(i => <tr key={i.key}><td>{i.title}</td><td>{fmt(i.value)}</td></tr>)}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

// Every list on the page shows at most this many rows.
const MAX_ROWS = 5;

// Ranked list with a thin horizontal bar per row. rows: [{ key, name, value, valueText?, badge? }]
function RankList({ rows: allRows, empty }) {
  const rows = allRows.slice(0, MAX_ROWS);
  if (!rows.length) return <p className={styles.muted}>{empty}</p>;
  const max = Math.max(1, ...rows.map(r => r.value));
  return (
    <ol className={styles.rank}>
      {rows.map((r, idx) => (
        <li key={r.key} className={styles.rankRow}>
          <span className={styles.rankNum}>{idx + 1}</span>
          <div className={styles.rankBody}>
            <div className={styles.rankText}>
              <span className={styles.rankName}>{r.name}{r.badge && <span className={styles.badge}>{r.badge}</span>}</span>
              <span className={styles.rankValue}>{r.valueText ?? fmt(r.value)}</span>
            </div>
            <div className={styles.rankTrack}>
              <div className={styles.rankBar} style={{ width: `${(r.value / max) * 100}%` }} />
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

// Simple name / value list (no bars), for times.
function PlainList({ rows }) {
  return (
    <ul className={styles.plain}>
      {rows.slice(0, MAX_ROWS).map(r => (
        <li key={r.key}><span className={styles.rankName}>{r.name}</span><span className={styles.rankValue}>{r.value}</span></li>
      ))}
    </ul>
  );
}

export default function SiteStats() {
  const [days, setDays] = useState(30);
  const [growthStep, setGrowthStep] = useState('month');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState(null);
  const [, setTick] = useState(0);

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data: res, error: err } = await supabase.rpc('get_site_analytics', { p_days: days, p_tz: TZ });
    if (err) {
      setError(/could not find the function|PGRST202/i.test(`${err.code} ${err.message}`)
        ? 'הטבלה עוד לא הוקמה: יש להריץ את supabase/setup/09_analytics.sql ב-SQL Editor של Supabase.'
        : 'שגיאה בטעינת הנתונים: ' + err.message);
      return;
    }
    setError('');
    setData(res);
    setUpdatedAt(new Date());
  }, [days]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  // Keeps the "updated … ago" text current.
  useEffect(() => {
    const t = setInterval(() => setTick(x => x + 1), 60 * 1000);
    return () => clearInterval(t);
  }, []);

  const growth = useMemo(() => growthSeries(data?.growth || [], growthStep), [data, growthStep]);

  const t = data?.totals || {};
  const byDay = data?.by_day || [];
  const dayStep = Math.max(1, Math.ceil(byDay.length / 7));
  const growthLabelStep = Math.max(1, Math.ceil(growth.length / 8));
  const periodName = RANGES.find(r => r.days === days)?.label || '';
  const inPeriod = days === 1 ? 'היום' : days ? `ב-${periodName} האחרונים` : 'מאז ההתחלה';
  const thisMonth = (() => {
    const now = new Date();
    const prefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    return (data?.growth || []).filter(g => String(g.day).startsWith(prefix)).reduce((s, g) => s + Number(g.n), 0);
  })();
  const menus = data?.menus || {};
  const times = data?.times || {};

  return (
    <div className={styles.page}>
      <BackLink />
      <h1 className={styles.title}>סטטיסטיקות האתר</h1>
      <p className={styles.lead}>מה מבשלים במשפחה, מה אוהבים, ומה מחכה שמישהו ייזכר בו.</p>

      <div className={styles.controls}>
        <div className={styles.ranges} role="group" aria-label="תקופה">
          {RANGES.map(r => (
            <button
              key={r.label}
              className={`${styles.range} ${days === r.days ? styles.rangeActive : ''}`}
              aria-pressed={days === r.days}
              onClick={() => setDays(r.days)}
            >{r.label}</button>
          ))}
        </div>
        <div className={styles.updated}>
          {updatedAt ? `עודכן ${timeAgo(updatedAt)} · מתעדכן אוטומטית כל שעה` : ''}
          <button className={styles.refresh} onClick={load} aria-label="רענון">↻</button>
        </div>
      </div>

      {error && <div className={styles.error}>{error}</div>}

      {data && (
        <>
          {/* 1. What's hot: for everyone */}
          <Section title="מה חם עכשיו">
            <div className={styles.tiles}>
              <StatTile icon="book" label="מתכונים בספר" value={fmt(t.recipes_total)} note={thisMonth ? `${fmt(thisMonth)} חדשים החודש` : null} />
              <StatTile icon="flame" label="פעמים שבישלו" value={fmt(t.cooks)} note={inPeriod} />
              <StatTile icon="share" label="נפתחו מוואטסאפ" value={fmt(t.wa_opens)} note={`${fmt(t.shares)} שיתופים ${inPeriod}`} />
              <StatTile icon="clock" label="זמן הכנה טיפוסי" value={minutes(times.median)} note="חצי מהמתכונים מוכנים מהר יותר" />
            </div>

            <div className={styles.grid}>
              <Card wide title={<><Icon name="trend" /> טרנדי השבוע</>} note="המתכונים שנפתחו השבוע הרבה יותר מבשבוע שעבר">
                <RankList
                  empty="עוד אין מספיק נתונים להשוואה בין השבועות."
                  rows={(data.trending || []).map(r => ({
                    key: r.id,
                    name: recipeLink(r),
                    value: r.cur,
                    valueText: r.prev ? `${fmt(r.prev)} ← ${fmt(r.cur)}` : `${fmt(r.cur)} השבוע`,
                    badge: r.is_back ? 'חזר!' : null,
                  }))}
                />
              </Card>

              <Card title="הכי נצפים" note={inPeriod}>
                <RankList
                  empty="עוד לא נפתחו מתכונים בתקופה הזו."
                  rows={(data.top_recipes || []).map(r => ({
                    key: r.id, name: recipeLink(r), value: r.views,
                    valueText: `${fmt(r.views)} · ${fmt(r.visitors)} אנשים`,
                  }))}
                />
              </Card>

              <Card title="הכי אהובים" note="לפי לייקים, מאז ומעולם">
                <RankList
                  empty="אין לייקים עדיין."
                  rows={(data.top_liked || []).map(r => ({ key: r.id, name: recipeLink(r), value: r.likes }))}
                />
              </Card>

              <Card title="בישלו הכי הרבה" note={`מישהו סימן מצרך או שלב במתכון · ${inPeriod}`}>
                <RankList
                  empty="עוד לא סימנו מצרכים או שלבים בתקופה הזו."
                  rows={(data.top_cooked || []).map(r => ({ key: r.id, name: recipeLink(r), value: r.cooks }))}
                />
              </Card>

              <Card title="מתכונים שנשכחו" note={`${fmt(data.forgotten_count)} מתכונים לא נפתחו ${inPeriod}. אולי השבוע?`}>
                {(data.forgotten || []).length === 0
                  ? <p className={styles.muted}>כל המתכונים נפתחו לפחות פעם אחת. כל הכבוד!</p>
                  : (
                    <div className={styles.chips}>
                      {data.forgotten.slice(0, MAX_ROWS).map(r => <Link key={r.id} to={`/recipe/${r.id}`} className={styles.chip}>{displayTitle(r.title)}</Link>)}
                    </div>
                  )}
              </Card>
            </div>
          </Section>

          {/* 2. The recipe book itself */}
          <Section title="ספר המתכונים">
            <div className={styles.grid}>
              <Card title="קטגוריות" note={`לפי כניסות ${inPeriod}`}>
                <RankList
                  empty="אין קטגוריות."
                  rows={(data.categories || []).map(c => ({
                    key: c.name, name: c.name, value: c.views,
                    valueText: `${fmt(c.views)} כניסות · ${fmt(c.recipes)} מתכונים`,
                  }))}
                />
              </Card>

              <Card title="המצרכים הכי נפוצים" note="בכמה מתכונים מופיע כל מצרך">
                <RankList
                  empty="אין מצרכים."
                  rows={(data.ingredients || []).map(i => ({ key: i.name, name: i.name, value: i.recipes, valueText: `${fmt(i.recipes)} מתכונים` }))}
                />
              </Card>

              <Card title="הכי מהירים" note="זמן כולל">
                <PlainList rows={(times.quickest || []).map(r => ({ key: r.id, name: recipeLink(r), value: minutes(r.minutes) }))} />
              </Card>

              <Card title="הכי ארוכים" note={`זמן כולל · בממוצע ${minutes(times.average)} למתכון`}>
                <PlainList rows={(times.longest || []).map(r => ({ key: r.id, name: recipeLink(r), value: minutes(r.minutes) }))} />
              </Card>

              <Card wide title="איך הספר גדל" note="מתכונים חדשים שנוספו">
                <div className={styles.ranges} role="group" aria-label="חלוקה">
                  {GROWTH_STEPS.map(s => (
                    <button
                      key={s.id}
                      className={`${styles.range} ${styles.rangeSmall} ${growthStep === s.id ? styles.rangeActive : ''}`}
                      aria-pressed={growthStep === s.id}
                      onClick={() => setGrowthStep(s.id)}
                    >{s.label}</button>
                  ))}
                </div>
                <BarChart
                  caption="מתכונים חדשים"
                  unit="מתכונים חדשים"
                  items={growth}
                  showLabel={(i, idx) => (growth.length - 1 - idx) % growthLabelStep === 0}
                />
              </Card>
            </div>
          </Section>

          {/* 3. How the site is used */}
          <Section title="איך משתמשים באתר">
            <div className={styles.grid}>
              <Card title="מה מחפשים" note={inPeriod}>
                <RankList
                  empty="אין חיפושים בתקופה הזו."
                  rows={(data.top_searches || []).map(s => ({ key: s.term, name: s.term, value: s.n }))}
                />
              </Card>

              <Card title="התפריט השבועי">
                <div className={styles.miniTiles}>
                  <div><strong>{fmt(menus.this_week)}</strong><span>תפריטים השבוע</span></div>
                  <div><strong>{fmt(menus.total)}</strong><span>תפריטים מאז ומעולם</span></div>
                  <div><strong>{fmt(menus.redrawn)}</strong><span>הוגרלו מחדש {inPeriod}</span></div>
                  <div><strong>{fmt(menus.swaps)}</strong><span>מנות שהוחלפו {inPeriod}</span></div>
                </div>
                <h4 className={styles.subTitle}>הוחלפו הכי הרבה</h4>
                <RankList
                  empty="עוד לא החליפו מנות בתקופה הזו."
                  rows={(menus.top_swapped || []).map(r => ({ key: r.id, name: recipeLink(r), value: r.n }))}
                />
              </Card>

              <Card title="שיתופים בוואטסאפ" note={`כמה פעמים נפתח קישור ששותף · ${inPeriod}`}>
                <RankList
                  empty="עוד לא שותפו מתכונים בתקופה הזו."
                  rows={(data.top_shared || []).map(r => ({
                    key: r.id, name: recipeLink(r), value: r.opens || r.shares,
                    valueText: `${fmt(r.opens)} נפתחו · ${fmt(r.shares)} שיתופים`,
                  }))}
                />
              </Card>
            </div>
          </Section>

          {/* 4. Visits */}
          <Section title="כניסות לאתר">
            <div className={`${styles.tiles} ${styles.tilesFive}`}>
              <StatTile label="כניסות לדפים" value={fmt(t.views)} note={days !== 1 ? `היום: ${fmt(t.today_views)}` : null} />
              <StatTile label="מבקרים שונים" value={fmt(t.visitors)} note={`${fmt(t.new_visitors)} חדשים · ${fmt(t.returning_visitors)} חוזרים`} />
              <StatTile label="פתיחות מתכונים" value={fmt(t.recipe_views)} note={`${fmt(t.recipes_opened)} מתוך ${fmt(t.recipes_total)} מתכונים`} />
              <StatTile label="מהנייד" value={`${pct(t.mobile_views, t.views)}%`} note={`${fmt(t.mobile_views)} כניסות`} />
              <StatTile label="מחוברים" value={`${pct(t.logged_in_views, t.views)}%`} note="מהכניסות היו של בני משפחה מחוברים" />
            </div>

            <div className={styles.grid}>
              <Card title="באילו שעות נכנסים">
                <BarChart
                  caption="כניסות לפי שעה"
                  items={(data.by_hour || []).map((v, h) => ({ key: h, label: String(h), title: `${String(h).padStart(2, '0')}:00–${String(h).padStart(2, '0')}:59`, value: v }))}
                  showLabel={(i) => i.key % 3 === 0}
                />
              </Card>

              <Card title="באילו ימים בשבוע">
                <BarChart
                  caption="כניסות לפי יום בשבוע"
                  dir="rtl"
                  items={(data.by_weekday || []).map((v, d) => ({ key: d, label: WEEKDAYS_SHORT[d], title: `יום ${WEEKDAYS[d]}`, value: v }))}
                />
              </Card>

              {byDay.length > 1 && (
                <Card wide title="כניסות לפי תאריך">
                  <BarChart
                    caption="כניסות לפי תאריך"
                    items={byDay.map(d => ({ key: d.day, label: shortDate(d.day), title: `${shortDate(d.day)} · ${fmt(d.visitors)} מבקרים`, value: d.views }))}
                    showLabel={(i, idx) => (byDay.length - 1 - idx) % dayStep === 0}
                  />
                </Card>
              )}
            </div>
          </Section>

          <p className={styles.footnote}>
            מוצגים נתונים מ-{shortDate(data.since)}. כל דפדפן נספר כמבקר אחד (בלי שמות או כתובות). הכניסות של המנהל/ת לא נספרות.
            "בישלו" נספר כשמסמנים מצרך או שלב במתכון; "נפתחו מוואטסאפ" נספר לקישורים מכפתור השיתוף.
          </p>
        </>
      )}
    </div>
  );
}
