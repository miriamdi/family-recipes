import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { isAdminUser } from '../lib/config';
import { displayTitle } from '../lib/emojiUtils';
import styles from './SiteStats.module.css';

// Admin-only analytics (#/stats). Numbers come from get_site_analytics() in 09_analytics.sql
// and reload every minute while the page is open, and whenever the tab comes back into view.

const REFRESH_MS = 60 * 1000;
const RANGES = [
  { days: 1, label: 'היום' },
  { days: 7, label: '7 ימים' },
  { days: 30, label: '30 יום' },
  { days: 90, label: '90 יום' },
  { days: null, label: 'הכל' },
];
const WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const WEEKDAYS_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const PAGE_NAMES = { '/': 'דף הבית', '/send': 'שליחת מתכון', '/inbox': 'תיבת הגשות' };

const TZ = (() => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
})();

const fmt = (n) => Number(n || 0).toLocaleString('he-IL');
const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);
const shortDate = (iso) => {
  const [, m, d] = String(iso).split('-');
  return `${Number(d)}.${Number(m)}`;
};
const timeAgo = (iso) => {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'עכשיו';
  const m = Math.round(s / 60);
  if (m < 60) return `לפני ${m} דק׳`;
  const h = Math.round(m / 60);
  if (h < 24) return `לפני ${h} שע׳`;
  return new Date(iso).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' });
};

