import { useRef, useEffect, useState } from "react";
import type { Message } from "@/stores/chat";
import { cn } from "@/lib/utils";
import { useChatStore } from "@/stores/chat";
import ReactMarkdown from "react-markdown";
import RoverWheel from "./rover";
import { TransactionPreview } from "./transaction-preview";
import { WalletOverview } from "./wallet-overview";
import { VaultList } from "./vault-list";
import { ActiveDeposits } from "./active-deposits";
import { TxReceipt } from "./tx-receipt";
import { MerklRewards } from "./merkl-rewards";

function extractText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .filter((b: { type: string }) => b.type === "text")
      .map((b: { text: string }) => b.text)
      .join("");
  }
  if (content && typeof content === "object" && "text" in content) {
    return (content as { text: string }).text;
  }
  return "";
}

export function MessageBubble({ message, onAction }: { message: Message; onAction?: (text: string) => void; }) {
  const isUser = message.role === "user";
  const text = extractText(message.content);
  const { isStreaming } = useChatStore();

  const isLastAssistant =
    !isUser && useChatStore.getState().messages.at(-1)?.id === message.id;
  const showLoader = isLastAssistant && isStreaming && !text;
  const isActivelyStreaming = isLastAssistant && isStreaming && !!text;

  // Track if this bubble has ever shown content (for the expand animation)
  const [expanded, setExpanded] = useState(!!text && !isUser);
  const bubbleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (text && !isUser && !expanded) {
      // Small delay so the browser renders the loader size first
      requestAnimationFrame(() => setExpanded(true));
    }
  }, [text, isUser, expanded]);

  const parseAttrs = (attrString: string): Record<string, string> => {
    const attrRegex = /(\w+)="([^"]*)"/g;
    let attrMatch;
    const props: Record<string, string> = {};
    while ((attrMatch = attrRegex.exec(attrString)) !== null) {
      props[attrMatch[1]] = attrMatch[2];
    }
    return props;
  };

  const renderContent = (content: string) => {
    const tagRegex = /<(transaction-preview|wallet-overview|vault-list|active-deposits|tx-receipt|merkl-rewards)\s+([\s\S]*?)\s*\/>/g;
    const parts = [];
    let lastIndex = 0;
    let match;

    while ((match = tagRegex.exec(content)) !== null) {
      if (match.index > lastIndex) {
        parts.push(
          <ReactMarkdown key={`text-${lastIndex}`}>
            {content.substring(lastIndex, match.index).replace(/(?<!\n)\n(?!\n)/g, "\n\n")}
          </ReactMarkdown>
        );
      }

      const tagName = match[1];
      const props = parseAttrs(match[2]);

      if (tagName === "transaction-preview") {
        parts.push(
          <TransactionPreview
            key={`preview-${match.index}`}
            {...props}
            onApprove={() => onAction?.("Confirm")}
            onReject={() => onAction?.("Cancel")}
            disabled={!isLastAssistant || isStreaming}
          />
        );
      } else if (tagName === "wallet-overview") {
        parts.push(<WalletOverview key={`wallet-${match.index}`} {...props} />);
      } else if (tagName === "vault-list") {
        parts.push(<VaultList key={`vaults-${match.index}`} {...props} />);
      } else if (tagName === "active-deposits") {
        parts.push(<ActiveDeposits key={`deposits-${match.index}`} {...props} />);
      } else if (tagName === "tx-receipt") {
        parts.push(<TxReceipt key={`receipt-${match.index}`} {...props} />);
      } else if (tagName === "merkl-rewards") {
        parts.push(<MerklRewards key={`merkl-${match.index}`} {...props} />);
      }

      lastIndex = tagRegex.lastIndex;
    }

    if (lastIndex < content.length) {
      parts.push(
        <ReactMarkdown key={`text-${lastIndex}`}>
          {content.substring(lastIndex).replace(/(?<!\n)\n(?!\n)/g, "\n\n")}
        </ReactMarkdown>
      );
    }

    if (parts.length === 0) {
      return (
        <ReactMarkdown>
          {content.replace(/(?<!\n)\n(?!\n)/g, "\n\n")}
        </ReactMarkdown>
      );
    }

    return <div className="flex flex-col gap-2">{parts}</div>;
  };

  return (
    <div
      className={cn(
        "flex w-full flex-col",
        isUser ? "items-end" : "items-start"
      )}
    >
      <div
        ref={bubbleRef}
        style={
          !isUser
            ? { width: showLoader ? "48px" : expanded ? "80%" : "48px" }
            : { maxWidth: "80%" }
        }
        className={cn(
          "rounded-xl px-4 py-2.5 text-sm leading-relaxed transition-transform duration-300 ease-in-out",
          isUser
            ? "bg-white/10 text-foreground"
            : "bg-card text-card-foreground"
        )}
      >
        {showLoader ? (
          <RoverWheel className="h-4 w-4 text-muted-foreground" />
        ) : (
          <div
            className={cn(
              "prose prose-invert prose-sm max-w-none [&_p]:my-2.5 [&_ul]:my-2 [&_ol]:my-2 [&_li]:my-1 [&_h1]:mb-2 [&_h2]:mb-2 [&_h3]:mb-1.5 [&_strong]:text-white [&_code]:rounded [&_code]:bg-white/10 [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-xs [&_pre]:my-3 [&_pre]:rounded-lg [&_pre]:bg-white/5 [&_pre]:p-3 [&_br]:block [&_br]:my-1",
              isActivelyStreaming && "streaming-text"
            )}
          >
            {renderContent(text)}
          </div>
        )}
      </div>

      {/* Tool event indicator */}
      {isLastAssistant && message.toolLabel && (
        <div className="mt-2 ml-1 animate-in slide-in-from-bottom-2 fade-in duration-500 ease-out">
          <div className="flex items-center gap-2 text-xs text-white/40">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-indigo-400/60" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-indigo-400" />
            </span>
            {message.toolLabel}
          </div>
        </div>
      )}
    </div>
  );
}
