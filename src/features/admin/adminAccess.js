import { ADMIN_EMAIL } from '../../data/seedData.js';

/** UI helper only. Production admin access must be enforced by trusted backend claims/rules. */
export const isAdminEmail = (email) => String(email || '').trim().toLowerCase() === ADMIN_EMAIL.toLowerCase();
export const canAccessAdmin = (user) => isAdminEmail(user?.email);
