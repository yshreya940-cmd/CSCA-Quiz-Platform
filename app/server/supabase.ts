import type { ServerConfig } from './config';
import {accountCanAccess} from '../src/auth/accountAccess';

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

export class SupabaseApi {
  constructor(private config: ServerConfig) {}

  private async request(endpoint: string, token: string, init: RequestInit = {}) {
    if (!this.config.cloudEnabled) throw new ApiError(503, 'Cloud progress is not configured. Anonymous practice is still available.');
    let response: globalThis.Response;
    try {
      response = await fetch(`${this.config.supabaseUrl}${endpoint}`, {
        ...init,
        headers: { apikey: this.config.supabaseAnonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers },
        signal: AbortSignal.timeout(20_000),
      });
    } catch { throw new ApiError(503, 'The cloud service is temporarily unavailable. Please retry.'); }
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const code = body.code;
      const status = code === 'PT409' ? 409 : code === 'PT404' ? 404 : code === 'PT400' ? 400 : response.status === 401 || code === 'PT401' ? 401 : response.status === 403 || code === '42501' ? 403 : response.status >= 500 ? 503 : 400;
      const allowed = ['PT409', 'PT404', 'PT400', 'PT401'];
      throw new ApiError(status, allowed.includes(code) ? body.message : status === 401 ? 'Your session expired. Please sign in again.' : 'The cloud operation could not be completed.', code);
    }
    return body;
  }

  async user(token: string): Promise<{ id: string; email?: string }> {
    const user = await this.request('/auth/v1/user', token);
    if (!user.id) throw new ApiError(401, 'Please sign in again.');
    if (!accountCanAccess(user)) throw new ApiError(403, 'This account no longer has access.');
    return { id: user.id, email: user.email };
  }

  rpc(name: string, token: string, args: Record<string, unknown> = {}) {
    return this.request(`/rest/v1/rpc/${name}`, token, { method: 'POST', body: JSON.stringify(args) });
  }
}
