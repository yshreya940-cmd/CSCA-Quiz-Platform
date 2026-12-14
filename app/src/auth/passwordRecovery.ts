import type {Session} from '@supabase/supabase-js';

export type PasswordRecoveryStatus = 'none' | 'pending' | 'ready' | 'invalid' | 'complete';
const recoveryKey = 'csca-password-recovery';

/** Capture before the SDK consumes and removes an implicit-flow URL fragment. */
export function passwordRecoveryIntent(location: Pick<Location, 'pathname' | 'hash' | 'search'>) {
  const params = new URLSearchParams(location.hash.replace(/^#/, ''));
  const query = new URLSearchParams(location.search);
  const callback = params.get('type') === 'recovery';
  return {
    requested: location.pathname === '/reset-password' || callback,
    callback: callback && Boolean(params.get('access_token') && params.get('refresh_token')),
    error: Boolean(params.get('error') || params.get('error_code') || query.get('error') || query.get('error_code')),
  };
}

// This identity only keeps the recovery screen open after a refresh. It never
// authorizes a user: the provider separately verifies getUser and account access.
function sessionIdentity(session: Session): string | null {
  try {
    const part = session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(part));
    return typeof claims.session_id === 'string' && claims.sub === session.user.id
      ? `${session.user.id}:${claims.session_id}` : null;
  } catch {return null;}
}

export function rememberPasswordRecovery(session: Session, now = Date.now()) {
  const identity = sessionIdentity(session);
  if (!identity) return;
  try {window.sessionStorage.setItem(recoveryKey, JSON.stringify({identity, expiresAt: now + 60 * 60_000}));} catch { /* Refresh will require another link if storage is unavailable. */ }
}

export function hasPasswordRecovery(session: Session, now = Date.now()): boolean {
  try {
    const marker = JSON.parse(window.sessionStorage.getItem(recoveryKey) || 'null');
    return Boolean(marker && marker.identity === sessionIdentity(session) && Number.isFinite(marker.expiresAt) && marker.expiresAt > now);
  } catch {return false;}
}

export function clearPasswordRecovery() {
  try {window.sessionStorage.removeItem(recoveryKey);} catch { /* No credentials are stored in this marker. */ }
}

export function isExpiredRecoveryError(error: unknown): boolean {
  const reason = error as {status?: number; code?: string; name?: string};
  return [401, 403].includes(reason?.status ?? 0) || reason?.name === 'AuthSessionMissingError'
    || ['session_not_found', 'session_expired', 'refresh_token_not_found', 'refresh_token_already_used', 'bad_jwt', 'otp_expired', 'user_not_found'].includes(reason?.code || '');
}
