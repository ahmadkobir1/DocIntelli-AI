export interface FetchJsonOptions extends RequestInit {
  retries?: number;
}

function looksLikeHtml(text: string, contentType: string | null): boolean {
  if (contentType && contentType.toLowerCase().includes('text/html')) {
    return true;
  }
  const trimmed = text.trimStart().toLowerCase();
  return (
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<!--') ||
    trimmed.startsWith('<head') ||
    trimmed.startsWith('<body')
  );
}

export async function fetchJson<T>(
  input: RequestInfo | URL,
  options: FetchJsonOptions = {}
): Promise<T> {
  const { retries, headers, ...rest } = options;
  const method = (rest.method ?? 'GET').toUpperCase();
  const maxRetries = retries ?? (method === 'GET' ? 2 : 0);

  const mergedHeaders = new Headers(headers);
  if (!mergedHeaders.has('Accept')) {
    mergedHeaders.set('Accept', 'application/json');
  }

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(input, {
        ...rest,
        headers: mergedHeaders,
      });

      const contentType = res.headers.get('content-type');
      const rawText = await res.text();

      if (looksLikeHtml(rawText, contentType)) {
        const err = new Error(
          `Server returned an HTML page instead of JSON (HTTP ${res.status}). The backend may be restarting or unreachable.`
        );
        if (attempt < maxRetries) {
          lastError = err;
          await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
          continue;
        }
        throw err;
      }

      if (!rawText.trim()) {
        if (!res.ok) {
          if (res.status === 404) {
            throw new Error(
              'API backend is unreachable (HTTP 404). Please run or publish with the Node.js server ("npm start" -> "node server.ts").'
            );
          }
          throw new Error(`Request failed with HTTP ${res.status}`);
        }
        return {} as T;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        const err = new Error(
          `Received an invalid JSON response from server (HTTP ${res.status}).`
        );
        if (attempt < maxRetries && res.status >= 500) {
          lastError = err;
          await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
          continue;
        }
        throw err;
      }

      if (!res.ok) {
        const apiMessage =
          parsed &&
          typeof parsed === 'object' &&
          'error' in parsed &&
          typeof (parsed as { error?: unknown }).error === 'string'
            ? (parsed as { error: string }).error
            : `Request failed with HTTP ${res.status}`;
        if (attempt < maxRetries && (res.status === 502 || res.status === 503 || res.status === 504)) {
          lastError = new Error(apiMessage);
          await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
          continue;
        }
        throw new Error(apiMessage);
      }

      return parsed as T;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt < maxRetries && err instanceof TypeError) {
        await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
        continue;
      }
      throw lastError;
    }
  }

  throw lastError ?? new Error('Request failed');
}
