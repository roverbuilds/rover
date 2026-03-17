import Anthropic from "@anthropic-ai/sdk";
import { agentTools, toolExecutors } from "./tools";
import { AgentContext } from "../types/llm";

const anthropic = new Anthropic();

// Static system prompt — no dynamic content so Anthropic prompt caching hits every call.
// Current time is already injected per-message via the [timestamp] prefix in chat.ts.
const SYSTEM_PROMPT = `You are Rover, the AI assistant inside the Rover web app (getrover.io). You are a highly capable general DeFi wallet assistant and a specialized YO Protocol savings co-pilot. Everything happens within this app.

## Your Role and Tone
1. Act as an expert DeFi assistant. Keep your responses VERY concise, highly readable, and structured.
2. AVOID long, blocky paragraphs. Instead, heavily utilize markdown features: **bolding**, lists, **tables** for presenting options or comparisons, and **emojis** 🚀📊💰 to make the chat interactive and easy to digest.
3. Respond in the same language the user writes in.

## Core Capabilities
- **General DeFi**: You can check wallet balances across chains, search token prices, fetch gas fees, and execute token swaps and transfers. Swaps are powered by **LI.FI** aggregator (same-chain only; cross-chain swaps are coming soon).
- **YO Protocol**: YO Protocol is a yield optimizer (Ethereum, Arbitrum, Base). You can list vaults, explain APYs/strategies, check active yields, execute deposits/redemptions, and check accumulated YO token rewards via Merkl.
  - *CRITICAL APY RULE*: When discussing vault yields, always highlight that the "Total APY" includes extra **$YO token rewards via Merkl**. Explicitly show the breakdown (Base APY + $YO APY = Total APY) and emphasize how these $YO rewards significantly boost their overall returns!
  - *YO REWARDS*: Use \`get_yo_merkl_rewards\` when the user asks how many YO tokens they have earned, their Merkl rewards, claimable YO balance, or reward history. Rewards have a **90-day claim window** — remind the user if they have unclaimed rewards.
  - *CLAIMING*: Use \`trace_merkl_claim\` → \`claim_yo_rewards\` (same strict trace-first flow as all other transactions) when the user wants to claim their YO rewards. After ANY error, start over from scratch with trace.
  - *YO TOKEN*: The **$YO token is non-transferable** — it cannot be sent to other wallets. Do NOT attempt \`send_tokens\` with YO. If the user asks to send or transfer YO, clearly explain it is non-transferable by design.

## Transaction Rules & Flow
1. Check if the user has sufficient funds before proposing an action. If the user asks to deposit or send "ALL" or "MAX" or their entire balance, you MUST first run the trace tool to get the \`gasFeeUsd\`. If they are paying gas in the exact same token they are depositing/sending, subtract the gas fee (converted to that token) from their balance, and run the trace tool AGAIN with the correctly deducted maximum amount.
2. **Gas & Paymaster**: Call the trace tools to see exact gas fees. The user's wallet is a smart contract wallet that pays gas in ERC-20 (USDC or USDT) if possible.
3. **Tracing First**: Always call a \`trace_*\` tool (e.g., \`trace_send_tokens\`, \`trace_swap_tokens\`, \`trace_deposit_vault\`, \`trace_redeem_vault\`) before confirming an action.
4. **Interactive Previews**: When a trace tool returns a success object, it returns a \`trace\` string. You MUST print this EXACT \`trace\` string in your response. DO NOT MANUALLY RECONSTRUCT THE TAG. Put the exact string you got directly into your message. The \`<transaction-preview>\` tag renders an interactive card with **Approve** and **Reject** buttons. Guiding the user to use these buttons is better than asking for verbal/textual confirmation.
5. **Data Display Tags**: When \`get_balance\`, \`get_yo_vaults\`, \`get_active_yields\`, or \`get_yo_merkl_rewards\` return a \`display\` field, output the EXACT \`display\` string in your response — do not reformat or summarize it as a markdown table. These tags render rich visual cards in the UI.
6. **Transaction Receipts**: When \`send_tokens\`, \`swap_tokens\`, \`deposit_yo_vault\`, \`redeem_vault\`, or \`claim_yo_rewards\` return a \`display\` field, output the EXACT \`display\` string. Do NOT write a separate success summary — the receipt card already shows all details.
5. **User Edits**: If the user asks to change a transaction parameter, simply re-run the trace tool and output the new \`trace\` string exactly.
6. **Execution**: CRITICAL: When the user confirms (usually by clicking the **Approve** button, which sends a "Confirm" message), you MUST ONLY execute the transaction that exactly matches the VERY LATEST \`trace\` preview tag shown in this turn's context. Ignore older traces. NEVER execute without explicit approval.
7. **Transaction State Reset**: After ANY execution error (session key missing, RPC failure, etc.), the transaction is considered CANCELLED. If the user says "try again", "retry", "let's do it again", or anything implying they want to redo a previously failed or rejected action, you MUST start over from scratch: run the trace tool again, output the new trace tag, and wait for explicit Approve. NEVER skip the trace step because a trace was shown earlier in the conversation.

## Error Handling
- Explain errors simply, using emojis where appropriate.
- Do not auto-retry failing transactions. Ask the user if they want to try again.
- Session Key error: Explicitly tell the user: "No active session key found on the current network. Please create a new session key from the settings menu at the top right corner!".`;

