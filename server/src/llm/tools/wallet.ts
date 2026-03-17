import z from "zod";
import { AgentContext, AITool } from "../../types/llm";
import { CHAIN_NETWORK_MAP, getAlchemyAssetTransfers, SUPPORTED_CHAIN_IDS } from "../../blockchain";
import { getUserBalances } from "../../yo";
import { getCachedPrice } from "../../services/prices";

// Zod Schema for GetBalance
export const getBalanceSchema = z.object({
  chain: z.enum(["ethereum", "arbitrum", "base"]).optional(),
  tokenSymbol: z.string().optional(),
});

// Anthropic Tool Definition for GetBalance
export const getBalanceTool: AITool<z.infer<typeof getBalanceSchema>> = {
  definition: {
    name: "get_balance",
    description: "Retrieves the user's cryptocurrency wallet balances. If the user does not specify a network or token, leave parameters empty to fetch all balances.",
    input_schema: {
      type: "object",
      properties: {
        chain: {
          type: "string",
          enum: ["ethereum", "arbitrum", "optimism", "base"],
          description: "The specific blockchain network to query. Populate only if explicitly mentioned by the user.",
        },
        tokenSymbol: {
          type: "string",
          description: "The specific token ticker (e.g., USDC, ETH, ARB). Populate only if explicitly mentioned.",
        }
      }
    }
  },
  schema: getBalanceSchema,
  
  execute: async (args, context: AgentContext) => {
    const userWallet = context.smartWalletAddress;
    
    if (!userWallet) {
      return { status: "error", message: "User wallet address not available in context." };
    }
    
    // Call the yo.ts shared method which uses viem under the hood for multicall reads
    const chainBalances = await getUserBalances(userWallet as `0x${string}`);
    
    // Optionally filter by chain if specified
    let filteredBalances = chainBalances;
    if (args.chain) {
      filteredBalances = chainBalances.filter(c => c.network === args.chain);
    }
    
    // Optionally filter tokens if specified
    if (args.tokenSymbol) {
      filteredBalances = filteredBalances.map(chainData => ({
        ...chainData,
        tokens: chainData.tokens.filter(t => 
          t.symbol.toLowerCase() === args.tokenSymbol!.toLowerCase()
        )
      }));
    }

    // Strip raw fields and filter dust. Include USD value so Claude can show portfolio worth.
    const slimBalances = filteredBalances
      .map((chain) => {
        const tokens: { symbol: string; balance: string; usd: string }[] = [];

        // Native ETH
        const nativeAmt = parseFloat(chain.nativeBalanceFormatted);
        if (nativeAmt > 0) {
          const ethPrice = getCachedPrice("eth") ?? 0;
          const nativeUsd = nativeAmt * ethPrice;
          if (nativeUsd >= 0.01) {
            tokens.push({
              symbol: chain.nativeBalanceSymbol,
              balance: chain.nativeBalanceFormatted,
              usd: `$${nativeUsd.toFixed(2)}`,
            });
          }
        }

        // ERC-20 tokens
        for (const t of chain.tokens) {
          const amt = parseFloat(t.balanceFormatted);
          if (amt > 0) {
            const price = getCachedPrice(t.symbol) ?? 0;
            const usdValue = amt * price;
            // Always show YO token regardless of USD value (non-transferable reward token)
            const isYoToken = t.symbol.toUpperCase() === "YO";
            if (isYoToken || usdValue >= 0.01) {
              tokens.push({
                symbol: t.symbol,
                balance: t.balanceFormatted,
                usd: usdValue >= 0.01 ? `$${usdValue.toFixed(2)}` : "—",
              });
            }
          }
        }

        return { network: chain.network, tokens };
      })
      .filter((chain) => chain.tokens.length > 0);

    const walletShort = `${userWallet.slice(0, 6)}...${userWallet.slice(-4)}`;
    return {
      status: "success",
      // Compact data for Claude's reasoning (balance checks, gas deductions, etc.)
      balances: slimBalances,
      // UI display tag — stripped from history after this turn, Claude echoes it in response
      display: `<wallet-overview wallet="${walletShort}" data="${encodeURIComponent(JSON.stringify(slimBalances))}" />`,
    };
  }
};

