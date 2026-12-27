import React, { useRef, useState } from 'react';
import { MAX_VIDEO_MB, parseMedia, isUploadLine, newUploadLine } from '../lib/tutorial';
import TutorialMedia from './TutorialMedia';
import styles from './AddRecipe.module.css';

const toLines = (value) => (value === '' ? [] : value.split('\n'));
const isMediaLine = (line) => isUploadLine(line) || parseMedia(line) !== null;

// The text as a list of text boxes with the images and videos between them, in their real order.
function toSegments(lines) {
  const segments = [];
  let run = { type: 'text', start: 0, lines: [] };
  lines.forEach((line, i) => {
    if (isMediaLine(line)) {
      segments.push(run, { type: 'media', index: i, line });
      run = { type: 'text', start: i + 1, lines: [] };
    } else run.lines.push(line);
  });
  segments.push(run);
  return segments;
}

// Text of a guide with images and videos inside it.
// value: the whole text, one line per paragraph / image / video (see lib/tutorial.js).
// onChange gets a function (old text -> new text). onUpload(kind, file) returns the address of the uploaded file.
export default function TutorialEditor({ value, onChange, onUpload, invalid, label }) {
  const imageRef = useRef(null);
  const videoRef = useRef(null);
  const insertAt = useRef(null); // line number where the next image/video goes; null = at the end
  const [link, setLink] = useState('');
  const [error, setError] = useState('');

  const lines = toLines(value);
  const segments = toSegments(lines);
  const edit = (change) => onChange(prev => {
    const next = toLines(prev);
    change(next);
    return next.join('\n');
  });

  const rememberCursor = (segment, el) => {
    const before = el.value.slice(0, el.selectionStart);
    insertAt.current = segment.start + (before === '' ? 0 : before.split('\n').length);
  };

  const insertLine = (line) => {
    const at = Math.min(insertAt.current ?? lines.length, lines.length);
    edit(l => l.splice(at, 0, line));
    insertAt.current = at + 1;
  };

  const pickFile = async (kind, e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    const placeholder = newUploadLine(kind);
    insertLine(placeholder);
    // The line may have been moved or removed while the file was uploading
    const replacePlaceholder = (...replacement) => edit(l => {
      const i = l.indexOf(placeholder);
      if (i !== -1) l.splice(i, 1, ...replacement);
    });
    try {
      const url = await onUpload(kind, file);
      if (url) replacePlaceholder(url);
    } catch (err) {
      replacePlaceholder();
      setError(err.message);
    }
  };

  const addLink = () => {
    const url = link.trim();
    if (!url) return;
    if (!parseMedia(url)) {
      setError('זה לא נראה כמו קישור לסרטון ביוטיוב או לתמונה');
      return;
    }
    setError('');
    insertLine(url);
    setLink('');
  };

  // Where a media line lands when moved one paragraph up/down (empty lines are skipped); -1 = can't move
  const moveTarget = (index, step) => {
    let i = index + step;
    while (i >= 0 && i < lines.length && !lines[i].trim()) i += step;
    return i >= 0 && i < lines.length ? i : -1;
  };
  const move = (index, to) => {
    edit(l => { const [line] = l.splice(index, 1); l.splice(to, 0, line); });
    insertAt.current = null;
  };
  const remove = (index) => {
    edit(l => l.splice(index, 1));
    insertAt.current = null;
  };

  const onlyText = segments.length === 1;
  return (
    <div className="tutorial-editor">
      <div className="tutorial-toolbar">
        <input ref={imageRef} type="file" accept="image/*" onChange={e => pickFile('image', e)} hidden />
        <input ref={videoRef} type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.m4v,.mov,.webm" onChange={e => pickFile('video', e)} hidden />
        <button type="button" className={styles.addIngredient} onClick={() => imageRef.current?.click()}>הוספת תמונה</button>
        <button type="button" className={styles.addIngredient} onClick={() => videoRef.current?.click()}>הוספת סרטון</button>
        <input
          type="url"
          dir="ltr"
          aria-label="קישור ליוטיוב"
          placeholder="או קישור ליוטיוב"
          value={link}
          onChange={e => setLink(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addLink(); } }}
        />
        <button type="button" className={styles.addIngredient} onClick={addLink}>הוספת קישור</button>
        {error && <div className={styles.errorInline} role="alert">{error}</div>}
      </div>

      {segments.map((s, i) => {
        if (s.type === 'media') {
          const up = moveTarget(s.index, -1);
          const down = moveTarget(s.index, 1);
          return (
            <div key={i} className="tutorial-editor-media">
              {isUploadLine(s.line) ? <div className="tutorial-uploading" role="status">הקובץ עולה, נא לחכות…</div> : <TutorialMedia url={s.line.trim()} />}
              <div className="tutorial-editor-buttons">
                <button type="button" className={styles.addIngredient} disabled={up === -1} onClick={() => move(s.index, up)} aria-label="הזזה למעלה">▲ למעלה</button>
                <button type="button" className={styles.addIngredient} disabled={down === -1} onClick={() => move(s.index, down)} aria-label="הזזה למטה">▼ למטה</button>
                <button type="button" className={styles.addIngredient} onClick={() => remove(s.index)}>הסרה</button>
              </div>
            </div>
          );
        }
        const text = s.lines.join('\n');
        const saveCursor = e => rememberCursor(s, e.currentTarget);
        return (
          <textarea
            key={i}
            className={invalid ? styles.invalidField : ''}
            aria-label={label}
            placeholder={onlyText ? '' : 'אפשר לכתוב כאן טקסט'}
            value={text}
            // Browsers without field-sizing use this estimate
            rows={onlyText ? 14 : Math.max(2, s.lines.reduce((n, l) => n + Math.ceil((l.length || 1) / 70), 0))}
            style={{ minHeight: onlyText ? 300 : undefined }}
            onChange={e => {
              const next = toLines(e.target.value);
              edit(l => l.splice(s.start, s.lines.length, ...next));
              saveCursor(e);
            }}
            onSelect={saveCursor}
            onBlur={saveCursor}
          />
        );
      })}
      <div className="tutorial-hint">תמונה או סרטון נכנסים אחרי השורה שבה עומד הסמן, ואפשר להזיז אותם בחצים. סרטון עד {MAX_VIDEO_MB}MB, ולארוך יותר עדיף קישור ליוטיוב.</div>
    </div>
  );
}
