import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { getFamilyKey } from '../lib/familySubmit';
import { isAdminUser } from '../lib/config';
import { displayTitle } from '../lib/emojiUtils';
import {
  DAY_NAMES, currentWeekStart, dayDate, poolFor, randomMenu, randomForSlot, slotKey, slotKind,
} from '../lib/meals';
import styles from './WeeklyMenu.module.css';

const HIDE_STORAGE = 'weeklyMenu.hidden';
const DEVICE_STORAGE = 'weeklyMenu.deviceId';

// Family-link visitors (not logged in) get a menu per device, identified by a random id kept here.
function getDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_STORAGE);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(DEVICE_STORAGE, id);
    }
    return id;
  } catch {
    return null;
  }
}
const KIND_LABEL = { lunch: 'צהריים', dinner: 'ערב', dessert: 'קינוח השבוע', bread: 'לחם השבוע' };
const KIND_ICON = { lunch: '☀️', dinner: '🌙', dessert: '🍰', bread: '🍞' };

const shortDate = (d) => `${d.getDate()}.${d.getMonth() + 1}`;

// A personal weekly menu on the home page. Logged-in family members each have their own menu
// (the same on all their devices); family-link visitors have one per device.
export default function WeeklyMenu({ recipes, recipesLoading, user }) {
  const familyKey = getFamilyKey();
  const deviceId = getDeviceId();
  const allowed = Boolean(supabase && (user || familyKey));
  const weekStart = currentWeekStart();

  const [menu, setMenu] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState('');      // slot key whose picker is open
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(HIDE_STORAGE) === '1'; } catch { return false; }
  });

  const byId = useMemo(() => {
    const m = {};
    (recipes || []).forEach(r => { m[r.id] = r; });
    return m;
  }, [recipes]);

  useEffect(() => {
    if (!allowed || recipesLoading) return;
    let cancelled = false;
    (async () => {
      const { data, error: err } = await supabase.rpc('get_weekly_menu', {
        p_key: familyKey,
        p_device: deviceId,
        p_week_start: weekStart,
        // A new week gets a random menu; never store an empty one if the recipes failed to load.
        p_initial: recipes && recipes.length ? randomMenu(recipes) : null,
      });
      if (cancelled) return;
      if (err) {
        console.warn('[WeeklyMenu] load failed:', err.message || err);
        setError(err.message || 'error');
        return;
      }
      setMenu(data || {});
    })();
    return () => { cancelled = true; };
    // recipes come from the same load as recipesLoading; reload only when that finishes or the user changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed, recipesLoading, weekStart, user?.id]);

  if (!allowed) return null;
  if (error) {
    // Only the admin needs to know why the menu is missing (usually: 08_weekly_menu.sql was not run yet).
    return isAdminUser(user)
      ? <div className={styles.adminNote}>התפריט השבועי לא נטען: {error}. האם הורץ הקובץ supabase/setup/08_weekly_menu.sql?</div>
      : null;
  }
  if (!menu) return null;

  const save = async (changes, replace = false) => {
    const previous = menu;
    setMenu(replace ? changes : { ...menu, ...changes });
    setEditing('');
    const { data, error: err } = await supabase.rpc('set_weekly_menu', {
      p_key: familyKey,
      p_device: deviceId,
      p_week_start: weekStart,
      p_changes: changes,
      p_replace: replace,
    });
    if (err) {
      console.error('[WeeklyMenu] save failed:', err);
      setMenu(previous);
      alert('שמירת התפריט נכשלה');
      return;
    }
    if (data) setMenu(data);
  };

  const toggleHidden = () => {
    const next = !hidden;
    setHidden(next);
    try { localStorage.setItem(HIDE_STORAGE, next ? '1' : '0'); } catch { /* ignore */ }
  };

  const newMenu = () => {
    if (!window.confirm('להגריל תפריט חדש לכל השבוע? התפריט הנוכחי שלך יוחלף.')) return;
    save(randomMenu(recipes), true);
  };

  const today = new Date().getDay();
  const end = dayDate(weekStart, 6);

  const renderSlot = (key, label) => {
    const kind = slotKind(key);
    const recipe = byId[menu[key]];
    const pool = poolFor(kind, recipes);
    return (
      <div className={styles.slot} key={key}>
        <span className={styles.slotLabel}>{label ?? `${KIND_ICON[kind]} ${KIND_LABEL[kind]}`}</span>
        {editing === key ? (
          <select
            className={styles.picker}
            autoFocus
            value={recipe ? recipe.id : ''}
            onChange={e => save({ [key]: e.target.value || null })}
            onBlur={() => setEditing('')}
          >
            <option value="">— בלי —</option>
            {pool.map(r => <option key={r.id} value={r.id}>{displayTitle(r.title, r.image)}</option>)}
          </select>
        ) : recipe ? (
          <Link to={`/recipe/${recipe.id}`} className={styles.recipeLink}>{displayTitle(recipe.title, recipe.image)}</Link>
        ) : (
          <span className={styles.empty}>{pool.length ? '—' : 'אין מתכונים מתאימים'}</span>
        )}
        {pool.length > 0 && editing !== key && (
          <span className={styles.slotActions}>
            <button type="button" title="לבחור מתכון אחר" aria-label="לבחור מתכון אחר" onClick={() => setEditing(key)}>✏️</button>
            {pool.length > 1 && (
              <button type="button" title="הגרלה" aria-label="להגריל מתכון אחר" onClick={() => save({ [key]: randomForSlot(key, menu, recipes) })}>🎲</button>
            )}
          </span>
        )}
      </div>
    );
  };

  return (
    <section className={styles.weeklyMenu} aria-label="התפריט השבועי">
      <div className={styles.header}>
        <h2 className={styles.title}>🗓️ התפריט השבועי שלי <span className={styles.dates}>{shortDate(dayDate(weekStart, 0))}–{shortDate(end)}</span></h2>
        <div className={styles.headerActions}>
          {!hidden && <button type="button" onClick={newMenu}>🎲 תפריט חדש</button>}
          <button type="button" onClick={toggleHidden}>{hidden ? 'להציג' : 'להסתיר'}</button>
        </div>
      </div>

      {!hidden && (
        <>
          <div className={styles.days}>
            {DAY_NAMES.map((name, day) => (
              <div key={day} className={`${styles.day} ${day === today ? styles.today : ''}`}>
                <div className={styles.dayName}>{name} <span className={styles.dates}>{shortDate(dayDate(weekStart, day))}</span></div>
                {renderSlot(slotKey(day, 'lunch'))}
                {renderSlot(slotKey(day, 'dinner'))}
              </div>
            ))}
          </div>
          <div className={styles.extras}>
            {renderSlot('dessert')}
            {renderSlot('bread')}
          </div>
        </>
      )}
    </section>
  );
}
