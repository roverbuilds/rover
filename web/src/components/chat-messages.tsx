"use client";

import { useEffect, useRef } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { MessageBubble } from "@/components/message-bubble";
import { useChatStore } from "@/stores/chat";
import { Button } from "@/components/ui/button";

const SUGGESTED_PROMPTS = [
  "What vaults are available?",
  "Show me my balances",
  "What's the best yield right now?",
  "How does YO Protocol work?",
];

export function ChatMessages({
  onSuggest,
}: {
  onSuggest: (text: string) => void;
}) {
  const { messages } = useChatStore();
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-6 px-4">
        <div className="text-center">
          <h2 className="text-lg font-semibold text-foreground">
            How can I help you?
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Ask me about vaults, yields, deposits, or your portfolio.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {SUGGESTED_PROMPTS.map((prompt) => (
            <Button
              key={prompt}
              variant="outline"
              size="sm"
              onClick={() => onSuggest(prompt)}
              className="border-white/10 bg-white/5 text-xs text-muted-foreground hover:bg-white/10"
            >
              {prompt}
            </Button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 justify-center overflow-hidden">
      <ScrollArea className="h-full w-full max-w-4xl">
        <div className="flex flex-col gap-4 px-4 pt-6 pb-4">
          {messages.map((msg) => (
            <MessageBubble key={msg.id} message={msg} onAction={onSuggest} />
          ))}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>
    </div>
  );
}
