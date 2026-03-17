import type { Context, Next } from "hono";

type WindowEntry = { count: number; reset: number };

const store = new Map<string, WindowEntry>();

// Periodically clean up expired windows to prevent memory leak
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of store) {
    if (now > entry.reset) store.delete(key);
  }
}, 60_000);

function getIdentifier(c: Context): string {
  // Prefer authenticated user ID; fall back to IP
  const userId = c.get("userId") as string | undefined;
  if (userId) return `u:${userId}`;

  const ip =
    c.req.header("x-forwarded-for")?.split(",")[0].trim() ??
    c.req.header("x-real-ip") ??
    "unknown";
  return `ip:${ip}`;
}

/**
 * Fixed-window rate limiter middleware.
 * @param limit  Max requests per window
 * @param windowMs  Window duration in ms (default 60s)
 */
export function rateLimit(limit: number, windowMs = 60_000) {
  return async function rateLimitMiddleware(c: Context, next: Next) {
    const id = getIdentifier(c);
    const key = `${id}:${c.req.path}`;
    const now = Date.now();

    let entry = store.get(key);

    if (!entry || now > entry.reset) {
      entry = { count: 1, reset: now + windowMs };
      store.set(key, entry);
    } else if (entry.count >= limit) {
      const retryAfter = Math.ceil((entry.reset - now) / 1000);
      c.header("Retry-After", String(retryAfter));
      return c.json({ error: "Too many requests" }, 429);
    } else {
      entry.count++;
    }

    await next();
  };
}
