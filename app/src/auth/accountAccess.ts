/** Use only a freshly verified Auth user. app_metadata is administrator-owned;
 * user_metadata must never decide whether an account has access. */
export function accountCanAccess(user: unknown, now = Date.now()): boolean {
  if (!user || typeof user !== 'object') return false;
  const value = user as {id?: unknown; banned_until?: unknown; app_metadata?: {account_access?: unknown}};
  if (typeof value.id !== 'string' || !value.id || value.app_metadata?.account_access === 'revoked') return false;
  if (value.banned_until) {
    if (typeof value.banned_until !== 'string') return false;
    const until = Date.parse(value.banned_until);
    if (!Number.isFinite(until) || until > now) return false;
  }
  return true;
}

/** The directory and its navigation use the same verified operator identity. */
export function isStudentAdmin(user: {email?: string; email_confirmed_at?: string; app_metadata?: Record<string, unknown>} | null) {
  return user?.app_metadata?.csca_student_admin === true
    && user.email?.toLowerCase() === 'info@applyforchina.com' && Boolean(user.email_confirmed_at);
}
