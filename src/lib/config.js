// Who is the admin (approves inbox submissions, can edit or delete everything)?
// The site does not carry the admin's email: after login it asks the database (is_admin(),
// see supabase/setup/01) and remembers the answer here. The database enforces the real permissions.

let adminUserId = null;

export const setAdminUserId = (id) => { adminUserId = id || null; };

export const isAdminUser = (user) => Boolean(user?.id && adminUserId && user.id === adminUserId);
