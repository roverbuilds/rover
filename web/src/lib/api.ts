const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

// Default timeout for regular requests (10s). Streaming uses no timeout.
const REQUEST_TIMEOUT_MS = 10_000;

type RequestOptions = {
  token?: string | null;
  body?: unknown;
  method?: string;
};

async function request<T = unknown>(
  path: string,
  opts: RequestOptions = {},
): Promise<T> {
  const { token, body, method = body ? "POST" : "GET" } = opts;

  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (body) headers["Content-Type"] = "application/json";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("Request timed out");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error ?? `Request failed: ${res.status}`);
  }

  return res.json();
}

export const api = {
  get: <T = unknown>(path: string, token?: string | null) =>
    request<T>(path, { token }),

  post: <T = unknown>(path: string, body: unknown, token?: string | null) =>
    request<T>(path, { token, body }),

  patch: <T = unknown>(path: string, body: unknown, token?: string | null) =>
    request<T>(path, { token, body, method: "PATCH" }),

  delete: <T = unknown>(path: string, token?: string | null) =>
    request<T>(path, { token, method: "DELETE" }),

  // Streaming does not use a timeout — the caller manages the SSE lifecycle
  stream: (path: string, body: unknown, token?: string | null) => {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (token) headers["Authorization"] = `Bearer ${token}`;

    return fetch(`${BASE_URL}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
  },
};
