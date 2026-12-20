import React, { useState } from 'react';
import { getSavedSenderName, sendSubmission, forgetFamilyKey } from '../lib/familySubmit';
import './QuickSubmit.css';
import Icon from './Icon';

// Free-text correction/addition for an existing recipe, sent to the admin inbox linked to the recipe.
// Needs the family key on this device; nothing changes on the recipe until the admin edits it.
export default function FamilyEditSuggestion({ recipeId, recipeTitle, familyKey, onKeyRejected, label = 'הצעת תיקון או תוספת למתכון' }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(() => getSavedSenderName());
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const send = async () => {
    if (!name.trim()) { setError('נא לכתוב את השם שלך'); return; }
    if (!text.trim()) { setError('נא לכתוב מה לתקן או להוסיף'); return; }
    setSending(true);
    setError('');
    try {
      await sendSubmission({ key: familyKey, senderName: name.trim(), title: recipeTitle, body: text.trim(), targetRecipeId: recipeId });
      setText('');
      setOpen(false);
      setSent(true);
    } catch (err) {
      console.error('Edit suggestion failed:', err);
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

  if (!open) {
    return (
      <div className="extra-form">
        {sent && <div className="extra-done"><Icon name="check" /> תודה! ההצעה נשלחה ותיבדק.</div>}
        <div className="extra-actions">
          <button type="button" className="pill-button" onClick={() => { setOpen(true); setSent(false); }}>
            <Icon name="pencil" /> {label}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="extra-form">
      <textarea
        className="qs-input qs-textarea"
        value={text}
        onChange={e => setText(e.target.value)}
        placeholder="מה לתקן או להוסיף? למשל: צריך 2 כוסות סוכר ולא 1, או טיפ להכנה"
        rows={5}
        autoFocus
      />
      <input className="qs-input" value={name} onChange={e => setName(e.target.value)} placeholder="השם שלך" aria-label="השם שלך" />
      <div className="extra-actions">
        <button type="button" className="pill-button pill-button--solid" onClick={send} disabled={sending}>
          {sending ? 'שולח...' : 'שליחת ההצעה'}
        </button>
        <button type="button" className="pill-button pill-button--plain" onClick={() => { setOpen(false); setError(''); }} disabled={sending}>ביטול</button>
      </div>
      {error && <div className="extra-error">{error}</div>}
    </div>
  );
}
