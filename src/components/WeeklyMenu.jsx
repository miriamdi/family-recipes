import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { getFamilyKey } from '../lib/familySubmit';
import { isAdminUser } from '../lib/config';
import { displayTitle } from '../lib/emojiUtils';
import {
  DAY_NAMES, LEFTOVERS, additionsKey, currentWeekStart, dayDate, poolFor, randomMenu, randomForSlot, slotKey, slotKind,
} from '../lib/meals';
import styles from './WeeklyMenu.module.css';
import Icon from './Icon';
import { logMenuRedraw, logMenuSwap } from '../lib/analytics';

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
const KIND_ICON = { lunch: 'sun', dinner: 'moon', dessert: 'cake', bread: 'bread' };
const KIND_TINT = { lunch: 'tint-sun', dinner: 'tint-sun', dessert: 'tint-pink', bread: 'tint-brown' };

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
  const [editing, setEditing] = useState('');      // slot key whose recipe picker is open
  const [adding, setAdding] = useState('');        // slot key whose "add a dish" picker is open
  const [hidden, setHidden] = useState(true);      // closed until the user opens it

  const byId = useMemo(() => {
    const m = {};
    (recipes || []).forEach(r => { m[r.id] = r; });
    return m;
  }, [recipes]);

  useEffect(() => {
    // Load (and for a new week, create) the menu only once someone opens it.
    if (!allowed || recipesLoading || hidden) return;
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
  }, [allowed, recipesLoading, hidden, weekStart, user?.id]);

  // Defined before the early returns below: the closed state's button needs it.
  const toggleHidden = () => setHidden(h => !h);

  if (!allowed) return null;
  if (hidden) {
    return (
      <button type="button" className={styles.openButton} onClick={toggleHidden} aria-expanded="false">
        <Icon name="calendar" />
        <span className={styles.openText}>
          <span className={styles.openTitle}>התפריט השבועי שלי</span>
          <span className={styles.openHint}>לחצו לפתיחה: צהריים וערב לכל יום</span>
        </span>
        <span className={styles.openChevron} aria-hidden="true" />
      </button>
    );
  }
  if (error) {
    // Only the admin needs to know why the menu is missing (usually: 08_weekly_menu.sql was not run yet).
    return isAdminUser(user)
      ? <div className={styles.adminNote}>התפריט השבועי לא נטען: {error}. האם הורץ הקובץ supabase/setup/08_weekly_menu.sql?</div>
      : null;
  }
  if (!menu) return <section className={styles.weeklyMenu}>טוען את התפריט…</section>;

  const save = async (changes, replace = false) => {
    const previous = menu;
    // Stats: which recipes people take out of their menu (single meal slots only, not added dishes).
    if (!replace) {
      Object.entries(changes).forEach(([key, value]) => {
        const old = previous[key];
        if (typeof old === 'string' && old !== value && byId[old]) logMenuSwap(old);
      });
    }
    setMenu(replace ? changes : { ...menu, ...changes });
    setEditing('');
    setAdding('');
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

  const newMenu = () => {
    if (!window.confirm('להגריל תפריט חדש לכל השבוע? התפריט הנוכחי שלך יוחלף.')) return;
    logMenuRedraw();
    save(randomMenu(recipes), true);
  };

  const today = new Date().getDay();
  const end = dayDate(weekStart, 6);

  const recipeLink = (r) => (
    <Link to={`/recipe/${r.id}`} className={styles.recipeLink}>{displayTitle(r.title, r.image)}</Link>
  );

  const renderSlot = (key) => {
    const kind = slotKind(key);
    const isMeal = kind === 'lunch' || kind === 'dinner';
    const value = menu[key];
    const recipe = byId[value];
    const pool = poolFor(kind, recipes);
    const addKey = additionsKey(key);
    const extras = isMeal && Array.isArray(menu[addKey]) ? menu[addKey] : [];
    const additionPool = isMeal ? poolFor('addition', recipes) : [];

    return (
      <div className={styles.slot} key={key}>
        <div className={styles.slotHead}>
          <span className={styles.slotLabel}><Icon name={KIND_ICON[kind]} className={KIND_TINT[kind]} /> {KIND_LABEL[kind]}</span>
          <span className={styles.slotActions}>
            {(pool.length > 0 || isMeal) && (
              <button type="button" title="לבחור מתכון אחר" aria-label="לבחור מתכון אחר" onClick={() => setEditing(editing === key ? '' : key)}><Icon name="pencil" /></button>
            )}
            {pool.length > 1 && (
              <button type="button" title="הגרלה" aria-label="להגריל מתכון אחר" onClick={() => save({ [key]: randomForSlot(key, menu, recipes) })}><Icon name="dice" /></button>
            )}
          </span>
        </div>

        {editing === key ? (
          <select
            className={styles.picker}
            autoFocus
            value={value || ''}
            onChange={e => save({ [key]: e.target.value || null })}
            onBlur={() => setEditing('')}
          >
            <option value="">— בלי —</option>
            {isMeal && <option value={LEFTOVERS}>שאריות</option>}
            {pool.map(r => <option key={r.id} value={r.id}>{displayTitle(r.title, r.image)}</option>)}
          </select>
        ) : value === LEFTOVERS ? (
          <span className={styles.leftovers}><Icon name="pot" className="tint-brown" /> שאריות</span>
        ) : recipe ? (
          recipeLink(recipe)
        ) : (
          <span className={styles.empty}>{pool.length ? '—' : 'אין מתכונים מתאימים'}</span>
        )}

        {extras.map((id, i) => byId[id] && (
          <div className={styles.extra} key={`${id}-${i}`}>
            <span aria-hidden="true">+</span>
            {recipeLink(byId[id])}
            <button type="button" className={styles.removeExtra} title="להסיר" aria-label="להסיר מנה"
              onClick={() => save({ [addKey]: extras.filter((_, j) => j !== i) })}>×</button>
          </div>
        ))}

        {isMeal && additionPool.length > 0 && adding !== key && (
          <button type="button" className={styles.addButton} title="להוסיף מנה" aria-label="להוסיף מנה" onClick={() => setAdding(key)}><Icon name="plus" /></button>
        )}

        {adding === key && (
          <select
            className={styles.picker}
            autoFocus
            value=""
            onChange={e => e.target.value && save({ [addKey]: [...extras, e.target.value] })}
            onBlur={() => setAdding('')}
          >
            <option value="">+ מנה נוספת…</option>
            {additionPool.map(r => <option key={r.id} value={r.id}>{displayTitle(r.title, r.image)}</option>)}
          </select>
        )}
      </div>
    );
  };

  return (
    <section className={styles.weeklyMenu} aria-label="התפריט השבועי">
      <div className={styles.header}>
        <h2 className={styles.title}><Icon name="calendar" /> התפריט השבועי שלי <span className={styles.dates}>{shortDate(dayDate(weekStart, 0))}–{shortDate(end)}</span></h2>
        <div className={styles.headerActions}>
          {!hidden && <button type="button" onClick={newMenu}><Icon name="dice" /> תפריט חדש</button>}
          <button type="button" onClick={toggleHidden}>להסתיר</button>
        </div>
      </div>

      {!hidden && (
        <div className={styles.board}>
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
        </div>
      )}
      {!hidden && (
        <button type="button" className={styles.bottomHide} onClick={toggleHidden}>להסתיר</button>
      )}
    </section>
  );
}
