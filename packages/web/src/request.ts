import { keyHeader, UNREACHABLE } from './api';

/** Asks the server for something. With a problem, its answer is `{ error }`. */
export async function request<T>(
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  body?: unknown,
): Promise<T | { error: string }> {
  try {
    const response = await fetch(path, {
      method,
      headers: { ...keyHeader(), 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return await response.json();
  } catch {
    return { error: UNREACHABLE };
  }
}
