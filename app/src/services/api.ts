export interface RuntimeConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  cloudEnabled: boolean;
  aiEnabled: boolean;
}

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); this.name = 'ApiError'; }
}

let tokenProvider: ((refresh?: boolean) => Promise<string | null>) | null = null;
export function setTokenProvider(provider: typeof tokenProvider) { tokenProvider = provider; }

export async function apiRequest<T>(path: string, options: {
  method?: string; body?: unknown; signal?: AbortSignal; timeoutMs?: number; authenticated?: boolean;
} = {}): Promise<T> {
  const timeout = AbortSignal.timeout(options.timeoutMs ?? 20_000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  // Session refresh can wait on another tab's auth lock. Bound that wait as
  // well as fetch, so a submit can always return control to the student.
  const abortable = <R,>(operation: Promise<R>): Promise<R> => new Promise((resolve, reject) => {
    const aborted = () => reject(signal.reason);
    if (signal.aborted) { aborted(); return; }
    signal.addEventListener('abort', aborted, { once: true });
    operation.then(resolve, reject).finally(() => signal.removeEventListener('abort', aborted));
  });
  const send = async (refresh = false) => {
    const token = options.authenticated === false ? null : await abortable(Promise.resolve(tokenProvider?.(refresh)));
    return fetch(path, {
      method: options.method || 'GET', signal,
      headers: { ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store',
    });
  };
  try {
    let response = await send();
    if (response.status === 401 && tokenProvider && options.authenticated !== false) response = await send(true);
    if (!response.headers.get('content-type')?.includes('application/json')) throw new ApiError('The practice server returned an unexpected response. Please try again.', 503);
    const data = await response.json().catch(error => {
      if (signal.aborted) throw error;
      throw new ApiError('The server response could not be read. Please try again.', 502);
    });
    if (!response.ok) throw new ApiError(data.error || data.message || `Request failed (${response.status})`, response.status);
    return data as T;
  } catch (error) {
      if (options.signal?.aborted) throw error;
      if (error instanceof ApiError) throw error;
      throw new ApiError(timeout.aborted
        ? 'The request timed out. Your answers remain on this page; please retry.'
        : 'The practice server could not be reached. Your answers remain on this page; please retry.', timeout.aborted ? 408 : 503);
  }
}

export async function getRuntimeConfig(): Promise<RuntimeConfig> {
  return apiRequest<RuntimeConfig>('/api/config', { authenticated: false });
}
