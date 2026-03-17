import { Tool } from "@anthropic-ai/sdk/resources";
import z from "zod";    

export interface AgentContext {
  smartWalletAddress: string;
  userId?: string;
}

export interface AITool<T = any> {
  definition: Tool;
  schema: z.ZodType<T>;
  execute: (args: T, context: AgentContext) => Promise<any>;
}