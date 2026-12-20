import React, { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { getFamilyKey, forgetFamilyKey, getSavedSenderName, sendSubmission } from '../lib/familySubmit';
import './QuickSubmit.css';
import BackLink from './BackLink';
import Icon from './Icon';

const MAX_PHOTOS = 10;

// Simple "send us a recipe" page for family members: no login, no form fields per ingredient.
// Text and/or photos go to an admin-only inbox (#/inbox).
export default function QuickSubmit({ displayName }) {
  const [familyKey, setFamilyKey] = useState(() => getFamilyKey());
  const [name, setName] = useState(() => getSavedSenderName());
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState([]); // { file, url }
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    if (!name && displayName) setName(displayName);
  }, [displayName]);

  useEffect(() => () => photos.forEach(p => URL.revokeObjectURL(p.url)), []);

  const addPhotos = (fileList) => {
    const files = Array.from(fileList || []).filter(f => f.type?.startsWith('image/'));
    setPhotos(prev => [...prev, ...files.map(file => ({ file, url: URL.createObjectURL(file) }))].slice(0, MAX_PHOTOS));
    if (fileRef.current) fileRef.current.value = '';
  };

  const removePhoto = (i) => {
    setPhotos(prev => {
      URL.revokeObjectURL(prev[i].url);
      return prev.filter((_, idx) => idx !== i);
    });
  };

  const send = async (e) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) { setError('נא לכתוב את השם שלך'); return; }
    if (!body.trim() && photos.length === 0) { setError('נא לכתוב את המתכון או לצרף תמונה'); return; }
    if (!supabase) { setError('אין חיבור לשרת'); return; }

    setSending(true);
    try {
      await sendSubmission({
        key: familyKey,
        senderName: name.trim(),
        title,
        body,
        files: photos.map(p => p.file),
      });
      photos.forEach(p => URL.revokeObjectURL(p.url));
      setPhotos([]);
      setTitle('');
      setBody('');
      setSent(true);
    } catch (err) {
      console.error('Quick submit failed:', err);
      if (err?.badKey) {
        forgetFamilyKey();
        setFamilyKey(null);
        return;
      }
      setError('השליחה נכשלה. נא לנסות שוב בעוד רגע.');
    } finally {
      setSending(false);
    }
  };

  if (!familyKey) {
    return (
      <div className="qs">
        <div className="qs-card qs-done">
          <span className="qs-badge qs-badge--big"><Icon name="lock" /></span>
          <h1>הקישור לא שלם</h1>
          <p>כדי לשלוח מתכון צריך את הקישור המשפחתי המלא. בקשו אותו שוב מהמשפחה.</p>
          <div className="qs-back"><BackLink /></div>
        </div>
      </div>
    );
  }

  if (sent) {
    return (
      <div className="qs">
        <div className="qs-card qs-done">
          <span className="qs-badge qs-badge--big"><Icon name="check" /></span>
          <h1>תודה, {name}!</h1>
          <p>המתכון נשלח ויופיע באתר אחרי שנסדר אותו.</p>
          <button className="pill-button pill-button--solid qs-send" onClick={() => setSent(false)}><Icon name="send" /> שליחת מתכון נוסף</button>
          <div className="qs-back"><BackLink /></div>
        </div>
      </div>
    );
  }

  return (
    <div className="qs">
      <form className="qs-card" onSubmit={send}>
        <BackLink />
        <div className="qs-head">
          <span className="qs-badge"><Icon name="send" /></span>
          <h1>שליחת מתכון</h1>
        </div>
        <p className="qs-hint">אפשר לכתוב, להדביק, או פשוט לצלם את המתכון. אנחנו כבר נסדר אותו.</p>

        <label className="qs-label" htmlFor="qs-name">השם שלך</label>
        <input id="qs-name" className="qs-input" value={name} onChange={e => setName(e.target.value)} placeholder="למשל: תהילה" autoComplete="name" />

        <label className="qs-label" htmlFor="qs-title">שם המתכון <span className="qs-optional">(לא חובה)</span></label>
        <input id="qs-title" className="qs-input" value={title} onChange={e => setTitle(e.target.value)} placeholder="למשל: פאי לימון" />

        <label className="qs-label" htmlFor="qs-body">המתכון</label>
        <textarea id="qs-body" className="qs-input qs-textarea" value={body} onChange={e => setBody(e.target.value)} placeholder="מצרכים, אופן הכנה, טיפים... בכל צורה שנוח" rows={8} />

        <div className="qs-label">תמונות <span className="qs-optional">(של המתכון הכתוב או של המנה)</span></div>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={e => addPhotos(e.target.files)} />
        {photos.length > 0 && (
          <div className="qs-photos">
            {photos.map((p, i) => (
              <div key={p.url} className="qs-photo">
                <img src={p.url} alt={`תמונה ${i + 1}`} />
                <button type="button" onClick={() => removePhoto(i)} aria-label="הסרת תמונה"><Icon name="close" /></button>
              </div>
            ))}
          </div>
        )}
        {photos.length < MAX_PHOTOS && (
          <button type="button" className="pill-button qs-photo-btn" onClick={() => fileRef.current?.click()}>
            <Icon name="camera" /> {photos.length ? 'הוספת עוד תמונה' : 'צילום או בחירת תמונה'}
          </button>
        )}

        {error && <div className="qs-error" role="alert">{error}</div>}

        <button type="submit" className="pill-button pill-button--solid qs-send" disabled={sending}>
          <Icon name="send" /> {sending ? 'שולח...' : 'שליחה'}
        </button>
      </form>
    </div>
  );
}
