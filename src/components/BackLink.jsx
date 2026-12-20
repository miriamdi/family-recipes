import React from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icon';

// The same "back to the recipes" button on every inner page (styled in styles/design.css).
export default function BackLink({ to = '/', children = 'חזרה למתכונים' }) {
  return (
    <Link to={to} className="back-link">
      <Icon name="arrowBack" />
      <span>{children}</span>
    </Link>
  );
}