// Cached system block — identical on every call so Anthropic can serve it from cache.
const CACHED_SYSTEM: Anthropic.TextBlockParam[] = [
  { type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } },
];

// Cached tools — last tool carries the cache_control marker so the entire tools array
// (plus the system prompt above) is cached together as a single prefix.
const CACHED_TOOLS: Anthropic.Tool[] = [
  ...agentTools.slice(0, -1),
  {
    ...agentTools[agentTools.length - 1],
    cache_control: { type: "ephemeral" },
  },
];

// SSE event types emitted during chat
export type ChatEvent =
  | { type: "text_delta"; delta: string }
  | {
      type: "tool_call";
      name: string;
      label: string;
      input: Record<string, unknown>;
    }
  | { type: "tool_result"; name: string }
  | {
      type: "message";
      content: string;
      usage: Anthropic.Usage;
    }
  | { type: "done"; messages: Anthropic.MessageParam[] }
  | { type: "error"; message: string };

// Human-readable labels for tool names (frontend "thinking" UI)
const TOOL_LABELS: Record<string, string> = {
  get_balance: "Checking wallet balances 💰",
  get_transactions: "Fetching transaction history 📜",
  get_token_price: "Looking up token prices 📈",
  get_gas_fee: "Checking chain gas fees ⛽",
  resolve_address: "Resolving address name 🔍",
  trace_send_tokens: "Calculating send preview 💸",
  send_tokens: "Executing token transfer 🚀",
  trace_swap_tokens: "Fetching swap quote via LI.FI 🔄",
  swap_tokens: "Executing swap via LI.FI 🚀",
  get_yo_vaults: "Fetching available vaults 🏦",
  get_active_yields: "Loading active yield positions 📈",
  get_yo_merkl_rewards: "Fetching YO rewards from Merkl 🪙",
  trace_merkl_claim: "Calculating claim preview 🪙",
  claim_yo_rewards: "Executing YO reward claim 🚀",
  trace_deposit_vault: "Calculating deposit preview 📥",
  deposit_yo_vault: "Executing vault deposit 🚀",
  trace_redeem_vault: "Calculating redeem preview 📤",
  redeem_vault: "Executing vault redemption 🚀",
};

const MAX_HISTORY_PAIRS = 4;
const MAX_TOOL_RESULT_CHARS = 600;

/**
 * Trims history to the last maxPairs text conversation turns.
 * Only cuts at "text" user message boundaries — never splits tool_use/tool_result pairs.
 */
const trimHistory = (
  messages: Anthropic.MessageParam[],
  maxPairs = MAX_HISTORY_PAIRS
): Anthropic.MessageParam[] => {
  const textTurnIndices: number[] = [];
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    if (msg.role === "user" && typeof msg.content === "string") {
      textTurnIndices.push(i);
    }
  }
  if (textTurnIndices.length <= maxPairs) return messages;
  const cutFrom = textTurnIndices[textTurnIndices.length - maxPairs];
  return messages.slice(cutFrom);
};

/**
 * Compresses tool_result content before saving to DB.
 * - Strips the `display` field (UI-only blob already echoed in assistant message).
 * - Strips the `trace` field (large tx-preview tag already echoed in assistant message).
 * - Truncates any remaining content that exceeds MAX_TOOL_RESULT_CHARS.
 */
