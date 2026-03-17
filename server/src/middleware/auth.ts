import { PrivyClient } from "@privy-io/server-auth";
import { eq } from "drizzle-orm";
import type { Context, Next } from "hono";
import { db } from "../db";
import { users } from "../db/schema";

export type AuthEnv = {
  Variables: {
    userId: string;
    privyId: string;
  };
};

export const privy = new PrivyClient(
  Bun.env.PRIVY_APP_ID!,
  Bun.env.PRIVY_APP_SECRET!
);

// Middleware: verifies Privy JWT, ensures user exists in DB, attaches IDs to context
export async function authMiddleware(c: Context, next: Next) {
  const authHeader = c.req.header("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return c.json({ error: "Missing or invalid Authorization header" }, 401);
  }

  const token = authHeader.slice(7);

  let claims;
  try {
    claims = await privy.verifyAuthToken(token);
  } catch {
    return c.json({ error: "Invalid or expired token" }, 401);
  }

  const privyId = claims.userId;

  try {
    // Find or create user record
    let user = await db.query.users.findFirst({
      where: eq(users.privyId, privyId),
      columns: { id: true },
    });

    if (!user) {
      const [created] = await db
        .insert(users)
        .values({ privyId })
        .onConflictDoNothing({ target: users.privyId })
        .returning({ id: users.id });

      // If conflict occurred, another request already created the user
      user = created ?? await db.query.users.findFirst({
        where: eq(users.privyId, privyId),
        columns: { id: true },
      });
    }

    c.set("userId", user.id);
    c.set("privyId", privyId);
    await next();
  } catch (err) {
    console.error("[Auth] DB error:", err);
    return c.json({ error: "Internal server error" }, 500);
  }
}