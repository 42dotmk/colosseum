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
