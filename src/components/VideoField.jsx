import React, { useRef, useState } from 'react';
import { MAX_VIDEO_MB, parseVideoUrl } from '../lib/tutorial';
import VideoPlayer from './VideoPlayer';
import styles from './AddRecipe.module.css';

// Videos in the add/edit form: upload a file or paste a YouTube link.
export default function VideoField({ videos, uploading, onUpload, onAddLink, onRemove }) {
  const fileRef = useRef(null);
  const [link, setLink] = useState('');
  const [error, setError] = useState('');

  const pickFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      await onUpload(file);
    } catch (err) {
      setError(err.message);
    }
  };

  const addLink = () => {
    if (!link.trim()) return;
    if (!parseVideoUrl(link)) {
      setError('זה לא נראה כמו קישור לסרטון ביוטיוב');
      return;
    }
    setError('');
    onAddLink(link.trim());
    setLink('');
  };

  return (
    <div className="video-field">
      {videos.map((url) => (
        <div key={url}>
          <VideoPlayer url={url} />
          <button type="button" className={styles.addIngredient} style={{ marginTop: 6 }} onClick={() => onRemove(url)}>הסרת הסרטון</button>
        </div>
      ))}
      <div className="video-field-row">
        <input ref={fileRef} type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.m4v,.mov,.webm" onChange={pickFile} hidden />
        <button type="button" className={styles.addIngredient} disabled={uploading} onClick={() => fileRef.current?.click()}>
          {uploading ? 'הסרטון עולה, נא לחכות…' : 'העלאת סרטון'}
        </button>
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
      </div>
      <div className="video-field-hint">סרטון עד {MAX_VIDEO_MB}MB. לסרטון ארוך יותר עדיף קישור ליוטיוב.</div>
      {error && <div className={styles.errorInline} role="alert">{error}</div>}
    </div>
  );
}
