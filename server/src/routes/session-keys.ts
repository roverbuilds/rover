import { Hono } from "hono";
import { z } from "zod/v4";
import { authMiddleware, type AuthEnv } from "../middleware/auth";
import { rateLimit } from "../middleware/rate-limit";
import {
  initSessionKeys,
  storeApproval,
  getSessionKeyStatus,
  revokeSessionKeys,
} from "../services/session-key";
import { SUPPORTED_CHAIN_IDS } from "../blockchain";

const sessionKeyRoute = new Hono<AuthEnv>();

sessionKeyRoute.use("/*", authMiddleware);
sessionKeyRoute.use("/*", rateLimit(60));

const ALLOWED_DURATIONS = ["1d", "1w", "1m"] as const;
type Duration = (typeof ALLOWED_DURATIONS)[number];

const initSchema = z.object({
  duration: z.enum(ALLOWED_DURATIONS).default("1d"),
  chainId: z
    .number()
    .int()
    .refine((id) => (SUPPORTED_CHAIN_IDS as readonly number[]).includes(id), {
      message: "Unsupported chainId",
    })
    .optional(),
});

const approveSchema = z.object({
  approvals: z
    .array(
      z.object({
        chainId: z
          .number()
          .int()
          .refine(
            (id) => (SUPPORTED_CHAIN_IDS as readonly number[]).includes(id),
            { message: "Unsupported chainId" }
          ),
        serializedApproval: z.string().min(1).max(100_000),
      })
    )
    .min(1)
    .max(10),
});

const revokeSchema = z.object({
  chainId: z
    .number()
    .int()
    .refine((id) => (SUPPORTED_CHAIN_IDS as readonly number[]).includes(id), {
      message: "Unsupported chainId",
    })
    .optional(),
});

// POST /session-keys/init — Generate session key pair(s).
sessionKeyRoute.post("/init", async (c) => {
  try {
    const userId = c.get("userId");

    let body;
    try {
      body = await c.req.json();
    } catch {
      body = {};
    }

    const parsed = initSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid request", details: parsed.error.issues }, 400);
    }

    const { duration, chainId } = parsed.data;
    const results = await initSessionKeys(userId, duration as Duration, chainId);
    return c.json(results, 201);
  } catch (err) {
    console.error("[POST /session-keys/init] Error:", err);
    return c.json({ error: "Failed to initialize session keys" }, 500);
  }
});

// POST /session-keys/approve — Store frontend-signed approvals.
sessionKeyRoute.post("/approve", async (c) => {
  try {
    const userId = c.get("userId");

    let body;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }

    const parsed = approveSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid request", details: parsed.error.issues }, 400);
    }

    for (const { chainId, serializedApproval } of parsed.data.approvals) {
      await storeApproval(userId, chainId, serializedApproval);
    }

    return c.json({ stored: parsed.data.approvals.length });
  } catch (err) {
    console.error("[POST /session-keys/approve] Error:", err);
    return c.json({ error: "Failed to store session key approvals" }, 500);
  }
});

// GET /session-keys/status — Check session key status across all chains
sessionKeyRoute.get("/status", async (c) => {
  try {
    const userId = c.get("userId");
    const status = await getSessionKeyStatus(userId);
    return c.json(status);
  } catch (err) {
    console.error("[GET /session-keys/status] Error:", err);
    return c.json({ error: "Failed to check session key status" }, 500);
  }
});

// POST /session-keys/revoke — Revoke active session key(s).
sessionKeyRoute.post("/revoke", async (c) => {
  try {
    const userId = c.get("userId");

    let body;
    try {
      body = await c.req.json();
    } catch {
      body = {};
    }

    const parsed = revokeSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid request", details: parsed.error.issues }, 400);
    }

    await revokeSessionKeys(userId, parsed.data.chainId);
    return c.json({ revoked: true });
  } catch (err) {
    console.error("[POST /session-keys/revoke] Error:", err);
    return c.json({ error: "Failed to revoke session keys" }, 500);
  }
});

export default sessionKeyRoute;
