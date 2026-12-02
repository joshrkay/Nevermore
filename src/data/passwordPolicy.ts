/**
 * The shortest password the forms accept, for sign-up and for a reset. It is the floor the browser checks; Supabase Auth's own
 * password settings still decide, and say so in their own words when a password is too weak (`authErrorMessage` shows that).
 */
export const MIN_PASSWORD_LENGTH = 6;
