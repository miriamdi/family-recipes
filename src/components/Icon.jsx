import React from 'react';

// Thin line icons in the text color, used instead of colorful emoji in buttons and labels.
// <Icon name="sun" /> — sized to the surrounding text (1em).
const PATHS = {
  send: <><path d="M21 3 10 14" /><path d="M21 3 14.5 21l-4-7-7-4L21 3z" /></>,
  inbox: <><path d="M3 13 6 5h12l3 8v6H3z" /><path d="M3 13h5l1.5 2.5h5L16 13h5" /></>,
  chart: <><path d="M4 20h16" /><path d="M7 16v-5" /><path d="M12 16V6" /><path d="M17 16V9" /></>,
  dice: <><rect x="4" y="4" width="16" height="16" rx="3.5" /><circle cx="9" cy="9" r="1.1" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none" /><circle cx="15" cy="15" r="1.1" fill="currentColor" stroke="none" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></>,
  moon: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  pencil: <><path d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3z" /><path d="m13.5 8.5 3 3" /></>,
  // Points right: "back" in a right-to-left page.
  arrowBack: <path d="M5 12h14M13 6l6 6-6 6" />,
  share: <><circle cx="18" cy="5.5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="18.5" r="2.5" /><path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1" /></>,
  trend: <><path d="m3 17 6-6 4 4 8-8" /><path d="M15 7h6v6" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8" /><path d="M18.5 14.3A6.5 6.5 0 0 1 21.5 20" /></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></>,
  heart: <path d="M12 20s-7.2-4.4-9-9.2A4.8 4.8 0 0 1 12 7.3a4.8 4.8 0 0 1 9 3.5C19.2 15.6 12 20 12 20z" />,
  pot: <><path d="M4 10h16v5.5a4.5 4.5 0 0 1-4.5 4.5h-7A4.5 4.5 0 0 1 4 15.5V10z" /><path d="M2 10h2M20 10h2M9.5 6.5c0-1.2 1-1.3 1-2.5M14 6.5c0-1.2 1-1.3 1-2.5" /></>,
  cake: <><path d="M4 20.5h16" /><path d="M5 20.5V13h14v7.5" /><path d="M5 16.3c1.7 1.1 3.3 1.1 5 0s3.3-1.1 5 0 2.8 1 4 .3" /><path d="M12 13V9.5" /><path d="M12 7.2c-.8-.7-.8-1.6 0-2.7.8 1.1.8 2 0 2.7z" /></>,
  plate: <><circle cx="12" cy="12.5" r="8" /><circle cx="12" cy="12.5" r="4" /></>,
  salad: <><path d="M3 12h18a9 9 0 0 1-18 0z" /><path d="M8 12c0-3 2-5.5 5-5.5 0 3-2 5.5-5 5.5z" /><path d="M13.5 12c.8-2.2 2.7-3.5 5-3.5-.4 2-2 3.5-4 3.5" /></>,
  soup: <><path d="M3 11.5h18a9 9 0 0 1-18 0z" /><path d="M9 8c0-1.3 1-1.4 1-2.8M14 8c0-1.3 1-1.4 1-2.8" /></>,
  utensils: <><path d="M6 3v6a2 2 0 0 0 4 0V3M8 3v18" /><path d="M17 21V3c-2 1.5-3 4.2-3 7.5V13h3" /></>,
  carrot: <><path d="M4 20c2-6 6-11 9.5-12.5a2.5 2.5 0 0 1 3 3C15 14 10 18 4 20z" /><path d="M16 7.5c.6-2 2-3.3 4-3.8M16.8 8.2c1.5-.6 3-.2 4 .8M15.6 6.8c0-1.5-.5-2.8-1.5-3.8" /></>,
  drink: <><path d="M6 7h12l-1.5 12.6a1.5 1.5 0 0 1-1.5 1.4H9a1.5 1.5 0 0 1-1.5-1.4z" /><path d="M13 7l2-4h3" /><path d="M7 12h10" /></>,
  book: <><path d="M12 6.5C10 5 7 4.5 3.5 5v13.5C7 18 10 18.5 12 20c2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z" /><path d="M12 6.5V20" /></>,
  sparkle: <path d="M12 3.5l1.8 5.2 5.2 1.8-5.2 1.8L12 17.5l-1.8-5.2L5 10.5l5.2-1.8z" />,
  flame: <path d="M12 21a6 6 0 0 0 6-6c0-4-3-6.5-4.5-10-1.8 2-3 4.2-3 6.5-.9-.8-1.4-1.8-1.5-3C7.3 10.5 6 12.7 6 15a6 6 0 0 0 6 6z" />,
  basket: <><path d="M3 10h18l-2 9a1.6 1.6 0 0 1-1.6 1.2H6.6A1.6 1.6 0 0 1 5 19z" /><path d="M8 10l3-6M16 10l-3-6M9.5 14v3M14.5 14v3" /></>,
  chefHat: <><path d="M7 15a4 4 0 1 1 1.4-7.7 4 4 0 0 1 7.2 0A4 4 0 1 1 17 15v5H7z" /><path d="M7 17.5h10" /></>,
  camera: <><path d="M3.5 8.5A1.5 1.5 0 0 1 5 7h2.5l1.5-2.5h6L16.5 7H19a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z" /><circle cx="12" cy="12.8" r="3.4" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></>,
  close: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  // The site's mark: a pot whose steam curls into a pink heart
  potHeart: <><path d="M4 11.5h16v4.5a4.5 4.5 0 0 1-4.5 4.5h-7A4.5 4.5 0 0 1 4 16z" /><path d="M2 13h2M20 13h2" /><path d="M7.5 9.3c-.6-.9.6-1.5 0-2.4M16.5 9.3c.6-.9-.6-1.5 0-2.4" /><path style={{ stroke: 'var(--pink)' }} d="M12 9s-3.2-1.9-3.2-4a1.6 1.6 0 0 1 3.2-.5 1.6 1.6 0 0 1 3.2.5c0 2.1-3.2 4-3.2 4z" /></>,
  croissant: <><path d="M4 17.5C.8 11.5 5.2 6 12 6s11.2 5.5 8 11.5c-1.6-3.4-4.6-5.4-8-5.4s-6.4 2-8 5.4z" /><path d="M9.3 12.4Q8.5 9.5 8.6 6.7M14.7 12.4Q15.5 9.5 15.4 6.7M6.6 14Q5.2 12 3.3 11.3M17.4 14Q18.8 12 20.7 11.3" /></>,
  leaf: <><path d="M5 19c0-8 5-14 14-14 0 9-6 14-14 14z" /><path d="M5 19l8-8" /></>,
  bread: <path d="M5.5 11.5a3.75 3.75 0 0 1 .5-7.5h12a3.75 3.75 0 0 1 .5 7.5V19a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z" />,
};

export default function Icon({ name, size = '1em', strokeWidth = 1.75, className, style, title }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={{ verticalAlign: '-0.15em', flexShrink: 0, ...style }}
      aria-hidden={title ? undefined : 'true'}
      role={title ? 'img' : undefined}
    >
      {title && <title>{title}</title>}
      {PATHS[name]}
    </svg>
  );
}
