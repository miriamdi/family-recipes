// Site settings that differ between families. Set them as build-time environment variables
// (.env.local for local development, GitHub repository secrets for the live site).

// The admin: approves inbox submissions and can edit or delete everything.
export const ADMIN_EMAIL = (import.meta.env.VITE_ADMIN_EMAIL || '').trim().toLowerCase();

export const isAdminUser = (user) => Boolean(ADMIN_EMAIL && user?.email && user.email.toLowerCase() === ADMIN_EMAIL);
