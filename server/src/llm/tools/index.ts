import { getBalanceTool, getTransactionsTool } from "./wallet";
import { getTokenPriceTool, getGasFeeTool, resolveAddressTool } from "./market";
import { traceSendTokensTool, sendTokensTool, traceSwapTokensTool, swapTokensTool } from "./transfers";
import { getYoVaultsTool, getActiveYieldsTool, getMerklRewardsTool, traceMerklClaimTool, claimYoRewardsTool, traceDepositVaultTool, depositYoVaultTool, traceRedeemVaultTool, redeemVaultTool } from "./vaults";
import { AITool } from "../../types/llm";
import type { Tool } from "@anthropic-ai/sdk/resources/messages";

const registeredTools: AITool[] = [
  getBalanceTool,
  getTransactionsTool,
  getTokenPriceTool,
  getGasFeeTool,
  resolveAddressTool,
  traceSendTokensTool,
  sendTokensTool,
  traceSwapTokensTool,
  swapTokensTool,
  getYoVaultsTool,
  getActiveYieldsTool,
  getMerklRewardsTool,
  traceMerklClaimTool,
  claimYoRewardsTool,
  traceDepositVaultTool,
  depositYoVaultTool,
  traceRedeemVaultTool,
  redeemVaultTool,
];

// Anthropic Tool Definitions
export const agentTools: Tool[] = registeredTools.map(t => t.definition);

// Anthropic Tool Executors
export const toolExecutors = registeredTools.reduce((acc, tool) => {
  acc[tool.definition.name] = tool.execute;
  return acc;
}, {} as Record<string, AITool["execute"]>);