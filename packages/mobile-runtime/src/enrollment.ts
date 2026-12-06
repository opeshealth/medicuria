export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface ApiClient {
  baseUrl: string;
  token: () => string | null;
  uuid: () => string;
  http: (url: string, init?: RequestInit) => Promise<Response>;
}

export type ApiResult<T> =
  | { ok: true; status: number; value: T }
  | { ok: false; status: number; error: string };

export async function apiCall<T>(
  api: ApiClient,
  method: HttpMethod,
  path: string,
  body?: unknown
): Promise<ApiResult<T>> {
  const bearer = api.token();
  if (!bearer || !api.baseUrl) {
    return { ok: false, status: 401, error: 'session_required' };
  }
  const url = api.baseUrl.replace(/\/+$/, '') + '/' + path.replace(/^\/+/, '');
  const headers: Record<string, string> = {
    Accept: 'application/json',
    Authorization: `Bearer ${bearer}`,
    'X-Request-Id': api.uuid()
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  try {
    const res = await api.http(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    if (!res.ok) {
      let code = `http_${res.status}`;
      try {
        const errBody = (await res.json()) as { error?: string; code?: string };
        code = errBody.error ?? errBody.code ?? code;
      } catch {
        // Keep status-derived code
      }
      return { ok: false, status: res.status, error: code };
    }
    const value = (await res.json()) as T;
    return { ok: true, status: res.status, value };
  } catch {
    return { ok: false, status: 0, error: 'network_unavailable' };
  }
}
