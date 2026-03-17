import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { z } from "zod/v4";
import { authMiddleware, type AuthEnv } from "../middleware/auth";
import { rateLimit } from "../middleware/rate-limit";
import { db } from "../db";
import { users } from "../db/schema";

const authRoute = new Hono<AuthEnv>();

authRoute.use("/*", authMiddleware);
authRoute.use("/*", rateLimit(100));

const ETH_ADDRESS = /^0x[0-9a-fA-F]{40}$/;

const patchMeSchema = z.object({
  smartAccountAddress: z.string().regex(ETH_ADDRESS).optional(),
  eoaAddress: z.string().regex(ETH_ADDRESS).optional(),
  email: z.string().email().max(254).optional(),
});

// GET /auth/me — Get current user profile
authRoute.get("/me", async (c) => {
  try {
    const userId = c.get("userId");

    const user = await db.query.users.findFirst({
      where: eq(users.id, userId),
    });

    return c.json(user);
  } catch (err) {
    console.error("[GET /auth/me] Error:", err);
    return c.json({ error: "Failed to fetch user profile" }, 500);
  }
});

// PATCH /auth/me — Update user profile (smart account address, email, etc.)
authRoute.patch("/me", async (c) => {
  try {
    const userId = c.get("userId");

    let body;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }

    const parsed = patchMeSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid fields", details: parsed.error.issues }, 400);
    }

    const updates: Partial<typeof parsed.data> = {};
    for (const [k, v] of Object.entries(parsed.data)) {
      if (v !== undefined) (updates as Record<string, unknown>)[k] = v;
    }

    if (Object.keys(updates).length === 0) {
      return c.json({ error: "No valid fields to update" }, 400);
    }

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, userId))
      .returning();

    return c.json(updated);
  } catch (err) {
    console.error("[PATCH /auth/me] Error:", err);
    return c.json({ error: "Failed to update user profile" }, 500);
  }
});

export default authRoute;
