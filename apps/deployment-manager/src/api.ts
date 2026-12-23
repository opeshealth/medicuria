/** Calls from the deployment manager's page to its server. A write carries the form token. */
export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {super(message); this.status = status;}
}

export async function api<T>(path: string, csrfToken: string, body?: unknown, signal?: AbortSignal, method: "POST" | "PUT" = "POST"): Promise<T> {
  const response = await fetch(path, {
    method: body === undefined ? "GET" : method,
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    headers: body === undefined ? {Accept: "application/json"} : {Accept: "application/json", "Content-Type": "application/json", "X-CSRF-Token": csrfToken},
    body: body === undefined ? undefined : JSON.stringify(body), signal: signal || AbortSignal.timeout(30000)
  });
  const text = await response.text();
  let result: unknown;
  try {result = text ? JSON.parse(text) : {};} catch {throw new ApiError(response.status, "invalid_server_response");}
  if (!response.ok) {
    const error = result as {error?: string; message?: string};
    throw new ApiError(response.status, error.error || error.message || `http_${response.status}`);
  }
  return result as T;
}
