import { Hono } from "hono";
import { eq, desc } from "drizzle-orm";
import { authMiddleware, type AuthEnv } from "../middleware/auth";
import { rateLimit } from "../middleware/rate-limit";
import { db } from "../db";
import { transactions } from "../db/schema";

const txRoute = new Hono<AuthEnv>();

txRoute.use("/*", authMiddleware);
txRoute.use("/*", rateLimit(100));

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUUID(id: string): boolean {
  return UUID_RE.test(id);
}

// GET /transactions — List user's transaction history
txRoute.get("/", async (c) => {
  try {
    const userId = c.get("userId");
    const rawLimit = Number(c.req.query("limit"));
    const rawOffset = Number(c.req.query("offset"));

    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 50;
    const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? rawOffset : 0;

    const txs = await db.query.transactions.findMany({
      where: eq(transactions.userId, userId),
      orderBy: [desc(transactions.createdAt)],
      limit,
      offset,
    });

    return c.json(txs);
  } catch (err) {
    console.error("[GET /transactions] Error:", err);
    return c.json({ error: "Failed to fetch transactions" }, 500);
  }
});

// GET /transactions/:id — Get single transaction detail
txRoute.get("/:id", async (c) => {
  const txId = c.req.param("id");
  if (!isValidUUID(txId)) {
    return c.json({ error: "Invalid transaction ID" }, 400);
  }

  try {
    const userId = c.get("userId");

    const tx = await db.query.transactions.findFirst({
      where: (t, { and, eq: e }) =>
        and(e(t.id, txId), e(t.userId, userId)),
    });

    if (!tx) {
      return c.json({ error: "Transaction not found" }, 404);
    }

    return c.json(tx);
  } catch (err) {
    console.error("[GET /transactions/:id] Error:", err);
    return c.json({ error: "Failed to fetch transaction" }, 500);
  }
});

export default txRoute;
