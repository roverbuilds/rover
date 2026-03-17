import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { bodyLimit } from "hono/body-limit";
import auth from "./routes/auth";
import chat from "./routes/chat";
import sessionKeyRoute from "./routes/session-keys";
import txRoute from "./routes/transactions";
import { startPriceFetcher } from "./services/prices";
import { rateLimit } from "./middleware/rate-limit";

const app = new Hono();

// Security headers (X-Content-Type-Options, X-Frame-Options, etc.)
app.use(secureHeaders());

// CORS: only allow requests from our frontend
// ALLOWED_ORIGINS = comma-separated list, e.g. "https://rover.vercel.app,http://localhost:3000"
const allowedOrigins = (Bun.env.ALLOWED_ORIGINS ?? "http://localhost:3000")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin) => (allowedOrigins.includes(origin) ? origin : null),
    allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Authorization", "Content-Type"],
    credentials: true,
  }),
);

// Body size limit: 64KB is more than enough for all our endpoints
app.use(
  bodyLimit({
    maxSize: 64 * 1024,
    onError: (c) => c.json({ error: "Request body too large" }, 413),
  }),
);

// Global IP-based rate limit: 300 req/min (brute-force / scan protection)
app.use(rateLimit(300));

// Global error handler — never leak internal error messages
app.onError((err, c) => {
  console.error(`[${c.req.method}] ${c.req.path} —`, err.message);
  return c.json({ error: "Internal server error" }, 500);
});

// Start background services
startPriceFetcher(10000); // Fetch every 10 seconds

app.get("/", (c) => {
  return c.json({ name: "rover", status: "ok" });
});

app.route("/auth", auth);
app.route("/chat", chat);
app.route("/session-keys", sessionKeyRoute);
app.route("/transactions", txRoute);

export default {
  port: 4000,
  fetch: app.fetch,
  idleTimeout: 120,
};
