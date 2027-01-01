/**
 * Single trust boundary for JSON coming off the network.
 *
 * `Response.json()` is typed `Promise<any>`, which silently disables type
 * checking for everything downstream. This helper returns the body as `T`
 * (default `unknown`) so callers must declare the shape they expect, and the
 * `any` never leaks into application code.
 */
export async function readJson<T = unknown>(response: Response): Promise<T> {
  const body: unknown = await response.json();
  return body as T;
}

/** Strapi may return `{ data: X }` or a bare `X`; unwrap either shape. */
export function unwrapData<T>(body: { data?: T } | T): T {
  if (typeof body === 'object' && body !== null && 'data' in body && body.data !== undefined) {
    return body.data;
  }
  return body as T;
}

/** Like `readJson`, but resolves to `fallback` when the body is empty or not valid JSON. */
export async function readJsonOr<T>(response: Response, fallback: T): Promise<T> {
  try {
    return await readJson<T>(response);
  } catch {
    return fallback;
  }
}

/** Strapi list endpoints may return `{ data: X[] }` or a bare `X[]`; unwrap either shape. */
export function unwrapList<T>(body: { data?: T[] } | T[]): T[] {
  return Array.isArray(body) ? body : (body.data ?? []);
}

/** Every entry of a paginated Strapi list. `url` already has a query string. */
export async function fetchAllPages<T>(url: string, init?: RequestInit): Promise<T[]> {
  const entries: T[] = [];
  let pageCount = 1;
  for (let page = 1; page <= pageCount; page += 1) {
    const response = await fetch(`${url}&pagination[page]=${page}&pagination[pageSize]=100`, init);
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const body = await readJson<{
      data?: T[];
      meta?: { pagination?: { pageCount?: number } };
    }>(response);
    entries.push(...unwrapList(body));
    pageCount = body.meta?.pagination?.pageCount ?? 1;
  }
  return entries;
}

/** What to tell the user. `fetch` throws a TypeError with a technical text when there is no connection. */
export const errorMessage = (error: unknown, fallback: string) => {
  if (error instanceof TypeError) {
    return 'The server cannot be reached. Check your connection and try again';
  }
  return error instanceof Error ? error.message : fallback;
};

/** Headers that identify the signed-in participant; none when nobody is signed in. */
export const authHeaders = (): Record<string, string> => {
  const token = localStorage.getItem('jwt');
  return token ? { Authorization: `Bearer ${token}` } : {};
};
