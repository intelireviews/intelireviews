/**
 * Safely parse JSON from a fetch Response.
 * Prevents "Unexpected token '<'" when server returns HTML (404 SPA fallback, auth redirect, etc).
 * @param {Response} res - fetch Response
 * @param {string} [context] - Optional context for error messages (e.g. "design of record upload")
 * @returns {Promise<any>} Parsed JSON or null for empty body
 * @throws {Error} When body is HTML or invalid JSON
 */
export async function safeParseJson(res, context = '') {
  const text = await res.text();
  if (!text || !text.trim()) return null;
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  const statusHint = res.status ? ` (HTTP ${res.status})` : '';
  const ctx = context ? ` ${context}:` : '';
  if (ct.includes('text/html')) {
    const hint = res.status === 404
      ? ' The API URL may be wrong—check REACT_APP_API_URL. In dev, ensure the API server is running (npm run dev:server).'
      : ' Check that the API server is running and the API URL is correct.';
    throw new Error(`${ctx} Server returned HTML instead of JSON${statusHint}.${hint}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    const hint = text.trimStart().startsWith('<')
      ? ' The API URL may be wrong—check REACT_APP_API_URL. In dev, ensure the API server is running (npm run dev:server).'
      : ' Please refresh the page and try again.';
    throw new Error(`${ctx} Server returned invalid response${statusHint}.${hint}`);
  }
}
