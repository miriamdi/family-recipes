import React from 'react';
import { toBlocks } from '../lib/tutorial';
import TutorialMedia from './TutorialMedia';
import './Tutorial.css';

export default function TutorialBody({ lines }) {
  const blocks = toBlocks(lines);
  if (!blocks.length) return null;
  // An image is described by the heading above it
  const headingAbove = (i) => blocks.slice(0, i).reverse().find(b => b.type === 'heading')?.text;
  return (
    <div className="tutorial-body">
      {blocks.map((b, i) => {
        if (b.type === 'heading') return <h2 key={i}>{b.text}</h2>;
        if (b.type === 'list') return <ul key={i}>{b.items.map((t, j) => <li key={j}>{t}</li>)}</ul>;
        if (b.type === 'media') return <div key={i} className="tutorial-media"><TutorialMedia url={b.url} alt={headingAbove(i)} /></div>;
        return <p key={i}>{b.text}</p>;
      })}
    </div>
  );
}
