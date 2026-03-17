import z from "zod";
import { AgentContext, AITool } from "../../types/llm";
import { CHAIN_NETWORK_MAP, SUPPORTED_CHAIN_IDS } from "../../blockchain";
import { executeWithSessionKey } from "../../services/session-key";
import {
  formatUnits,
  parseUnits,
  encodeFunctionData,
  erc20Abi,
  type Address,
  type Hex,
} from "viem";
import {
  getYoClient,
  getVaultSnapshot,
  getVault,
  getUserBalances,
  CONSUMER_VAULTS,
  getUnderlyingAddress,
} from "../../yo";
import { db } from "../../db";
import { transactions } from "../../db/schema";
import { eq, and } from "drizzle-orm";
import { getActiveSessionKey } from "../../services/session-key";
import { resolvePaymasterToken } from "../../services/paymaster";
import { getCachedPrice } from "../../services/prices";
import { getPublicClient } from "../../blockchain";

// -------------------------------------------------------------------------
// get_yo_vaults: Lists available vaults to deposit into.
// -------------------------------------------------------------------------
export const getYoVaultsSchema = z.object({
  chain: z
    .enum(["ethereum", "arbitrum", "base"])
    .optional()
    .describe("Filter vaults by network"),
  symbol: z
    .string()
    .optional()
    .describe(
      "Filter by vault symbol, e.g. 'GOLD', 'ETH', 'USD'. Do not include the 'yo' prefix."
    ),
});

