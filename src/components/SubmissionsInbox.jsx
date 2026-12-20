import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import AddRecipe from './AddRecipe';
import './QuickSubmit.css';
import { isAdminUser } from '../lib/config';
import BackLink from './BackLink';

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
  const [familyKey, setFamilyKey] = useState(null);
  const [recipeTitles, setRecipeTitles] = useState({});
  const [approvingId, setApprovingId] = useState(null);
  const isAdmin = isAdminUser(user);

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

    const targetIds = Array.from(new Set(data.map(s => s.target_recipe_id).filter(Boolean)));
    if (targetIds.length) {
      const { data: recs } = await supabase.from('recipes').select('id, title').in('id', targetIds);
      setRecipeTitles(Object.fromEntries((recs || []).map(r => [r.id, r.title])));
    }

    const { data: key } = await supabase.rpc('get_family_key');
    setFamilyKey(key || null);
    setLoading(false);
  }, [isAdmin]);

  useEffect(() => { load(); }, [load]);

  const setStatus = async (s, status, recipeId = null) => {
    const patch = { status };
    if (recipeId) patch.recipe_id = recipeId;
    // .select() returns the changed rows: an empty result means the database refused (RLS) without an error.
    const { data, error: err } = await supabase.from('recipe_submissions').update(patch).eq('id', s.id).select('id');
    if (err) { alert('שגיאה בעדכון: ' + err.message); return; }
    if (!data?.length) { alert('העדכון לא נשמר במסד הנתונים (אין הרשאה). נסו להתנתק ולהתחבר מחדש.'); return; }
    setItems(prev => prev.map(x => x.id === s.id ? { ...x, ...patch } : x));
  };

  const remove = async (s) => {
    if (!window.confirm(`למחוק את ההגשה של ${s.sender_name}?`)) return;
    try {
      // Prefer the admin_delete_submission() database function (independent of RLS);
      // fall back to a direct delete if that SQL was not run yet.
      let deleted;
      const { data: n, error: rpcErr } = await supabase.rpc('admin_delete_submission', { p_id: s.id });
      if (rpcErr && (rpcErr.code === 'PGRST202' || /could not find the function/i.test(rpcErr.message || ''))) {
        const { data, error: err } = await supabase.from('recipe_submissions').delete().eq('id', s.id).select('id');
        if (err) throw err;
        deleted = data?.length || 0;
      } else if (rpcErr) {
        throw rpcErr;
      } else {
        deleted = n;
      }
      if (!deleted) {
        alert('המחיקה לא בוצעה במסד הנתונים. נסו להתנתק ולהתחבר מחדש.');
        return;
      }
      if (s.image_paths?.length) {
        const { error: stErr } = await supabase.storage.from(BUCKET).remove(s.image_paths);
        if (stErr) console.warn('Submission deleted, but photos were not removed from storage:', stErr);
      }
    } catch (err) {
      console.error('Delete submission failed:', err);
      alert('שגיאה במחיקה: ' + (err?.message || err));
    } finally {
      load();
    }
  };

  // Photos sent for an existing recipe: copy them into the public recipe gallery.
  const approvePhotos = async (s) => {
    setApprovingId(s.id);
    try {
      for (const [i, path] of (s.image_paths || []).entries()) {
        const { data: blob, error: dlErr } = await supabase.storage.from(BUCKET).download(path);
        if (dlErr) throw dlErr;
        const filename = `recipes/${s.target_recipe_id}-${Date.now()}-${i}.jpg`;
        const { error: upErr } = await supabase.storage.from('recipes-images').upload(filename, blob, { contentType: 'image/jpeg' });
        if (upErr) throw upErr;
        const { data: urlData } = supabase.storage.from('recipes-images').getPublicUrl(filename);
        const { error: insErr } = await supabase.from('recipe_images').insert({
          recipe_id: s.target_recipe_id,
          image_url: urlData.publicUrl,
          uploaded_by_user_id: user.id,
          uploaded_by_user_name: s.sender_name,
        });
        if (insErr) throw insErr;
      }
      await setStatus(s, 'done');
    } catch (err) {
      console.error('Approve photos failed:', err);
      alert('שגיאה בהוספת התמונות: ' + (err?.message || err));
    } finally {
      setApprovingId(null);
    }
  };

  const onRecipeCreated = async (s, recipe) => {
    // Show the sender as the uploader, dated when they sent it (not when the admin saved it).
    if (recipe?.id) {
      const { error: upErr } = await supabase
        .from('recipes')
        .update({ uploader_name: s.sender_name, created_at: s.created_at })
        .eq('id', recipe.id);
      if (upErr) alert('המתכון נשמר, אבל לא הצלחתי לעדכן את שם השולח והתאריך: ' + upErr.message);
    }
    await setStatus(s, 'done', recipe?.id || null);
  };

  const sendLink = familyKey ? `${window.location.origin}${import.meta.env.BASE_URL}#/send?k=${familyKey}` : '';
  const copyLink = async () => {
    if (!sendLink) return;
    try {
      await navigator.clipboard.writeText(sendLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('העתיקו את הקישור:', sendLink);
    }
  };

  if (userLoading) return <div className="inbox">טוען...</div>;
  if (!isAdmin) return <div className="inbox"><BackLink /><p>הדף הזה זמין רק למנהלת האתר.</p></div>;

  const visible = items.filter(s => showDone || s.status !== 'done');
  const newCount = items.filter(s => s.status !== 'done').length;

  return (
    <div className="inbox">
      <BackLink />
      <h1>מתכונים שנשלחו ({newCount} חדשים)</h1>
      {sendLink ? (
        <p>
          הקישור המשפחתי (שליחת מתכונים ותמונות בלי התחברות). לשלוח רק למשפחה:{' '}
          <button onClick={copyLink}>{copied ? 'הועתק ✓' : 'העתקת הקישור'}</button>
        </p>
      ) : !loading && (
        <p className="qs-error">לא נמצא קוד משפחתי. צריך להריץ את family_key_and_photo_submissions.sql ב-Supabase.</p>
      )}
      <label style={{ display: 'block', margin: '8px 0 16px' }}>
        <input type="checkbox" checked={showDone} onChange={e => setShowDone(e.target.checked)} /> להציג גם הגשות שטופלו
      </label>

      {error && <div className="qs-error">{error}</div>}
      {loading ? <p>טוען...</p> : visible.length === 0 ? <p>אין הגשות חדשות 🎉</p> : visible.map(s => (
        <div key={s.id} className={`inbox-item${s.status === 'done' ? ' done' : ''}`}>
          <div className="inbox-meta">מאת <strong>{s.sender_name}</strong> · {formatDate(s.created_at)}</div>
          {s.target_recipe_id ? (
            <h3 style={{ margin: '4px 0' }}>
              {s.body ? '✏️ הצעת תיקון למתכון' : '📷 תמונות למתכון'}: <Link to={`/recipe/${s.target_recipe_id}`}>{recipeTitles[s.target_recipe_id] || s.title || 'מתכון'}</Link>
            </h3>
          ) : s.title && <h3 style={{ margin: '4px 0' }}>{s.title}</h3>}
          {s.body && <div className="inbox-body">{s.body}</div>}
          {s.imageUrls.length > 0 && (
            <div className="inbox-photos">
              {s.imageUrls.map((u, i) => (
                <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt={`תמונה ${i + 1}`} /></a>
              ))}
            </div>
          )}
          <div className="inbox-actions">
            {s.status !== 'done' && s.target_recipe_id && s.body && (
              <Link to={`/recipe/${s.target_recipe_id}`} style={{ background: 'var(--brand)', color: '#fff', borderRadius: 6, padding: '8px 14px', fontWeight: 700, textDecoration: 'none' }}>
                פתיחת המתכון לעריכה
              </Link>
            )}
            {s.status !== 'done' && s.target_recipe_id && s.image_paths?.length > 0 && (
              <button onClick={() => approvePhotos(s)} disabled={approvingId === s.id} style={{ background: 'var(--add-color)', color: '#fff', border: 'none', borderRadius: 6, padding: '8px 14px', fontWeight: 700 }}>
                {approvingId === s.id ? 'מוסיף...' : 'אישור והוספה למתכון'}
              </button>
            )}
            {s.status !== 'done' && !s.target_recipe_id && (
              <AddRecipe
                user={user}
                displayName={displayName}
                userLoading={userLoading}
                buttonLabel="יצירת מתכון מההגשה"
                initialTitle={s.title}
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
