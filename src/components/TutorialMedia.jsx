import React from 'react';
import { parseMedia } from '../lib/tutorial';
import VideoPlayer from './VideoPlayer';
import './Tutorial.css';

// One image or video of a guide. An image opens in full size when clicked.
export default function TutorialMedia({ url, alt = '' }) {
  const media = parseMedia(url);
  if (!media) return null;
  if (media.type !== 'image') return <VideoPlayer url={url} />;
  return (
    <a className="tutorial-image" href={url} target="_blank" rel="noopener noreferrer">
      <img src={url} alt={alt || 'תמונה'} loading="lazy" />
    </a>
  );
}
