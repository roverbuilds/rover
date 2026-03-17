"use client";

import { useCallback } from "react";
import { api } from "@/lib/api";
import { useChatStore, type Message } from "@/stores/chat";
import { useAuth } from "./use-auth";

export function useChat() {
  const { getToken } = useAuth();
  const {
    activeSessionId,
    messages,
    isStreaming,
    setSessions,
    setActiveSession,
    addMessage,
    updateLastAssistant,
    appendToLastAssistant,
    setToolLabel,
    setStreaming,
    clearMessages,
  } = useChatStore();

  const loadSessions = useCallback(async () => {
    const token = await getToken();
    const sessions = await api.get<
      { id: string; title: string | null; createdAt: string }[]
    >("/chat/sessions", token);
    setSessions(sessions);
  }, [getToken, setSessions]);

  const createSession = useCallback(async () => {
    const token = await getToken();
    const session = await api.post<{ id: string }>(
      "/chat/sessions",
      {},
      token,
    );
    clearMessages();
    setActiveSession(session.id);
    await loadSessions();
    return session.id;
  }, [getToken, clearMessages, setActiveSession, loadSessions]);

  const loadSession = useCallback(
    async (id: string) => {
      const token = await getToken();
      const session = await api.get<{
        id: string;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        messages: { role: string; content: any }[];
      }>(`/chat/sessions/${id}`, token);

      // Convert stored Anthropic messages to our Message format
      const msgs: Message[] = [];
      for (const msg of session.messages) {
        if (msg.role === "user" || msg.role === "assistant") {
          const content =
            typeof msg.content === "string"
              ? msg.content
              : Array.isArray(msg.content)
                ? msg.content
                    .filter((b: { type: string }) => b.type === "text")
                    .map((b: { text: string }) => b.text)
                    .join("")
                : "";

          // Skip empty assistant messages (tool_use only blocks)
          if (!content) continue;

          // Strip timestamp prefix from user messages [ISO_DATE]
          const cleaned = content.replace(/^\[\d{4}-.*?\]\s*/, "");

          msgs.push({
            id: crypto.randomUUID(),
            role: msg.role,
            content: cleaned,
            timestamp: Date.now(),
          });
        }
      }

      setActiveSession(id, msgs);
    },
    [getToken, setActiveSession],
  );

  const deleteSession = useCallback(
    async (id: string) => {
      const token = await getToken();
      await api.delete(`/chat/sessions/${id}`, token);
      if (activeSessionId === id) clearMessages();
      await loadSessions();
    },
    [getToken, activeSessionId, clearMessages, loadSessions],
  );

  const sendMessage = useCallback(
    async (text: string) => {
      if (isStreaming || !text.trim()) return;

      let sessionId = activeSessionId;
      if (!sessionId) {
        sessionId = await createSession();
      }

      // Add user message
      addMessage({
        id: crypto.randomUUID(),
        role: "user",
        content: text.trim(),
        timestamp: Date.now(),
      });

      // Add empty assistant message that we'll stream into
      addMessage({
        id: crypto.randomUUID(),
        role: "assistant",
        content: "",
        timestamp: Date.now(),
      });

      setStreaming(true);

      try {
        const token = await getToken();
        const res = await api.stream(
          `/chat/sessions/${sessionId}/messages`,
          { message: text.trim() },
          token,
        );

        if (!res.ok || !res.body) {
          updateLastAssistant("Failed to connect to server.");
          setStreaming(false);
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let currentEvent = "";
        let pendingClear = false;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            if (line.startsWith("event: ")) {
              currentEvent = line.slice(7).trim();
            } else if (line.startsWith("data: ") && currentEvent) {
              try {
                const data = JSON.parse(line.slice(6));

                switch (currentEvent) {
                  case "text_delta":
                    if (pendingClear) {
                      updateLastAssistant(data.delta as string);
                      setToolLabel(null);
                      pendingClear = false;
                    } else {
                      appendToLastAssistant(data.delta as string);
                    }
                    break;
                  case "message":
                    updateLastAssistant(data.content as string);
                    setToolLabel(null);
                    pendingClear = false;
                    break;
                  case "tool_call":
                    setToolLabel(data.label ?? data.name);
                    pendingClear = true;
                    break;
                  case "tool_result":
                    break;
                  case "error": {
                    const current =
                      useChatStore.getState().messages.at(-1)?.content ?? "";
                    updateLastAssistant(
                      current + `\n\n${data.message}`,
                    );
                    break;
                  }
                  case "done":
                    break;
                }
              } catch {
                // Skip malformed JSON
              }
              currentEvent = "";
            }
          }
        }

        await loadSessions();
      } catch {
        const current =
          useChatStore.getState().messages.at(-1)?.content ?? "";
        updateLastAssistant(
          current || "Something went wrong. Please try again.",
        );
      } finally {
        setToolLabel(null);
        setStreaming(false);
      }
    },
    [
      isStreaming,
      activeSessionId,
      createSession,
      addMessage,
      setStreaming,
      getToken,
      updateLastAssistant,
      appendToLastAssistant,
      setToolLabel,
      loadSessions,
    ],
  );

  return {
    messages,
    isStreaming,
    activeSessionId,
    sendMessage,
    loadSessions,
    createSession,
    loadSession,
    deleteSession,
  };
}
