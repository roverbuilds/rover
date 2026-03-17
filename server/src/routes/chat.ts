import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { eq, and } from "drizzle-orm";
import { z } from "zod/v4";
import { runWalletAgent } from "../llm/agent";
import { authMiddleware, type AuthEnv } from "../middleware/auth";
import { rateLimit } from "../middleware/rate-limit";
import { db } from "../db";
import { users, chatSessions } from "../db/schema";
import type Anthropic from "@anthropic-ai/sdk";

const chatRoute = new Hono<AuthEnv>();

chatRoute.use("/*", authMiddleware);
chatRoute.use("/*", rateLimit(100));

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const sendMessageSchema = z.object({
  message: z.string().min(1).max(10_000),
});

function isValidUUID(id: string): boolean {
  return UUID_RE.test(id);
}

// POST /chat/sessions — Create a new chat session
chatRoute.post("/sessions", async (c) => {
  try {
    const userId = c.get("userId");

    const [session] = await db
      .insert(chatSessions)
      .values({ userId, messages: [] })
      .returning();

    return c.json(session, 201);
  } catch (err) {
    console.error("[POST /chat/sessions] Error:", err);
    return c.json({ error: "Failed to create chat session" }, 500);
  }
});

// GET /chat/sessions — List all sessions for the user
chatRoute.get("/sessions", async (c) => {
  try {
    const userId = c.get("userId");

    const sessions = await db.query.chatSessions.findMany({
      where: eq(chatSessions.userId, userId),
      columns: { id: true, title: true, createdAt: true, updatedAt: true },
      orderBy: (s, { desc }) => [desc(s.updatedAt)],
    });

    return c.json(sessions);
  } catch (err) {
    console.error("[GET /chat/sessions] Error:", err);
    return c.json({ error: "Failed to list chat sessions" }, 500);
  }
});

// GET /chat/sessions/:id — Get a session with full message history
chatRoute.get("/sessions/:id", async (c) => {
  const sessionId = c.req.param("id");
  if (!isValidUUID(sessionId)) {
    return c.json({ error: "Invalid session ID" }, 400);
  }

  try {
    const userId = c.get("userId");

    const session = await db.query.chatSessions.findFirst({
      where: and(
        eq(chatSessions.id, sessionId),
        eq(chatSessions.userId, userId)
      ),
    });

    if (!session) {
      return c.json({ error: "Session not found" }, 404);
    }

    return c.json(session);
  } catch (err) {
    console.error("[GET /chat/sessions/:id] Error:", err);
    return c.json({ error: "Failed to fetch chat session" }, 500);
  }
});

// POST /chat/sessions/:id/messages — Send a message and stream response via SSE
// Stricter rate limit for AI calls: 20 req/min per user
chatRoute.post("/sessions/:id/messages", rateLimit(20), async (c) => {
  const sessionId = c.req.param("id");
  if (!isValidUUID(sessionId)) {
    return c.json({ error: "Invalid session ID" }, 400);
  }

  const userId = c.get("userId");

  let session;
  try {
    session = await db.query.chatSessions.findFirst({
      where: and(
        eq(chatSessions.id, sessionId),
        eq(chatSessions.userId, userId)
      ),
    });
  } catch (err) {
    console.error("[POST /chat/messages] DB error:", err);
    return c.json({ error: "Failed to load chat session" }, 500);
  }

  if (!session) {
    return c.json({ error: "Session not found" }, 404);
  }

  let body;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = sendMessageSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid request", details: parsed.error.issues }, 400);
  }

  const userMessage = parsed.data.message;

  // Look up user's wallet addresses for balance/tx tools
  let userAddress: `0x${string}` | undefined;
  try {
    const user = await db.query.users.findFirst({
      where: eq(users.id, userId),
      columns: { smartAccountAddress: true, eoaAddress: true },
    });
    userAddress = (user?.smartAccountAddress ?? user?.eoaAddress) as
      | `0x${string}`
      | undefined;
  } catch (err) {
    console.error("[POST /chat/messages] User lookup error:", err);
    // Continue without wallet address — balance/tx tools will inform the AI
  }

  // Build message history from stored messages + new user message
  const history = session.messages as Anthropic.MessageParam[];
  const timestamp = new Date().toISOString();
  history.push({
    role: "user",
    content: `[${timestamp}] ${userMessage}`,
  });

  const title = session.title ?? userMessage.slice(0, 100);

  return streamSSE(c, async (stream) => {
    await runWalletAgent(
      history,
      { userId, smartWalletAddress: userAddress ?? "" },
      async (event) => {
        switch (event.type) {
          case "text_delta":
            await stream.writeSSE({
              event: "text_delta",
              data: JSON.stringify({ delta: event.delta }),
            });
            break;

          case "tool_call":
            await stream.writeSSE({
              event: "tool_call",
              data: JSON.stringify({
                name: event.name,
                label: event.label,
                input: event.input,
              }),
            });
            break;

          case "tool_result":
            await stream.writeSSE({
              event: "tool_result",
              data: JSON.stringify({ name: event.name }),
            });
            break;

          case "message":
            await stream.writeSSE({
              event: "message",
              data: JSON.stringify({
                content: event.content,
                usage: event.usage,
              }),
            });
            break;

          case "error":
            await stream.writeSSE({
              event: "error",
              data: JSON.stringify({ message: event.message }),
            });
            break;

          case "done":
            // Persist full message history (including tool_use + tool_result)
            await db
              .update(chatSessions)
              .set({ messages: event.messages, title })
              .where(eq(chatSessions.id, sessionId))
              .catch((e) =>
                console.error("[POST /chat/messages] Session save error:", e)
              );

            await stream.writeSSE({
              event: "done",
              data: JSON.stringify({ sessionId }),
            });
            break;
        }
      }
    );
  });
});

// DELETE /chat/sessions/:id — Delete a session
chatRoute.delete("/sessions/:id", async (c) => {
  const sessionId = c.req.param("id");
  if (!isValidUUID(sessionId)) {
    return c.json({ error: "Invalid session ID" }, 400);
  }

  try {
    const userId = c.get("userId");

    const result = await db
      .delete(chatSessions)
      .where(
        and(
          eq(chatSessions.id, sessionId),
          eq(chatSessions.userId, userId)
        )
      )
      .returning({ id: chatSessions.id });

    if (result.length === 0) {
      return c.json({ error: "Session not found" }, 404);
    }

    return c.json({ deleted: true });
  } catch (err) {
    console.error("[DELETE /chat/sessions/:id] Error:", err);
    return c.json({ error: "Failed to delete chat session" }, 500);
  }
});

export default chatRoute;