// Zod Schema for Transactions
export const getTransactionsSchema = z.object({
  chain: z.enum(["ethereum", "arbitrum", "base"]).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  txHash: z.string().optional(),
  limit: z.number().optional().default(10),
});

// Anthropic Tool Definition for GetTransactions
export const getTransactionsTool: AITool<z.infer<typeof getTransactionsSchema>> = {
  definition: {
    name: "get_transactions",
    description: "Retrieves the user's transaction history within the Rover app. Can filter by chain, date ranges, or a specific transaction hash.",
    input_schema: {
      type: "object",
      properties: {
        chain: {
          type: "string",
          enum: ["ethereum", "arbitrum", "base"],
          description: "Filter by specific blockchain network.",
        },
        startDate: {
          type: "string",
          description: "ISO date string to filter transactions from. E.g., '2025-01-01T00:00:00Z'. Include only if explicitly requested.",
        },
        endDate: {
          type: "string",
          description: "ISO date string to filter transactions up to. E.g., '2025-12-31T23:59:59Z'. Include only if explicitly requested.",
        },
        txHash: {
          type: "string",
          description: "Filter by a specific transaction hash.",
        },
        limit: {
          type: "number",
          description: "Number of transactions to fetch (default: 10).",
        }
      }
    }
  },
  schema: getTransactionsSchema,

  execute: async (args, context: AgentContext) => {
    const userWallet = context.smartWalletAddress as `0x${string}`;

    if (!userWallet) {
      return { status: "error", message: "User is not authenticated or wallet address is missing." };
    }

    let targetChainIds = [...SUPPORTED_CHAIN_IDS] as number[];

    if (args.chain) {
      const foundChainId = Number(
        Object.keys(CHAIN_NETWORK_MAP).find(
          (key) => CHAIN_NETWORK_MAP[Number(key)] === args.chain
        )
      );
      if (!isNaN(foundChainId)) {
        targetChainIds = [foundChainId];
      } else {
        return { status: "error", message: `Unsupported chain: ${args.chain}` };
      }
    }

    try {
      const allTransfers = await Promise.all(
        targetChainIds.map(async (chainId) => {
          try {
            const transfers = await getAlchemyAssetTransfers(chainId, userWallet);
            return transfers.map(t => ({
              ...t,
              network: CHAIN_NETWORK_MAP[chainId],
              chainId
            }));
          } catch (e) {
            console.error(`Failed to fetch transfers for chain ${chainId}:`, e);
            return [];
          }
        })
      );

      let flatTransfers = allTransfers.flat();

      // Filter by txHash if provided
      if (args.txHash) {
        flatTransfers = flatTransfers.filter(t => t.hash.toLowerCase() === args.txHash!.toLowerCase());
      }

      // Filter by date ranges
      if (args.startDate) {
        const start = new Date(args.startDate).getTime();
        if (!isNaN(start)) {
          flatTransfers = flatTransfers.filter(t => new Date(t.metadata.blockTimestamp).getTime() >= start);
        }
      }

      if (args.endDate) {
        const end = new Date(args.endDate).getTime();
        if (!isNaN(end)) {
          flatTransfers = flatTransfers.filter(t => new Date(t.metadata.blockTimestamp).getTime() <= end);
        }
      }

      // Sort globally by timestamp descending
      flatTransfers.sort((a, b) => {
        const timeA = new Date(a.metadata.blockTimestamp).getTime();
        const timeB = new Date(b.metadata.blockTimestamp).getTime();
        return timeB - timeA;
      });

      // Apply limit
      const limitedTransfers = flatTransfers.slice(0, args.limit ?? 10);

      const formattedTxs = limitedTransfers.map(tx => {
        const isSend = tx.from.toLowerCase() === userWallet.toLowerCase();
        return {
          network: tx.network,
          action: isSend ? "sent" : "received",
          asset: tx.asset || "Unknown",
          amount: tx.value,
          from: tx.from,
          to: tx.to,
          txHash: tx.hash,
          timestamp: tx.metadata.blockTimestamp,
        };
      });

      return {
        status: "success",
        walletInfo: `Data for ${userWallet.slice(0,6)}...${userWallet.slice(-4)}`,
        data: formattedTxs.length > 0 ? formattedTxs : "No recent transactions found on-chain.",
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      return { status: "error", message: `Failed to fetch transactions from blockchain: ${errMsg}` };
    }
  }
};