function StatTile({ label, value, note }) {
  return (
    <div className={styles.tile}>
      <div className={styles.tileLabel}>{label}</div>
      <div className={styles.tileValue}>{value}</div>
      {note && <div className={styles.tileNote}>{note}</div>}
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

// Ranked list with a thin horizontal bar per row.
function RankList({ rows, empty }) {
  if (!rows.length) return <p className={styles.muted}>{empty}</p>;
  const max = Math.max(1, ...rows.map(r => r.value));
  return (
    <ol className={styles.rank}>
      {rows.map((r, idx) => (
        <li key={r.key} className={styles.rankRow}>
          <span className={styles.rankNum}>{idx + 1}</span>
          <div className={styles.rankBody}>
            <div className={styles.rankText}>
              <span className={styles.rankName}>{r.name}</span>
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

export default function SiteStats({ user, userLoading }) {
  const isAdmin = isAdminUser(user);
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState(null);
  const [, setTick] = useState(0);

  const load = useCallback(async () => {
    if (!supabase || !isAdmin) return;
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
  }, [days, isAdmin]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
    const onVisible = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  // Keeps the "updated … ago" text current.
  useEffect(() => {
    const t = setInterval(() => setTick(x => x + 1), 15 * 1000);
    return () => clearInterval(t);
  }, []);

  if (userLoading) return <div className={styles.page}><p className={styles.muted}>טוען…</p></div>;
  if (!isAdmin) {
    return (
      <div className={styles.page}>
        <p>הדף הזה זמין רק למנהל/ת האתר.</p>
        <Link to="/">← חזרה למתכונים</Link>
      </div>
    );
  }

  const t = data?.totals || {};
  const byDay = data?.by_day || [];
  const dayStep = Math.max(1, Math.ceil(byDay.length / 7));

  return (
    <div className={styles.page}>
      <Link to="/" className={styles.back}>← חזרה למתכונים</Link>
      <h1 className={styles.title}>📊 סטטיסטיקות האתר</h1>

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
          {updatedAt ? `עודכן ${timeAgo(updatedAt)} · מתעדכן אוטומטית כל דקה` : ''}
          <button className={styles.refresh} onClick={load} aria-label="רענון">↻</button>
        </div>
      </div>

      {error && <div className={styles.error}>{error}</div>}

      {data && (
        <>
          <section className={styles.tiles}>
            <StatTile label="כניסות לדפים" value={fmt(t.views)} note={days !== 1 ? `היום: ${fmt(t.today_views)}` : null} />
            <StatTile label="מבקרים שונים" value={fmt(t.visitors)} note={`${fmt(t.new_visitors)} חדשים`} />
            <StatTile label="פתיחות מתכונים" value={fmt(t.recipe_views)} note={`${fmt(t.recipes_opened)} מתוך ${fmt(t.recipes_total)} מתכונים נפתחו`} />
            <StatTile label="חיפושים" value={fmt(t.searches)} />
            <StatTile label="מהנייד" value={`${pct(t.mobile_views, t.views)}%`} note={`${fmt(t.mobile_views)} כניסות`} />
            <StatTile label="מחוברים" value={`${pct(t.logged_in_views, t.views)}%`} note="מהכניסות היו של בני משפחה מחוברים" />
          </section>

          <div className={styles.grid}>
            <section className={styles.card}>
              <h2 className={styles.cardTitle}>באילו שעות נכנסים</h2>
              <BarChart
                caption="כניסות לפי שעה"
                items={(data.by_hour || []).map((v, h) => ({ key: h, label: String(h), title: `${String(h).padStart(2, '0')}:00–${String(h).padStart(2, '0')}:59`, value: v }))}
                showLabel={(i) => i.key % 3 === 0}
              />
            </section>

            <section className={styles.card}>
              <h2 className={styles.cardTitle}>באילו ימים בשבוע</h2>
              <BarChart
                caption="כניסות לפי יום בשבוע"
                dir="rtl"
                items={(data.by_weekday || []).map((v, d) => ({ key: d, label: WEEKDAYS_SHORT[d], title: `יום ${WEEKDAYS[d]}`, value: v }))}
              />
            </section>
          </div>

          {byDay.length > 1 && (
            <section className={styles.card}>
              <h2 className={styles.cardTitle}>כניסות לפי יום</h2>
              <BarChart
                caption="כניסות לפי תאריך"
                items={byDay.map(d => ({ key: d.day, label: shortDate(d.day), title: `${shortDate(d.day)} · ${fmt(d.visitors)} מבקרים`, value: d.views }))}
                showLabel={(i, idx) => (byDay.length - 1 - idx) % dayStep === 0}
              />
            </section>
          )}

          <div className={styles.grid}>
            <section className={styles.card}>
              <h2 className={styles.cardTitle}>🏆 המתכונים הכי נצפים</h2>
              <RankList
                empty="עוד לא נפתחו מתכונים בתקופה הזו."
                rows={(data.top_recipes || []).map(r => ({
                  key: r.id,
                  name: <Link to={`/recipe/${r.id}`}>{displayTitle(r.title)}</Link>,
                  value: r.views,
                  valueText: `${fmt(r.views)} · ${fmt(r.visitors)} אנשים`,
                }))}
              />
            </section>

            <section className={styles.card}>
              <h2 className={styles.cardTitle}>🔎 מה מחפשים</h2>
              <RankList
                empty="אין חיפושים בתקופה הזו."
                rows={(data.top_searches || []).map(s => ({ key: s.term, name: s.term, value: s.n }))}
              />
            </section>

            <section className={styles.card}>
              <h2 className={styles.cardTitle}>👍 הכי הרבה לייקים (מאז ומעולם)</h2>
              <RankList
                empty="אין לייקים עדיין."
                rows={(data.top_liked || []).map(r => ({
                  key: r.id,
                  name: <Link to={`/recipe/${r.id}`}>{displayTitle(r.title)}</Link>,
                  value: r.likes,
                }))}
              />
            </section>

            <section className={styles.card}>
              <h2 className={styles.cardTitle}>🕒 פעילות אחרונה</h2>
              {(data.recent || []).length === 0
                ? <p className={styles.muted}>אין פעילות בתקופה הזו.</p>
                : (
                  <ul className={styles.recent}>
                    {data.recent.map((e, idx) => (
                      <li key={idx}>
                        <span className={styles.recentWhen}>{timeAgo(e.at)}</span>
                        <span>
                          {e.kind === 'search'
                            ? <>חיפוש: <strong>{e.term}</strong></>
                            : e.title
                              ? <>פתיחת <strong>{displayTitle(e.title)}</strong></>
                              : PAGE_NAMES[e.path] || e.path}
                        </span>
                        <span className={styles.recentMeta}>{e.device === 'mobile' ? '📱' : '💻'}{e.logged_in ? ' · מחובר/ת' : ''}</span>
                      </li>
                    ))}
                  </ul>
                )}
            </section>
          </div>

          <p className={styles.footnote}>
            הנתונים נאספים מאז {shortDate(data.since)}. כל דפדפן נספר כמבקר אחד (בלי שמות או כתובות). הכניסות של המנהל/ת לא נספרות.
          </p>
        </>
      )}
    </div>
  );
}
