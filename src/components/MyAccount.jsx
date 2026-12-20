import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { displayTitle } from '../lib/emojiUtils';
import Icon from './Icon';
import styles from './MyAccount.module.css';

// "החשבון שלי" (#/me): the logged-in person's name (editable), the recipes they added
// (recipes approved from the inbox for someone else are listed apart, under that person's name),
// the recipes they edited (recipe_edits, 11_recipe_edits.sql) and the photos they uploaded.

const formatDate = (iso) => {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: 'numeric' });
  } catch {
    return '';
  }
};

function RecipeRows({ items, dateLabel, empty }) {
  if (!items.length) return <p className={styles.empty}>{empty}</p>;
  return (
    <ul className={styles.list}>
      {items.map(r => (
        <li key={r.id}>
          <Link to={`/recipe/${r.id}`} className={styles.row}>
            <span className={styles.rowTitle}>{displayTitle(r.title) || 'מתכון'}</span>
            <span className={styles.rowDate}>{dateLabel} {formatDate(r.date)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function PhotoGrid({ photos, showBy = false }) {
  return (
    <div className={styles.photos}>
      {photos.map(p => {
        const caption = displayTitle(p.title) + (showBy && p.by ? ` · מאת ${p.by}` : '');
        return (
          <Link key={p.id} to={`/recipe/${p.recipe_id}`} className={styles.photo} title={caption}>
            <img src={p.image_url} alt={displayTitle(p.title) || 'תמונה'} loading="lazy" />
            <span className={styles.photoCaption}>{caption}</span>
          </Link>
        );
      })}
    </div>
  );
}

export default function MyAccount({ user, displayName, setDisplayName, userLoading }) {
  const [draft, setDraft] = useState(null);         // null until the person types
  const name = draft ?? displayName ?? '';
  const [nameState, setNameState] = useState('');   // '', 'saving', 'saved', 'error'
  const [added, setAdded] = useState([]);
  const [forOthers, setForOthers] = useState([]);   // approved from the inbox: uploader_name is someone else
  const [edited, setEdited] = useState([]);
  const [photos, setPhotos] = useState([]);
  const [photosForOthers, setPhotosForOthers] = useState([]);   // approved from the inbox
  const [loading, setLoading] = useState(true);
  const [editsMissing, setEditsMissing] = useState(false);

  useEffect(() => {
    if (!user?.id || !supabase) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      const [addedRes, editsRes, photosRes] = await Promise.all([
        supabase.from('recipes').select('id, title, created_at, uploader_name').eq('user_id', user.id).order('created_at', { ascending: false }),
        supabase.from('recipe_edits').select('recipe_id, edited_at').eq('user_id', user.id).order('edited_at', { ascending: false }).limit(500),
        supabase.from('recipe_images').select('id, recipe_id, image_url, created_at, uploaded_by_user_name').eq('uploaded_by_user_id', user.id).order('created_at', { ascending: false }),
      ]);
      if (cancelled) return;

      const mine = [];
      const others = [];
      const myName = (displayName || '').trim();
      (addedRes.data || []).forEach(r => {
        const by = (r.uploader_name || '').trim();
        const row = { id: r.id, title: r.title, date: r.created_at, by };
        (by && by !== myName ? others : mine).push(row);
      });
      setAdded(mine);
      setForOthers(others);

      // Latest edit per recipe, then the titles of those recipes
      if (editsRes.error) {
        console.warn('recipe_edits not available (run supabase/setup/11_recipe_edits.sql):', editsRes.error.message);
        setEditsMissing(true);
      }
      const lastEdit = new Map();
      (editsRes.data || []).forEach(e => { if (!lastEdit.has(e.recipe_id)) lastEdit.set(e.recipe_id, e.edited_at); });

      const photoRows = photosRes.data || [];
      const needTitles = [...new Set([...lastEdit.keys(), ...photoRows.map(p => p.recipe_id)])];
      const titles = new Map((addedRes.data || []).map(r => [r.id, r.title]));
      const missing = needTitles.filter(id => !titles.has(id));
      if (missing.length) {
        const { data } = await supabase.from('recipes').select('id, title').in('id', missing);
        (data || []).forEach(r => titles.set(r.id, r.title));
      }
      if (cancelled) return;

      setEdited([...lastEdit.entries()]
        .filter(([id]) => titles.has(id))
        .map(([id, date]) => ({ id, title: titles.get(id), date })));
      const withTitles = photoRows.map(p => ({ ...p, title: titles.get(p.recipe_id) || '', by: (p.uploaded_by_user_name || '').trim() }));
      const byOther = (p) => p.by && p.by !== myName;
      setPhotos(withTitles.filter(p => !byOther(p)));
      setPhotosForOthers(withTitles.filter(byOther));
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [user?.id, displayName]);

  const navigate = useNavigate();
  const logout = async () => {
    await supabase.auth.signOut();
    navigate('/');
  };

  const saveName = async (e) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean || clean === displayName) return;
    setNameState('saving');
    const { error } = await supabase.from('profiles').upsert(
      { user_id: user.id, display_name: clean },
      { onConflict: 'user_id' }
    );
    if (error) {
      console.error('Failed to update display name', error);
      setNameState('error');
      return;
    }
    setDisplayName?.(clean);
    setDraft(null);
    setNameState('saved');
  };

  if (userLoading) return <div className={styles.page}>טוען...</div>;

  if (!user) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>החשבון שלי</h1>
        <p className={styles.empty}>צריך להתחבר כדי לראות את החשבון. לחצו על "התחברות" למעלה.</p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.titleRow}>
        <h1 className={styles.title}><span aria-hidden="true">👤</span> {displayName || 'החשבון שלי'}</h1>
        <button type="button" className="pill-button pill-button--plain" onClick={logout}>התנתקות</button>
      </div>

      <section className={styles.card}>
        <h2 className={styles.cardTitle}><Icon name="pencil" /> השם שלי באתר</h2>
        <form className={styles.nameForm} onSubmit={saveName}>
          <input
            className={styles.nameInput}
            value={name}
            onChange={(e) => { setDraft(e.target.value); setNameState(''); }}
            maxLength={60}
            placeholder="איך לקרוא לך באתר?"
            aria-label="שם לתצוגה"
          />
          <button
            type="submit"
            className="pill-button pill-button--solid"
            disabled={!name.trim() || name.trim() === displayName || nameState === 'saving'}
          >
            {nameState === 'saving' ? 'שומר...' : 'שמירה'}
          </button>
        </form>
        {nameState === 'saved' && <p className={styles.ok}>השם נשמר</p>}
        {nameState === 'error' && <p className={styles.error}>שמירת השם נכשלה, נסו שוב</p>}
        <p className={styles.note}>מחובר/ת עם {user.email}. השם החדש יופיע על מתכונים ותמונות שתוסיפו מעכשיו.</p>
      </section>

      {loading ? (
        <p className={styles.empty}>טוען את הפעילות שלך...</p>
      ) : (
        <>
          <div className={styles.tiles}>
            <div className={styles.tile}><span className={styles.tileValue}>{added.length}</span> מתכונים שהעליתי</div>
            <div className={styles.tile}><span className={styles.tileValue}>{edited.length}</span> מתכונים שערכתי</div>
            <div className={styles.tile}><span className={styles.tileValue}>{photos.length}</span> תמונות שהעליתי</div>
          </div>

          <section className={styles.card}>
            <h2 className={styles.cardTitle}><Icon name="book" /> מתכונים שהעליתי</h2>
            <RecipeRows items={added} dateLabel="הועלה" empty="עוד לא העלית מתכונים." />
          </section>

          {forOthers.length > 0 && (
            <section className={styles.card}>
              <h2 className={styles.cardTitle}><Icon name="inbox" /> מתכונים שהעליתי בשביל אחרים</h2>
              <p className={styles.note}>מתכונים שאושרו מתיבת ההצעות. באתר הם מופיעים בשם השולח.</p>
              <RecipeRows items={forOthers.map(r => ({ ...r, title: `${displayTitle(r.title)} · מאת ${r.by}` }))} dateLabel="הועלה" empty="" />
            </section>
          )}

          <section className={styles.card}>
            <h2 className={styles.cardTitle}><Icon name="pencil" /> מתכונים שערכתי</h2>
            {editsMissing
              ? <p className={styles.empty}>רשימת העריכות עוד לא פעילה באתר.</p>
              : <RecipeRows items={edited} dateLabel="נערך" empty="עוד אין עריכות. עריכות נרשמות מהיום והלאה." />}
          </section>

          <section className={styles.card}>
            <h2 className={styles.cardTitle}><Icon name="camera" /> תמונות שהעליתי</h2>
            {photos.length ? <PhotoGrid photos={photos} /> : <p className={styles.empty}>עוד לא העלית תמונות.</p>}
          </section>

          {photosForOthers.length > 0 && (
            <section className={styles.card}>
              <h2 className={styles.cardTitle}><Icon name="inbox" /> תמונות שהעליתי בשביל אחרים</h2>
              <p className={styles.note}>תמונות שאושרו מתיבת ההצעות. באתר הן מופיעות בשם השולח.</p>
              <PhotoGrid photos={photosForOthers} showBy />
            </section>
          )}
        </>
      )}
    </div>
  );
}
