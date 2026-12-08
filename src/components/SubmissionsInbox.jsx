import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import AddRecipe from './AddRecipe';
import './QuickSubmit.css';

const ADMIN_EMAIL = 'miriam995@gmail.com';
const BUCKET = 'recipe-submissions';

const formatDate = (iso) => {
  try { return new Date(iso).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }); }
  catch { return ''; }
};

// Admin-only inbox for recipes sent through the quick submit page (#/send).
export default function SubmissionsInbox({ user, displayName, userLoading }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showDone, setShowDone] = useState(false);
  const [copied, setCopied] = useState(false);
  const isAdmin = user?.email === ADMIN_EMAIL;

  const load = useCallback(async () => {
    if (!supabase || !isAdmin) return;
    setLoading(true);
    const { data, error: err } = await supabase
      .from('recipe_submissions')
      .select('*')
      .order('created_at', { ascending: false });
    if (err) {
      setError(err.message);
      setLoading(false);
      return;
    }
    const allPaths = data.flatMap(s => s.image_paths || []);
    let urlMap = {};
    if (allPaths.length) {
      const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrls(allPaths, 60 * 60);
      (signed || []).forEach(s => { if (s.signedUrl) urlMap[s.path] = s.signedUrl; });
    }
    setItems(data.map(s => ({ ...s, imageUrls: (s.image_paths || []).map(p => urlMap[p]).filter(Boolean) })));
    setLoading(false);
  }, [isAdmin]);

  useEffect(() => { load(); }, [load]);

  const setStatus = async (s, status, recipeId = null) => {
    const patch = { status };
    if (recipeId) patch.recipe_id = recipeId;
    const { error: err } = await supabase.from('recipe_submissions').update(patch).eq('id', s.id);
    if (err) { alert('שגיאה בעדכון: ' + err.message); return; }
    setItems(prev => prev.map(x => x.id === s.id ? { ...x, ...patch } : x));
  };

  const remove = async (s) => {
    if (!window.confirm(`למחוק את ההגשה של ${s.sender_name}?`)) return;
    if (s.image_paths?.length) await supabase.storage.from(BUCKET).remove(s.image_paths);
    const { error: err } = await supabase.from('recipe_submissions').delete().eq('id', s.id);
    if (err) { alert('שגיאה במחיקה: ' + err.message); return; }
    setItems(prev => prev.filter(x => x.id !== s.id));
  };

  const onRecipeCreated = async (s, recipe) => {
    // Show the sender as the uploader instead of the admin account.
    if (recipe?.id) {
      await supabase.from('recipes').update({ uploader_name: s.sender_name }).eq('id', recipe.id);
    }
    await setStatus(s, 'done', recipe?.id || null);
  };

  const sendLink = `${window.location.origin}${import.meta.env.BASE_URL}#/send`;
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(sendLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('העתיקו את הקישור:', sendLink);
    }
  };

  if (userLoading) return <div className="inbox">טוען...</div>;
  if (!isAdmin) return <div className="inbox"><p>הדף הזה זמין רק למנהלת האתר.</p><Link to="/">חזרה</Link></div>;

  const visible = items.filter(s => showDone || s.status !== 'done');
  const newCount = items.filter(s => s.status !== 'done').length;

  return (
    <div className="inbox">
      <h1>מתכונים שנשלחו ({newCount} חדשים)</h1>
      <p>
        קישור לשליחה מהירה (בלי התחברות) לשלוח למשפחה:{' '}
        <code style={{ direction: 'ltr', unicodeBidi: 'embed' }}>{sendLink}</code>{' '}
        <button onClick={copyLink}>{copied ? 'הועתק ✓' : 'העתקה'}</button>
      </p>
      <label style={{ display: 'block', margin: '8px 0 16px' }}>
        <input type="checkbox" checked={showDone} onChange={e => setShowDone(e.target.checked)} /> להציג גם הגשות שטופלו
      </label>

      {error && <div className="qs-error">{error}</div>}
      {loading ? <p>טוען...</p> : visible.length === 0 ? <p>אין הגשות חדשות 🎉</p> : visible.map(s => (
        <div key={s.id} className={`inbox-item${s.status === 'done' ? ' done' : ''}`}>
          <div className="inbox-meta">מאת <strong>{s.sender_name}</strong> · {formatDate(s.created_at)}</div>
          {s.title && <h3 style={{ margin: '4px 0' }}>{s.title}</h3>}
          {s.body && <div className="inbox-body">{s.body}</div>}
          {s.imageUrls.length > 0 && (
            <div className="inbox-photos">
              {s.imageUrls.map((u, i) => (
                <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt={`תמונה ${i + 1}`} /></a>
              ))}
            </div>
          )}
          <div className="inbox-actions">
            {s.status !== 'done' && (
              <AddRecipe
                user={user}
                displayName={displayName}
                userLoading={userLoading}
                buttonLabel="יצירת מתכון מההגשה"
                initialTitle={s.title}
                initialSource={s.sender_name}
                initialImportText={s.body}
                onRecipeAdded={(recipe) => onRecipeCreated(s, recipe)}
              />
            )}
            {s.recipe_id && <Link to={`/recipe/${s.recipe_id}`}>למתכון שנוצר</Link>}
            {s.status === 'done'
              ? <button onClick={() => setStatus(s, 'new')}>החזרה לחדשים</button>
              : <button onClick={() => setStatus(s, 'done')}>סימון כטופל</button>}
            <button onClick={() => remove(s)} style={{ color: 'var(--danger)' }}>מחיקה</button>
          </div>
        </div>
      ))}
    </div>
  );
}
