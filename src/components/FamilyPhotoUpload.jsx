import React, { useRef, useState } from 'react';
import { getSavedSenderName, sendSubmission, forgetFamilyKey } from '../lib/familySubmit';
import './QuickSubmit.css';
import Icon from './Icon';

// Photo upload for a recipe page without logging in (needs the family key on this device).
// Photos wait in the admin inbox and appear on the recipe after approval.
export default function FamilyPhotoUpload({ recipeId, recipeTitle, familyKey, onKeyRejected, label = 'צילום או בחירת תמונה' }) {
  const [name, setName] = useState(() => getSavedSenderName());
  const [files, setFiles] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const fileRef = useRef(null);

  const pick = (list) => {
    setFiles(Array.from(list || []).filter(f => f.type?.startsWith('image/')).slice(0, 10));
    setSent(false);
    setError('');
  };

  const send = async () => {
    if (!name.trim()) { setError('נא לכתוב את השם שלך'); return; }
    if (!files.length) return;
    setSending(true);
    setError('');
    try {
      await sendSubmission({ key: familyKey, senderName: name.trim(), title: recipeTitle, files, targetRecipeId: recipeId });
      setFiles([]);
      if (fileRef.current) fileRef.current.value = '';
      setSent(true);
    } catch (err) {
      console.error('Family photo upload failed:', err);
      if (err?.badKey) {
        forgetFamilyKey();
        onKeyRejected?.();
        return;
      }
      setError('השליחה נכשלה. נא לנסות שוב בעוד רגע.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="extra-form">
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={e => pick(e.target.files)} />
      {sent && <div className="extra-done"><Icon name="check" /> תודה! התמונה תופיע במתכון אחרי אישור.</div>}
      {files.length > 0 ? (
        <>
          <div className="qs-photos">
            {files.map((f, i) => <div key={i} className="qs-photo"><img src={URL.createObjectURL(f)} alt={`תמונה ${i + 1}`} /></div>)}
          </div>
          <input className="qs-input" value={name} onChange={e => setName(e.target.value)} placeholder="השם שלך" aria-label="השם שלך" />
          <div className="extra-actions">
            <button type="button" className="pill-button pill-button--solid" onClick={send} disabled={sending}>
              {sending ? 'שולח...' : 'שליחת התמונה'}
            </button>
            <button type="button" className="pill-button pill-button--plain" onClick={() => pick([])} disabled={sending}>ביטול</button>
          </div>
        </>
      ) : (
        <div className="extra-actions">
          <button type="button" className="pill-button" onClick={() => fileRef.current?.click()}><Icon name="camera" /> {label}</button>
        </div>
      )}
      {error && <div className="extra-error">{error}</div>}
    </div>
  );
}
