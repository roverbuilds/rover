import { create } from "zustand";

export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolLabel?: string;
  timestamp: number;
};

export type Session = {
  id: string;
  title: string | null;
  createdAt: string;
};

type ChatState = {
  sessions: Session[];
  activeSessionId: string | null;
  messages: Message[];
  isStreaming: boolean;

  setSessions: (sessions: Session[]) => void;
  setActiveSession: (id: string | null, messages?: Message[]) => void;
  addMessage: (msg: Message) => void;
  updateLastAssistant: (content: string) => void;
  appendToLastAssistant: (delta: string) => void;
  setToolLabel: (label: string | null) => void;
  setStreaming: (v: boolean) => void;
  clearMessages: () => void;
};



export const useChatStore = create<ChatState>((set) => ({
  sessions: [],
  activeSessionId: null,
  messages: [],
  isStreaming: false,

  setSessions: (sessions) => set({ sessions }),

  setActiveSession: (id, messages) =>
    set({ activeSessionId: id, messages: messages ?? [] }),

  addMessage: (msg) => set((s) => ({ messages: [...s.messages, msg] })),

  updateLastAssistant: (content) =>
    set((s) => {
      const msgs = [...s.messages];
      const last = msgs[msgs.length - 1];
      if (last?.role === "assistant") {
        msgs[msgs.length - 1] = { ...last, content };
      }
      return { messages: msgs };
    }),

  appendToLastAssistant: (delta) =>
    set((s) => {
      const msgs = [...s.messages];
      const last = msgs[msgs.length - 1];
      if (last?.role === "assistant") {
        msgs[msgs.length - 1] = { ...last, content: last.content + delta };
      }
      return { messages: msgs };
    }),

  setToolLabel: (label) =>
    set((s) => {
      const msgs = [...s.messages];
      const last = msgs[msgs.length - 1];
      if (last?.role === "assistant") {
        msgs[msgs.length - 1] = {
          ...last,
          toolLabel: label ?? undefined,
        };
      }
      return { messages: msgs };
    }),

  setStreaming: (v) => set({ isStreaming: v }),

  clearMessages: () => set({ messages: [], activeSessionId: null }),
}));