export const getYoVaultsTool: AITool<z.infer<typeof getYoVaultsSchema>> = {
  definition: {
    name: "get_yo_vaults",
    description:
      "Lists available YO Protocol vaults (APY, TVL). Use this when the user asks what vaults exist or what the yield is. Use the 'symbol' param when the user asks about a specific vault (e.g. 'yoGOLD' → symbol: 'GOLD').",
    input_schema: {
      type: "object",
      properties: {
        chain: { type: "string", enum: ["ethereum", "arbitrum", "base"] },
        symbol: {
          type: "string",
          description:
            "e.g. GOLD, ETH, USD, BTC, EUR. Do not include the 'yo' prefix.",
        },
      },
    },
  },
  schema: getYoVaultsSchema,
  execute: async (args, _context: AgentContext) => {
    let targetChainIds = [...SUPPORTED_CHAIN_IDS] as number[];
    if (args.chain) {
      const foundChainId = Number(
        Object.keys(CHAIN_NETWORK_MAP).find(
          (key) => CHAIN_NETWORK_MAP[Number(key)] === args.chain
        )
      );
      if (!isNaN(foundChainId)) targetChainIds = [foundChainId];
      else
        return { status: "error", message: `Unsupported chain: ${args.chain}` };
    }

    // Normalize symbol filter: strip "yo" prefix if present, uppercase
    const symbolFilter = args.symbol
      ? args.symbol.toUpperCase().replace(/^YO/, "")
      : null;

    try {
      const results = await Promise.all(
        targetChainIds.map(async (chainId) => {
          const client = getYoClient(chainId);
          const vaultConfigs = client.getVaults().filter((v) => {
            if (!symbolFilter) return true;
            // Match e.g. symbolFilter="GOLD" against vault symbol "yoGOLD"
            return v.symbol.toUpperCase().replace(/^YO/, "") === symbolFilter;
          });

          if (vaultConfigs.length === 0) return null;

          const snapshots = await Promise.all(
            vaultConfigs.map((v) =>
              getVaultSnapshot(chainId, v.address).catch(() => null)
            )
          );

          const vaults = snapshots.filter(Boolean).map((s) => {
            const internalSymbol = s?.shareAsset?.symbol
              .toLowerCase()
              .replace("yo", "");
            const price = getCachedPrice(internalSymbol || "usd") || 1;
            const tvlNum = parseFloat(s?.stats?.tvl?.formatted || "0");
            const tvlUsd = (tvlNum * price).toLocaleString("en-US", {
              maximumFractionDigits: 0,
            });

            return {
              symbol: s?.shareAsset?.symbol,
              tvl: `$${tvlUsd}`,
              apy7d: s?.stats?.yield?.["7d"]
                ? `${Number(s.stats.yield["7d"]).toFixed(2)}%`
                : "Unknown",
              apy30d: s?.stats?.yield?.["30d"]
                ? `${Number(s.stats.yield["30d"]).toFixed(2)}%`
                : "Unknown",
              merklApr: s?.stats?.merklRewardYield
                ? `${Number(s.stats.merklRewardYield).toFixed(2)}%`
                : null,
              pools: s?.stats?.protocolStats
                ?.slice(0, 3)
                .map((p) => `${p.protocol} (${p.allocation.formatted}%)`)
                .join(", "),
            };
          });

          if (vaults.length === 0) return null;
          return { network: CHAIN_NETWORK_MAP[chainId], vaults };
        })
      );

      const filtered = results.filter(Boolean);
      if (filtered.length === 0) {
        return {
          status: "error",
          message: `No vaults found${symbolFilter ? ` for symbol: yo${symbolFilter}` : ""}`,
        };
      }

      return {
        status: "success",
        display: `<vault-list data="${encodeURIComponent(JSON.stringify(filtered))}" />`,
      };
    } catch (err) {
      return {
        status: "error",
        message: `Failed to fetch vaults: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

// -------------------------------------------------------------------------
// get_active_yields: Shows current active positions and accrued rewards.
// -------------------------------------------------------------------------
export const getActiveYieldsSchema = z.object({});

export const getActiveYieldsTool: AITool<
  z.infer<typeof getActiveYieldsSchema>
> = {
  definition: {
    name: "get_active_yields",
    description:
      "Fetches the user's current YO vault positions, current underlying value, APY, and accumulated YO rewards.",
    input_schema: { type: "object", properties: {} },
  },
  schema: getActiveYieldsSchema,
  execute: async (_args, context: AgentContext) => {
    const userWallet = context.smartWalletAddress as `0x${string}`;
    if (!userWallet)
      return { status: "error", message: "User not authenticated" };

    try {
      // Fetch balances and Merkl YO rewards in parallel
      const [balances, merklData] = await Promise.all([
        getUserBalances(userWallet),
        fetch(
          `${MERKL_API_BASE}/users/${userWallet}/rewards?chainId=${SUPPORTED_CHAIN_IDS.join(",")}`,
          {
            headers: { Accept: "application/json" },
          }
        )
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => []),
      ]);

      // Sum total claimable YO across all chains
      let totalYoClaimable = 0;
      for (const chainData of merklData as any[]) {
        const yoReward = (chainData.rewards || []).find(
          (r: any) =>
            r.token?.address?.toLowerCase() ===
              YO_TOKEN_ADDRESS.toLowerCase() ||
            r.token?.symbol?.toUpperCase() === "YO"
        );
        if (yoReward) {
          const decimals = yoReward.token?.decimals ?? 18;
          const amount = BigInt(yoReward.amount || "0");
          const claimed = BigInt(yoReward.claimed || "0");
          const claimable = amount > claimed ? amount - claimed : 0n;
          totalYoClaimable += parseFloat(formatUnits(claimable, decimals));
        }
      }

      const positions: any[] = [];

      for (const chain of balances) {
        for (const token of chain.tokens) {
          const isYoToken = CONSUMER_VAULTS.some(
            (v) => v.symbol === token.symbol
          );
          if (!isYoToken || parseFloat(token.balanceFormatted) === 0) continue;

          try {
            const yoClient = getYoClient(chain.chainId);
            const vaultConf = getVault(token.symbol.replace("yo", "")); // e.g. yoUSD -> USD
            const [expectedAssets, snapshot] = await Promise.all([
              yoClient.quotePreviewRedeem(
                vaultConf.address,
                BigInt(token.balance)
              ),
              getVaultSnapshot(chain.chainId, vaultConf.address).catch(
                () => null
              ),
            ]);

            const underlyingAmount = formatUnits(
              expectedAssets,
              vaultConf.underlying.decimals
            );
            const apy7d = snapshot?.stats?.yield?.["7d"]
              ? `${Number(snapshot.stats.yield["7d"]).toFixed(2)}%`
              : null;
            const merklApr = snapshot?.stats?.merklRewardYield
              ? `${Number(snapshot.stats.merklRewardYield).toFixed(2)}%`
              : null;

            // Calculate P&L from confirmed DB transactions
            const txRows = context.userId
              ? await db
                  .select()
                  .from(transactions)
                  .where(
                    and(
                      eq(transactions.userId, context.userId),
                      eq(transactions.chainId, chain.chainId),
                      eq(transactions.vaultSymbol, token.symbol),
                      eq(transactions.status, "confirmed")
                    )
                  )
              : [];
            let netDeposited = 0;
            for (const row of txRows) {
              const amt = parseFloat(row.amount) || 0;
              if (row.type === "deposit") netDeposited += amt;
              else if (row.type === "redeem") netDeposited -= amt;
            }
            const currentValue = parseFloat(underlyingAmount);
            const profit = netDeposited > 0 ? currentValue - netDeposited : null;
            const profitPct =
              profit !== null && netDeposited > 0
                ? ((profit / netDeposited) * 100).toFixed(2)
                : null;

            positions.push({
              network: chain.network,
              vaultSymbol: token.symbol,
              underlyingSymbol: vaultConf.underlying.symbol,
              underlyingAmount,
              apy7d,
              merklApr,
              netDeposited: netDeposited > 0 ? netDeposited.toFixed(4) : null,
              profit: profit !== null ? profit.toFixed(4) : null,
              profitPct,
            });
          } catch {
            positions.push({
              network: chain.network,
              vaultSymbol: token.symbol,
              underlyingSymbol: "Unknown",
              underlyingAmount: "0",
              apy7d: null,
              merklApr: null,
            });
          }
        }
      }

      if (positions.length === 0)
        return { status: "success", data: "No active yield positions found." };

      const payload = {
        positions,
        totalYoClaimable: totalYoClaimable.toFixed(4),
      };
      return {
        status: "success",
        display: `<active-deposits data="${encodeURIComponent(JSON.stringify(payload))}" />`,
      };
    } catch (err) {
      return {
        status: "error",
        message: `Failed to fetch active yields: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

// -------------------------------------------------------------------------
// get_yo_merkl_rewards: Shows accumulated YO token rewards via Merkl.
// -------------------------------------------------------------------------
const YO_TOKEN_ADDRESS = "0x1925450f5e5fb974b0aae1f3408cf5286fbd1a72";
const MERKL_API_BASE = "https://api.merkl.xyz/v4";

export const getMerklRewardsSchema = z.object({
  chain: z
    .enum(["ethereum", "arbitrum", "base"])
    .optional()
    .describe("Filter by chain. Defaults to all supported chains."),
});

export const getMerklRewardsTool: AITool<
  z.infer<typeof getMerklRewardsSchema>
> = {
  definition: {
    name: "get_yo_merkl_rewards",
    description:
      "Fetches the user's accumulated YO token rewards distributed via Merkl for their yoVault positions. Use this when the user asks how many YO tokens they have earned, their Merkl rewards, or their YO reward balance.",
    input_schema: {
      type: "object",
      properties: {
        chain: {
          type: "string",
          enum: ["ethereum", "arbitrum", "base"],
          description: "Filter by chain. Omit to fetch all chains.",
        },
      },
    },
  },
  schema: getMerklRewardsSchema,
  execute: async (args, context: AgentContext) => {
    const userWallet = context.smartWalletAddress as string;
    if (!userWallet)
      return { status: "error", message: "User not authenticated" };

    let chainIds: number[] = [...SUPPORTED_CHAIN_IDS];
    if (args.chain) {
      const found = Number(
        Object.keys(CHAIN_NETWORK_MAP).find(
          (k) => CHAIN_NETWORK_MAP[Number(k)] === args.chain
        )
      );
      if (isNaN(found))
        return { status: "error", message: `Unsupported chain: ${args.chain}` };
      chainIds = [found];
    }

    try {
      const url = `${MERKL_API_BASE}/users/${userWallet}/rewards?chainId=${chainIds.join(",")}`;
      const res = await fetch(url, { headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error(`Merkl API error: ${res.status}`);

      const data: any[] = await res.json();

      // Build a lookup map: vault address (lowercase) → vault symbol (e.g. "yoUSD")
      const vaultAddressMap: Record<string, string> = {};
      for (const vault of CONSUMER_VAULTS) {
        vaultAddressMap[vault.address.toLowerCase()] = vault.symbol;
      }

      // Extract the first 0x address from a reason string that matches a known vault
      const resolveVaultSymbol = (reason: string): string | null => {
        const matches = reason.match(/0x[a-fA-F0-9]{40}/g) || [];
        for (const addr of matches) {
          const symbol = vaultAddressMap[addr.toLowerCase()];
          if (symbol) return symbol;
        }
        return null;
      };

      const results: {
        chain: string;
        claimable: string;
        pending: string;
        claimed: string;
        breakdowns: {
          symbol: string | null;
          campaignId: string;
          amount: string;
        }[];
      }[] = [];

      for (const chainData of data) {
        const chainId = chainData.chain?.id;
        const networkName = CHAIN_NETWORK_MAP[chainId] || `chain-${chainId}`;
        const rewards: any[] = chainData.rewards || [];

        const yoReward = rewards.find(
          (r) =>
            r.token?.address?.toLowerCase() ===
              YO_TOKEN_ADDRESS.toLowerCase() ||
            r.token?.symbol?.toUpperCase() === "YO"
        );
        if (!yoReward) continue;

        const decimals = yoReward.token?.decimals ?? 18;
        const amount = BigInt(yoReward.amount || "0");
        const pending = BigInt(yoReward.pending || "0");
        const claimed = BigInt(yoReward.claimed || "0");
        const claimable = amount > claimed ? amount - claimed : 0n;

        // Skip chains with no activity at all
        if (amount === 0n && pending === 0n) continue;

        const fmt = (v: bigint) => Number(formatUnits(v, decimals)).toFixed(4);

        const breakdowns = (yoReward.breakdowns || [])
          .slice(0, 5)
          .map((b: any) => ({
            symbol: resolveVaultSymbol(b.reason || ""),
            campaignId: (b.campaignId as string) || "",
            amount: fmt(BigInt(b.amount || b.earned || "0")),
          }));

        results.push({
          chain: networkName,
          claimable: fmt(claimable),
          pending: fmt(pending),
          claimed: fmt(claimed),
          breakdowns,
        });
      }

      if (results.length === 0) {
        return {
          status: "success",
          data: "No YO rewards found. Rewards accumulate from active yoVault positions and are distributed by Merkl.",
        };
      }

      return {
        status: "success",
        display: `<merkl-rewards data="${encodeURIComponent(JSON.stringify(results))}" />`,
      };
    } catch (err) {
      return {
        status: "error",
        message: `Failed to fetch Merkl rewards: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

// -------------------------------------------------------------------------
// trace_deposit_vault & deposit_yo_vault
// -------------------------------------------------------------------------
export const depositVaultSchema = z.object({
  chain: z
    .enum(["ethereum", "arbitrum", "base"])
    .describe("Network to deposit on"),
  vaultSymbol: z
    .string()
    .describe(
      "Vault to deposit into (e.g. 'USD' for yoUSD). Do not include 'yo' prefix."
    ),
  amount: z
    .string()
    .describe("Amount to deposit in human-readable format (e.g. '100')"),
  recipient: z
    .string()
    .optional()
    .describe("Recipient address (defaults to user smart wallet)"),
});

export const traceDepositVaultTool: AITool<z.infer<typeof depositVaultSchema>> =
  {
    definition: {
      name: "trace_deposit_vault",
      description:
        "Preview a deposit into a YO vault. MUST be called BEFORE deposit_yo_vault so the user can see expected shares and APY.",
      input_schema: {
        type: "object",
        properties: {
          chain: { type: "string", enum: ["ethereum", "arbitrum", "base"] },
          vaultSymbol: {
            type: "string",
            description: "e.g. USD, ETH, BTC, EUR, GOLD",
          },
          amount: { type: "string" },
        },
        required: ["chain", "vaultSymbol", "amount"],
      },
    },
    schema: depositVaultSchema,
    execute: async (args, context: AgentContext) => {
      if (!context.smartWalletAddress)
        return { status: "error", message: "User not authenticated" };

      const chainId = Number(
        Object.keys(CHAIN_NETWORK_MAP).find(
          (k) => CHAIN_NETWORK_MAP[Number(k)] === args.chain
        )
      );
      if (isNaN(chainId))
        return { status: "error", message: "Unsupported chain" };

      try {
        const yoClient = getYoClient(chainId);
        const vault = getVault(args.vaultSymbol);
        const parsedAmount = parseUnits(args.amount, vault.underlying.decimals);

        // Check that the user has enough of the underlying token to deposit
        const underlyingAddr = getUnderlyingAddress(vault, chainId) as Address;
        const pc = getPublicClient(chainId);
        const tokenBalance = await pc.readContract({
          address: underlyingAddr,
          abi: erc20Abi,
          functionName: "balanceOf",
          args: [context.smartWalletAddress as Address],
        });
        if (tokenBalance < parsedAmount) {
          const available = formatUnits(
            tokenBalance,
            vault.underlying.decimals
          );
          return {
            status: "error",
            message: `Insufficient ${vault.underlying.symbol} balance. Available: ${available} ${vault.underlying.symbol}. Use this exact amount or less.`,
          };
        }

        const [expectedShares, , snapshot] = await Promise.all([
          yoClient.quotePreviewDeposit(vault.address, parsedAmount),
          yoClient.getVaultState(vault.address),
          getVaultSnapshot(chainId, vault.address).catch(() => null),
        ]);

        const ethUsd = getCachedPrice("eth") || 0;
        const gasPriceWei = await pc.getGasPrice().catch(() => 100000000n);
        const estGas = chainId === 1 ? 500_000n : 300_000n;
        const txCostEth = formatUnits(gasPriceWei * estGas, 18);
        const feeUsd = parseFloat(txCostEth) * ethUsd;

        const paymasterOpt = await resolvePaymasterToken(
          context.smartWalletAddress as Address,
          chainId,
          feeUsd
        );

        const apyText = snapshot
          ? `${Number(snapshot.stats.yield["7d"] || 0).toFixed(2)}% Base + ${Number(snapshot.stats.merklRewardYield || 0).toFixed(2)}% $YO`
          : "Unknown";

        const internalSymbol = vault.symbol.toLowerCase().replace("yo", "");
        const price = getCachedPrice(internalSymbol || "usd") || 1;
        const tvlNum = parseFloat(snapshot?.stats?.tvl?.formatted || "0");
        const tvlUsd = (tvlNum * price).toLocaleString("en-US", {
          maximumFractionDigits: 0,
        });
        const tvlText = snapshot?.stats?.tvl?.formatted
          ? `$${tvlUsd}`
          : "Unknown";

        const rateNum = Number(parsedAmount) / Number(expectedShares);
        const exchangeRateReadable =
          isFinite(rateNum) && rateNum > 0 ? rateNum.toFixed(4) : "1.0000";

        return {
          status: "success",
          trace: `<transaction-preview action="deposit" network="${args.chain}" vault="${vault.symbol}" depositAsset="${vault.underlying.symbol}" depositAmount="${args.amount}" expectedShares="${Number(formatUnits(expectedShares, vault.underlying.decimals)).toFixed(5)}" exchangeRate="1 ${vault.symbol} = ${exchangeRateReadable} ${vault.underlying.symbol}" vaultApy="${apyText}" vaultTvl="${tvlText}" gasFeeUsd="${feeUsd > 0 ? feeUsd.toFixed(4) : "Unknown"}" paymasterToken="${paymasterOpt.symbol}" />`,
        };
      } catch (err) {
        return {
          status: "error",
          message: `Deposit simulation failed: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
    },
  };

export const depositYoVaultTool: AITool<z.infer<typeof depositVaultSchema>> = {
  definition: {
    name: "deposit_yo_vault",
    description:
      "Executes a deposit into a YO vault via session keys. ONLY call AFTER user has explicitly approved the trace_deposit_vault preview.",
    input_schema: {
      type: "object",
      properties: {
        chain: { type: "string", enum: ["ethereum", "arbitrum", "base"] },
        vaultSymbol: { type: "string" },
        amount: { type: "string" },
      },
      required: ["chain", "vaultSymbol", "amount"],
    },
  },
  schema: depositVaultSchema,
  execute: async (args, context: AgentContext) => {
    const userId = context.userId;
    if (!userId || !context.smartWalletAddress)
      return { status: "error", message: "User not authenticated" };

    const chainId = Number(
      Object.keys(CHAIN_NETWORK_MAP).find(
        (k) => CHAIN_NETWORK_MAP[Number(k)] === args.chain
      )
    );

    const sessionKey = await getActiveSessionKey(userId, chainId);
    if (!sessionKey) {
      return {
        status: "error",
        message:
          "User doesn't have an active session key. Terminate the process and strictly tell the user to create a new session key from the wallet's settings at the top right corner of the website.",
      };
    }
    try {
      const vault = getVault(args.vaultSymbol);
      const parsedAmount = parseUnits(args.amount, vault.underlying.decimals);
      const yoClient = getYoClient(chainId);
      const recipient = (args.recipient ||
        context.smartWalletAddress) as Address;

      // Check underlying token balance before submitting
      const underlyingAddr = getUnderlyingAddress(vault, chainId) as Address;
      const pc = getPublicClient(chainId);
      const tokenBalance = await pc.readContract({
        address: underlyingAddr,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [recipient],
      });
      if (tokenBalance < parsedAmount) {
        const available = formatUnits(tokenBalance, vault.underlying.decimals);
        return {
          status: "error",
          message: `Insufficient ${vault.underlying.symbol} balance. Available: ${available} ${vault.underlying.symbol}.`,
        };
      }

      // Create transaction call data (approve + deposit)
      const depositTx = await yoClient.prepareDeposit({
        vault: vault.address as Address,
        amount: parsedAmount,
        recipient,
      });

      const calls: { to: Address; data: Hex; value: bigint }[] = [
        {
          to: underlyingAddr,
          data: encodeFunctionData({
            abi: erc20Abi,
            functionName: "approve",
            args: [depositTx.to, parsedAmount],
          }),
          value: 0n,
        },
        {
          to: depositTx.to,
          data: depositTx.data,
          value: depositTx.value,
        },
      ];

      const paymasterOpt = await resolvePaymasterToken(
        context.smartWalletAddress as Address,
        chainId,
        0.5
      );

      const [txRecord] = await db
        .insert(transactions)
        .values({
          userId,
          chainId,
          type: "deposit",
          vaultSymbol: vault.symbol,
          amount: args.amount,
          status: "pending",
        })
        .returning({ id: transactions.id });

      try {
        const result = await executeWithSessionKey(
          userId,
          chainId,
          calls,
          paymasterOpt.address ?? undefined
        );

        await db
          .update(transactions)
          .set({
            txHash: result.txHash,
            status: "confirmed",
            details: { userOpHash: result.userOpHash },
          })
          .where(eq(transactions.id, txRecord.id));

        return {
          status: "success",
          display: `<tx-receipt action="deposited" network="${args.chain}" txHash="${result.txHash}" amount="${args.amount}" vault="${vault.symbol.replace(/^yo/i, "")}" />`,
        };
      } catch (execErr) {
        const errMsg =
          execErr instanceof Error ? execErr.message : String(execErr);
        await db
          .update(transactions)
          .set({ status: "failed", details: { error: errMsg } })
          .where(eq(transactions.id, txRecord.id));
        throw execErr;
      }
    } catch (err) {
      return {
        status: "error",
        message: `Deposit failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

// -------------------------------------------------------------------------
// trace_redeem_vault & redeem_vault
// -------------------------------------------------------------------------
export const redeemVaultSchema = z.object({
  chain: z
    .enum(["ethereum", "arbitrum", "base"])
    .describe("Network to redeem from"),
  vaultSymbol: z
    .string()
    .describe(
      "Vault to redeem from (e.g. 'USD' for yoUSD). Do not include 'yo' prefix."
    ),
  shares: z
    .string()
    .describe("Amount of shares to redeem in human-readable format"),
  recipient: z
    .string()
    .optional()
    .describe("Recipient address (defaults to user smart wallet)"),
});

export const traceRedeemVaultTool: AITool<z.infer<typeof redeemVaultSchema>> = {
  definition: {
    name: "trace_redeem_vault",
    description:
      "Preview a redeem from a YO vault. MUST be called BEFORE redeem_vault so the user can see expected assets back.",
    input_schema: {
      type: "object",
      properties: {
        chain: { type: "string", enum: ["ethereum", "arbitrum", "base"] },
        vaultSymbol: { type: "string", description: "e.g. USD, ETH, BTC" },
        shares: { type: "string" },
      },
      required: ["chain", "vaultSymbol", "shares"],
    },
  },
  schema: redeemVaultSchema,
  execute: async (args, context: AgentContext) => {
    if (!context.smartWalletAddress)
      return { status: "error", message: "User not authenticated" };

    const chainId = Number(
      Object.keys(CHAIN_NETWORK_MAP).find(
        (k) => CHAIN_NETWORK_MAP[Number(k)] === args.chain
      )
    );
    if (isNaN(chainId))
      return { status: "error", message: "Unsupported chain" };

    try {
      const yoClient = getYoClient(chainId);
      const vault = getVault(args.vaultSymbol);
      const parsedShares = parseUnits(args.shares, vault.underlying.decimals);

      // Check yoVault share balance before simulating
      const pc = getPublicClient(chainId);
      const shareBalance = await pc.readContract({
        address: vault.address as Address,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [context.smartWalletAddress as Address],
      });
      if (shareBalance < parsedShares) {
        const available = formatUnits(shareBalance, vault.underlying.decimals);
        return {
          status: "error",
          message: `Insufficient ${vault.symbol} shares. Available: ${available} ${vault.symbol}. Use this exact amount or less.`,
        };
      }

      const [expectedAssets, state] = await Promise.all([
        yoClient.quotePreviewRedeem(vault.address, parsedShares),
        yoClient.getVaultState(vault.address),
      ]);

      const isInstant = state.totalAssets >= expectedAssets;

      const ethUsd = getCachedPrice("eth") || 0;
      const gasPriceWei = await pc.getGasPrice().catch(() => 100000000n);
      const estGas = chainId === 1 ? 550_000n : 350_000n;
      const txCostEth = formatUnits(gasPriceWei * estGas, 18);
      const feeUsd = parseFloat(txCostEth) * ethUsd;

      const paymasterOpt = await resolvePaymasterToken(
        context.smartWalletAddress as Address,
        chainId,
        feeUsd
      );

      const rateNum = Number(expectedAssets) / Number(parsedShares);
      const exchangeRateReadable =
        isFinite(rateNum) && rateNum > 0 ? rateNum.toFixed(4) : "1.0000";

      return {
        status: "success",
        trace: `<transaction-preview action="redeem" network="${args.chain}" vault="${vault.symbol}" redeemShares="${args.shares}" expectedAssets="${Number(formatUnits(expectedAssets, vault.underlying.decimals)).toFixed(5)}" token="${vault.underlying.symbol}" exchangeRate="1 ${vault.symbol} = ${exchangeRateReadable} ${vault.underlying.symbol}" fulfillment="${isInstant ? "Instant" : "Queued (up to 24h as liquidty needs to be unbound)"}" gasFeeUsd="${feeUsd > 0 ? feeUsd.toFixed(4) : "Unknown"}" paymasterToken="${paymasterOpt.symbol}" />`,
      };
    } catch (err) {
      return {
        status: "error",
        message: `Redeem simulation failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

export const redeemVaultTool: AITool<z.infer<typeof redeemVaultSchema>> = {
  definition: {
    name: "redeem_vault",
    description:
      "Executes a redemption from a YO vault. ONLY call AFTER user has explicitly approved the trace_redeem_vault preview.",
    input_schema: {
      type: "object",
      properties: {
        chain: { type: "string", enum: ["ethereum", "arbitrum", "base"] },
        vaultSymbol: { type: "string" },
        shares: { type: "string" },
      },
      required: ["chain", "vaultSymbol", "shares"],
    },
  },
  schema: redeemVaultSchema,
  execute: async (args, context: AgentContext) => {
    const userId = context.userId;
    if (!userId || !context.smartWalletAddress)
      return { status: "error", message: "User not authenticated" };

    const chainId = Number(
      Object.keys(CHAIN_NETWORK_MAP).find(
        (k) => CHAIN_NETWORK_MAP[Number(k)] === args.chain
      )
    );

    const sessionKey = await getActiveSessionKey(userId, chainId);
    if (!sessionKey) {
      return {
        status: "error",
        message:
          "User doesn't have an active session key. Terminate the process and strictly tell the user to create a new session key from the wallet's settings at the top right corner of the website.",
      };
    }

    try {
      const vault = getVault(args.vaultSymbol);
      const parsedShares = parseUnits(args.shares, vault.underlying.decimals);
      const yoClient = getYoClient(chainId);
      const recipient = (args.recipient ||
        context.smartWalletAddress) as Address;

      // Check yoVault share balance before submitting
      const pc = getPublicClient(chainId);
      const shareBalance = await pc.readContract({
        address: vault.address as Address,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [recipient],
      });
      if (shareBalance < parsedShares) {
        const available = formatUnits(shareBalance, vault.underlying.decimals);
        return {
          status: "error",
          message: `Insufficient ${vault.symbol} shares. Available: ${available} ${vault.symbol}.`,
        };
      }

      const redeemTx = await yoClient.prepareRedeem({
        vault: vault.address as Address,
        shares: parsedShares,
        recipient,
      });
      // Approve the gateway to spend yoVault shares before redeeming
      const calls: { to: Address; data: Hex; value: bigint }[] = [
        {
          to: vault.address as Address,
          data: encodeFunctionData({
            abi: erc20Abi,
            functionName: "approve",
            args: [redeemTx.to, parsedShares],
          }),
          value: 0n,
        },
        {
          to: redeemTx.to,
          data: redeemTx.data,
          value: redeemTx.value,
        },
      ];

      const paymasterOpt = await resolvePaymasterToken(
        context.smartWalletAddress as Address,
        chainId,
        0.5
      );

      const [txRecord] = await db
        .insert(transactions)
        .values({
          userId,
          chainId,
          type: "redeem",
          vaultSymbol: vault.symbol,
          amount: args.shares,
          status: "pending",
        })
        .returning({ id: transactions.id });

      try {
        const result = await executeWithSessionKey(
          userId,
          chainId,
          calls,
          paymasterOpt.address ?? undefined
        );

        await db
          .update(transactions)
          .set({
            txHash: result.txHash,
            status: "confirmed",
            details: { userOpHash: result.userOpHash },
          })
          .where(eq(transactions.id, txRecord.id));

        return {
          status: "success",
          display: `<tx-receipt action="redeemed" network="${args.chain}" txHash="${result.txHash}" shares="${args.shares}" vault="${vault.symbol.replace(/^yo/i, "")}" />`,
        };
      } catch (execErr) {
        const errMsg =
          execErr instanceof Error ? execErr.message : String(execErr);
        await db
          .update(transactions)
          .set({ status: "failed", details: { error: errMsg } })
          .where(eq(transactions.id, txRecord.id));
        throw execErr;
      }
    } catch (err) {
      return {
        status: "error",
        message: `Redeem failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

// -------------------------------------------------------------------------
// trace_merkl_claim & claim_yo_rewards: Claim accumulated YO rewards via Merkl.
// -------------------------------------------------------------------------

// Merkl Distributor contract — CREATE2 deployed at the same address on all chains
const MERKL_DISTRIBUTOR: Record<number, Address> = {
  1: "0x3Ef3D8bA38EBe18DB133cEc108f4D14CE00Dd9Ae",
  8453: "0x3Ef3D8bA38EBe18DB133cEc108f4D14CE00Dd9Ae",
  42161: "0x3Ef3D8bA38EBe18DB133cEc108f4D14CE00Dd9Ae",
};

const MERKL_DISTRIBUTOR_ABI = [
  {
    name: "claim",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "users", type: "address[]" },
      { name: "tokens", type: "address[]" },
      { name: "amounts", type: "uint256[]" },
      { name: "proofs", type: "bytes32[][]" },
    ],
    outputs: [],
  },
] as const;

export const merklClaimSchema = z.object({
  chain: z
    .enum(["ethereum", "arbitrum", "base"])
    .describe("Chain to claim rewards on"),
});

export const traceMerklClaimTool: AITool<z.infer<typeof merklClaimSchema>> = {
  definition: {
    name: "trace_merkl_claim",
    description:
      "Previews a YO reward claim transaction via the Merkl distributor. MUST be called BEFORE claim_yo_rewards so the user can see the claimable amount.",
    input_schema: {
      type: "object",
      properties: {
        chain: { type: "string", enum: ["ethereum", "arbitrum", "base"] },
      },
      required: ["chain"],
    },
  },
  schema: merklClaimSchema,
  execute: async (args, context: AgentContext) => {
    if (!context.smartWalletAddress)
      return { status: "error", message: "User not authenticated" };

    const chainId = Number(
      Object.keys(CHAIN_NETWORK_MAP).find(
        (k) => CHAIN_NETWORK_MAP[Number(k)] === args.chain
      )
    );
    if (isNaN(chainId))
      return { status: "error", message: `Unsupported chain: ${args.chain}` };

    const distributorAddr = MERKL_DISTRIBUTOR[chainId];
    if (!distributorAddr)
      return {
        status: "error",
        message: `Merkl distributor not configured for chain: ${args.chain}`,
      };

    try {
      const url = `${MERKL_API_BASE}/users/${context.smartWalletAddress}/rewards?chainId=${chainId}`;
      const res = await fetch(url, { headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error(`Merkl API error: ${res.status}`);

      const data: any[] = await res.json();
      const chainData = data.find((d: any) => d.chain?.id === chainId);
      if (!chainData)
        return {
          status: "error",
          message: `No Merkl data found for ${args.chain}`,
        };

      const yoReward = (chainData.rewards || []).find(
        (r: any) =>
          r.token?.address?.toLowerCase() === YO_TOKEN_ADDRESS.toLowerCase() ||
          r.token?.symbol?.toUpperCase() === "YO"
      );
      if (!yoReward)
        return {
          status: "error",
          message: `No YO rewards found on ${args.chain}`,
        };

      const decimals = yoReward.token?.decimals ?? 18;
      const amount = BigInt(yoReward.amount || "0");
      const claimed = BigInt(yoReward.claimed || "0");
      const claimable = amount > claimed ? amount - claimed : 0n;

      if (claimable === 0n) {
        return {
          status: "error",
          message: `No claimable YO rewards on ${args.chain}. Pending rewards will become claimable after the next Merkl snapshot.`,
        };
      }
      if (!yoReward.proofs || yoReward.proofs.length === 0) {
        return {
          status: "error",
          message:
            "Merkl proofs not available yet. Please try again in a few minutes.",
        };
      }

      const claimableFormatted = Number(
        formatUnits(claimable, decimals)
      ).toFixed(4);

      // Estimate gas
      const pc = getPublicClient(chainId);
      const ethUsd = getCachedPrice("eth") || 0;
      const gasPriceWei = await pc.getGasPrice().catch(() => 100000000n);
      const estGas = 200_000n;
      const txCostEth = formatUnits(gasPriceWei * estGas, 18);
      const feeUsd = parseFloat(txCostEth) * ethUsd;

      const paymasterOpt = await resolvePaymasterToken(
        context.smartWalletAddress as Address,
        chainId,
        feeUsd
      );

      return {
        status: "success",
        trace: `<transaction-preview action="claim yo rewards" network="${args.chain}" amount="${claimableFormatted}" token="YO" gasFeeUsd="${feeUsd > 0 ? feeUsd.toFixed(4) : "Unknown"}" paymasterToken="${paymasterOpt.symbol}" />`,
      };
    } catch (err) {
      return {
        status: "error",
        message: `Claim preview failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

export const claimYoRewardsTool: AITool<z.infer<typeof merklClaimSchema>> = {
  definition: {
    name: "claim_yo_rewards",
    description:
      "Executes the YO reward claim on Merkl via session keys. ONLY call AFTER user has explicitly approved the trace_merkl_claim preview.",
    input_schema: {
      type: "object",
      properties: {
        chain: { type: "string", enum: ["ethereum", "arbitrum", "base"] },
      },
      required: ["chain"],
    },
  },
  schema: merklClaimSchema,
  execute: async (args, context: AgentContext) => {
    const userId = context.userId;
    if (!userId || !context.smartWalletAddress)
      return { status: "error", message: "User not authenticated" };

    const chainId = Number(
      Object.keys(CHAIN_NETWORK_MAP).find(
        (k) => CHAIN_NETWORK_MAP[Number(k)] === args.chain
      )
    );

    const sessionKey = await getActiveSessionKey(userId, chainId);
    if (!sessionKey) {
      return {
        status: "error",
        message:
          "User doesn't have an active session key. Terminate the process and strictly tell the user to create a new session key from the wallet's settings at the top right corner of the website.",
      };
    }

    const distributorAddr = MERKL_DISTRIBUTOR[chainId];
    if (!distributorAddr)
      return {
        status: "error",
        message: `Merkl distributor not configured for chain: ${args.chain}`,
      };

    try {
      // Re-fetch from Merkl to get fresh proofs
      const url = `${MERKL_API_BASE}/users/${context.smartWalletAddress}/rewards?chainId=${chainId}`;
      const res = await fetch(url, { headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error(`Merkl API error: ${res.status}`);

      const data: any[] = await res.json();
      const chainData = data.find((d: any) => d.chain?.id === chainId);
      if (!chainData)
        return { status: "error", message: `No Merkl data for ${args.chain}` };

      const yoReward = (chainData.rewards || []).find(
        (r: any) =>
          r.token?.address?.toLowerCase() === YO_TOKEN_ADDRESS.toLowerCase() ||
          r.token?.symbol?.toUpperCase() === "YO"
      );
      if (!yoReward)
        return { status: "error", message: `No YO rewards on ${args.chain}` };

      const amount = BigInt(yoReward.amount || "0");
      const claimed = BigInt(yoReward.claimed || "0");
      if (amount <= claimed)
        return {
          status: "error",
          message: "Nothing to claim — all rewards already claimed.",
        };
      if (!yoReward.proofs || yoReward.proofs.length === 0) {
        return {
          status: "error",
          message:
            "Merkl proofs not available. Please try again in a few minutes.",
        };
      }

      const claimData = encodeFunctionData({
        abi: MERKL_DISTRIBUTOR_ABI,
        functionName: "claim",
        args: [
          [context.smartWalletAddress as Address],
          [YO_TOKEN_ADDRESS as Address],
          [amount],
          [yoReward.proofs as `0x${string}`[]],
        ],
      });

      const paymasterOpt = await resolvePaymasterToken(
        context.smartWalletAddress as Address,
        chainId,
        0.5
      );

      const result = await executeWithSessionKey(
        userId,
        chainId,
        [{ to: distributorAddr, data: claimData, value: 0n }],
        paymasterOpt.address ?? undefined
      );

      const decimals = yoReward.token?.decimals ?? 18;
      const claimedAmount = Number(
        formatUnits(amount - claimed, decimals)
      ).toFixed(4);

      return {
        status: "success",
        display: `<tx-receipt action="claimed" network="${args.chain}" txHash="${result.txHash}" amount="${claimedAmount}" vault="YO Rewards" />`,
      };
    } catch (err) {
      return {
        status: "error",
        message: `Claim failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};
