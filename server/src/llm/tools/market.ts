import z from "zod";
import { AgentContext, AITool } from "../../types/llm";
import { CHAIN_NETWORK_MAP, publicClientEth, getPublicClient } from "../../blockchain";
import { formatGwei } from "viem";
import { normalize } from "viem/ens";
import { getCachedPrice, getAllCachedPrices } from "../../services/prices";

// Zod Schema for Token Price
export const getTokenPriceSchema = z.object({
  tokenSymbol: z.string().optional().describe("The token symbol to fetch the price for (e.g., 'ETH', 'USDC'). If omitted, returns all tracked prices."),
});

// Zod Schema for Gas Fee
export const getGasFeeSchema = z.object({
  chain: z.enum(["ethereum", "arbitrum", "base"]).describe("The specific blockchain network to query."),
});

// Zod Schema for Resolve Address
export const resolveAddressSchema = z.object({
  name: z.string().describe("The ENS name (e.g., 'vitalik.eth') or contact name to resolve."),
});

// Anthropic Tool Definition for GetTokenPrice
export const getTokenPriceTool: AITool<z.infer<typeof getTokenPriceSchema>> = {
  definition: {
    name: "get_token_price",
    description: "Fetches current fiat value of a token (in USD) from the server's real-time DefiLlama cache.",
    input_schema: {
      type: "object",
      properties: {
        tokenSymbol: {
          type: "string",
          description: "The token ticker or name (e.g., ETH, USDC, BTC). Omit to get all prices.",
        },
      },
    },
  },
  schema: getTokenPriceSchema,

  execute: async (args, _context: AgentContext) => {
    try {
      if (!args.tokenSymbol) {
         const allPrices = getAllCachedPrices();
         return {
           status: "success",
           data: allPrices,
         };
      }

      const price = getCachedPrice(args.tokenSymbol);
      if (price === undefined) {
        return { status: "error", message: `Could not find cached price for token: ${args.tokenSymbol}` };
      }

      return {
        status: "success",
        data: {
          token: args.tokenSymbol,
          priceUsd: price,
        }
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      return { status: "error", message: `Failed to fetch token price: ${errMsg}` };
    }
  }
};

// Anthropic Tool Definition for GetGasFee
export const getGasFeeTool: AITool<z.infer<typeof getGasFeeSchema>> = {
  definition: {
    name: "get_gas_fee",
    description: "Checks current network congestion and gas fees (Gwei) for a specific chain.",
    input_schema: {
      type: "object",
      properties: {
        chain: {
          type: "string",
          enum: ["ethereum", "arbitrum", "base"],
          description: "The specific blockchain network to query.",
        },
      },
      required: ["chain"],
    },
  },
  schema: getGasFeeSchema,

  execute: async (args, _context: AgentContext) => {
    // Find chainId backwards from network map
    const targetChainId = Number(
      Object.keys(CHAIN_NETWORK_MAP).find(
        (key) => CHAIN_NETWORK_MAP[Number(key)] === args.chain
      )
    );

    if (isNaN(targetChainId)) {
      return { status: "error", message: `Unsupported chain: ${args.chain}` };
    }

    try {
      const pc = getPublicClient(targetChainId);
      const feeData = await pc.estimateFeesPerGas().catch(() => null);
      let gasPrice = await pc.getGasPrice().catch(() => null);

      return {
        status: "success",
        data: {
          network: args.chain,
          gasPriceGwei: gasPrice ? formatGwei(gasPrice) : "Unknown",
          maxFeePerGasGwei: feeData?.maxFeePerGas ? formatGwei(feeData.maxFeePerGas) : "Unknown",
          maxPriorityFeePerGasGwei: feeData?.maxPriorityFeePerGas ? formatGwei(feeData.maxPriorityFeePerGas) : "Unknown",
        }
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      return { status: "error", message: `Failed to fetch gas fee: ${errMsg}` };
    }
  }
};

// Anthropic Tool Definition for ResolveAddress
export const resolveAddressTool: AITool<z.infer<typeof resolveAddressSchema>> = {
  definition: {
    name: "resolve_address",
    description: "Converts an ENS name (like vitalik.eth) into a 0x hex address on Ethereum.",
    input_schema: {
      type: "object",
      properties: {
        name: {
          type: "string",
          description: "The ENS name to resolve (e.g., 'vitalik.eth').",
        },
      },
      required: ["name"],
    },
  },
  schema: resolveAddressSchema,

  execute: async (args, _context: AgentContext) => {
    if (!args.name.includes(".")) {
      return { status: "error", message: "Invalid ENS name format. Provide a domain like 'name.eth'." };
    }

    try {
      const address = await publicClientEth.getEnsAddress({
        name: normalize(args.name),
      });

      if (!address) {
        return { status: "error", message: `Could not resolve ENS name: ${args.name}` };
      }

      return {
        status: "success",
        data: {
          ensName: args.name,
          address: address,
        }
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      return { status: "error", message: `Failed to resolve ENS name: ${errMsg}` };
    }
  }
};