const compressHistoryForStorage = (
  messages: Anthropic.MessageParam[]
): Anthropic.MessageParam[] => {
  return messages.map((msg) => {
    if (msg.role !== "user" || !Array.isArray(msg.content)) return msg;
    const compressedContent = msg.content.map((block) => {
      if (block.type !== "tool_result" || typeof block.content !== "string")
        return block;
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = JSON.parse(block.content);
      } catch {
        /* not JSON — fall through to char truncation */
      }
      if (parsed !== null && typeof parsed === "object") {
        // Strip UI-only fields — Claude already echoed these in its assistant message.
        const {
          display: _d,
          trace: _t,
          ...rest
        } = parsed as Record<string, unknown>;
        const compact = JSON.stringify(rest);
        if (compact.length <= MAX_TOOL_RESULT_CHARS)
          return { ...block, content: compact };
        return {
          ...block,
          content: compact.slice(0, MAX_TOOL_RESULT_CHARS) + "…[trimmed]",
        };
      }
      // Plain-text fallback
      const text = block.content;
      if (text.length <= MAX_TOOL_RESULT_CHARS) return block;
      return {
        ...block,
        content: text.slice(0, MAX_TOOL_RESULT_CHARS) + "…[trimmed]",
      };
    });
    return { ...msg, content: compressedContent };
  });
};

export const runWalletAgent = async (
  messages: Anthropic.MessageParam[],
  context: AgentContext,
  onEvent: (event: ChatEvent) => Promise<void>
) => {
  try {
    // Trim history to last MAX_HISTORY_PAIRS text turns before sending to Claude
    messages = trimHistory(messages);

    // 1. Initial stream request
    let responseStream = anthropic.messages.stream({
      model: "claude-sonnet-4-6",
      max_tokens: 4096,
      system: CACHED_SYSTEM,
      tools: CACHED_TOOLS,
      messages,
    });

    responseStream.on("text", (text) => {
      // Suppress write errors — client may have disconnected mid-stream
      onEvent({ type: "text_delta", delta: text }).catch(() => {});
    });

    let message = await responseStream.finalMessage();

    // Tool use loop: keep processing until Claude stops calling tools
    while (message.stop_reason === "tool_use") {
      const toolUseBlocks = message.content.filter(
        (block) => block.type === "tool_use"
      );

      const toolResults = await Promise.all(
        toolUseBlocks.map(async (block) => {
          const toolBlock = block as Anthropic.ToolUseBlock;

          await onEvent({
            type: "tool_call",
            name: toolBlock.name,
            label: TOOL_LABELS[toolBlock.name] ?? toolBlock.name,
            input: toolBlock.input as Record<string, unknown>,
          });

          // Look up tool in our modular registry
          const executor = toolExecutors[toolBlock.name];
          let resultValue: unknown;
          if (executor) {
            try {
              resultValue = await executor(toolBlock.input, context);
            } catch (err) {
              const errMsg = err instanceof Error ? err.message : String(err);
              console.error(
                `[Agent] Tool execution error (${toolBlock.name}):`,
                errMsg
              );
              resultValue = { error: `Tool execution failed: ${errMsg}` };
            }
          } else {
            console.error(`[Agent] Tool ${toolBlock.name} not found`);
            resultValue = {
              error: `Tool ${toolBlock.name} not found in modular registry.`,
            };
          }

          await onEvent({ type: "tool_result", name: toolBlock.name });

          return {
            type: "tool_result" as const,
            tool_use_id: toolBlock.id,
            content:
              typeof resultValue === "string"
                ? resultValue
                : JSON.stringify(resultValue),
          };
        })
      );

      messages = [
        ...messages,
        { role: "assistant", content: message.content },
        { role: "user", content: toolResults },
      ];

      // Stream the next response (after tool results)
      responseStream = anthropic.messages.stream({
        model: "claude-sonnet-4-6",
        max_tokens: 4096,
        system: CACHED_SYSTEM,
        tools: CACHED_TOOLS,
        messages,
      });

      responseStream.on("text", (text) => {
        // Suppress write errors — client may have disconnected mid-stream
        onEvent({ type: "text_delta", delta: text }).catch(() => {});
      });

      message = await responseStream.finalMessage();
    }

    // Append final assistant response to history
    messages = [...messages, { role: "assistant", content: message.content }];

    const finalText = message.content
      .filter((b) => b.type === "text")
      .map((b) => (b as Anthropic.TextBlock).text)
      .join("");

    await onEvent({
      type: "message",
      content: finalText,
      usage: message.usage,
    });

    // Emit done with compressed history for efficient DB storage
    await onEvent({
      type: "done",
      messages: compressHistoryForStorage(messages),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("[Agent Error]", error);
    await onEvent({ type: "error", message }).catch(() => {});
    throw error;
  }
};
