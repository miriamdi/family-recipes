import React from 'react';
import { toBlocks } from '../lib/tutorial';
import './Tutorial.css';

export default function TutorialBody({ lines }) {
  const blocks = toBlocks(lines);
  if (!blocks.length) return null;
  return (
    <div className="tutorial-body">
      {blocks.map((b, i) => {
        if (b.type === 'heading') return <h2 key={i}>{b.text}</h2>;
        if (b.type === 'list') return <ul key={i}>{b.items.map((t, j) => <li key={j}>{t}</li>)}</ul>;
        return <p key={i}>{b.text}</p>;
      })}
    </div>
  );
}
