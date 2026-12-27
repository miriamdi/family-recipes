import React from 'react';
import { parseVideoUrl } from '../lib/tutorial';
import './Tutorial.css';

export default function VideoPlayer({ url }) {
  const video = parseVideoUrl(url);
  if (!video) return null;
  if (video.type === 'youtube') {
    return (
      <iframe
        className="video-player"
        src={`https://www.youtube-nocookie.com/embed/${video.id}`}
        title="סרטון"
        loading="lazy"
        allow="encrypted-media; picture-in-picture; fullscreen"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />
    );
  }
  // #t=0.1 makes phones show the first frame instead of a black box
  return <video className="video-player" src={`${url}#t=0.1`} controls playsInline preload="metadata" />;
}
