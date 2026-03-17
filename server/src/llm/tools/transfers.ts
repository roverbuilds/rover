import z from "zod";
import { AgentContext, AITool } from "../../types/llm";
import { CHAIN_NETWORK_MAP, getPublicClient } from "../../blockchain";
import { executeWithSessionKey } from "../../services/session-key";
import { parseUnits, formatUnits, erc20Abi, type Address, type Hex, encodeFunctionData, zeroAddress, isAddress } from "viem";
import { CONSUMER_VAULTS, getUnderlyingAddress } from "../../yo";
import { db } from "../../db";
import { transactions } from "../../db/schema";
import { eq } from "drizzle-orm";
import { getCachedPrice } from "../../services/prices";
import { getActiveSessionKey } from "../../services/session-key";
import { resolvePaymasterToken } from "../../services/paymaster";

// Helper to look up a token by symbol for a specific chain
function findToken(symbolOrAddress: string, chainId: number) {
  if (isAddress(symbolOrAddress)) {
    return { address: symbolOrAddress as Address, symbol: "UNKNOWN", decimals: 18 };
  }
  const s = symbolOrAddress.toLowerCase();
  if (s === "eth" || s === "native") {
    return { address: zeroAddress, decimals: 18, symbol: "ETH" };
  }
  
  for (const vault of CONSUMER_VAULTS) {
    if (vault.underlying.symbol.toLowerCase() === s) {
      const addr = getUnderlyingAddress(vault, chainId);
      if (addr) return { address: addr, decimals: vault.underlying.decimals, symbol: vault.underlying.symbol };
    }
    if (vault.symbol.toLowerCase() === s && vault.chains.includes(chainId)) {
      return { address: vault.address as Address, decimals: vault.underlying.decimals, symbol: vault.symbol };
    }
  }
  return null;
}

// ---------- SEND TOOLS ----------

export const traceSendTokensSchema = z.object({
  chain: z.enum(["ethereum", "arbitrum", "base"]).describe("The blockchain network"),
  tokenSymbol: z.string().describe("Token to send (e.g. USDC, ETH)"),
  toAddress: z.string().describe("Recipient 0x address"),
  amount: z.string().describe("Amount to send (e.g. '10.5')"),
});

export const traceSendTokensTool: AITool<z.infer<typeof traceSendTokensSchema>> = {
  definition: {
    name: "trace_send_tokens",
    description: "Simulates a token transfer to a recipient. MUST be called before send_tokens to present a preview to the user.",
    input_schema: {
      type: "object",
      properties: {
        chain: { type: "string", enum: ["ethereum", "arbitrum", "base"] },
        tokenSymbol: { type: "string" },
        toAddress: { type: "string" },
        amount: { type: "string", description: "Human readable amount" }
      },
      required: ["chain", "tokenSymbol", "toAddress", "amount"]
    }
  },
  schema: traceSendTokensSchema,
  execute: async (args, context: AgentContext) => {
    const userWallet = context.smartWalletAddress as Address;
    if (!userWallet) return { status: "error", message: "User not authenticated" };
    if (!isAddress(args.toAddress)) return { status: "error", message: "Invalid recipient address" };
    
    const targetChainId = Number(Object.keys(CHAIN_NETWORK_MAP).find(k => CHAIN_NETWORK_MAP[Number(k)] === args.chain));
    if (isNaN(targetChainId)) return { status: "error", message: "Unsupported chain" };

    const token = findToken(args.tokenSymbol, targetChainId);
    if (!token) return { status: "error", message: `Token ${args.tokenSymbol} not found on ${args.chain}` };

    const amountWei = parseUnits(args.amount, token.decimals);
    const pc = getPublicClient(targetChainId);
    
    try {
      // Basic simulation
      let gasEstimate = 0n;
      let hasBalance = false;

      if (token.address === zeroAddress) {
        const bal = await pc.getBalance({ address: userWallet });
        hasBalance = bal >= amountWei;
        gasEstimate = await pc.estimateGas({ account: userWallet, to: args.toAddress as Address, value: amountWei }).catch(() => 21000n);
      } else {
        const bal = await pc.readContract({
          address: token.address,
          abi: erc20Abi,
          functionName: "balanceOf",
          args: [userWallet]
        });
        hasBalance = bal >= amountWei;
        gasEstimate = await pc.estimateContractGas({
          account: userWallet,
          address: token.address,
          abi: erc20Abi,
          functionName: "transfer",
          args: [args.toAddress as Address, amountWei]
        }).catch(() => 65000n);
      }

      if (!hasBalance) {
        return { status: "error", message: `Insufficient balance for ${args.tokenSymbol}.` };
      }

      const gasPrice = await pc.getGasPrice().catch(() => 0n);

      const pendingSpend = token.address !== zeroAddress
        ? { tokenAddress: token.address, amount: amountWei }
        : undefined;

      // Check if the paymaster approval call will need to be prepended.
      // The approval costs ~65k gas; include it in the fee estimate so the
      // user sees an accurate total before confirming.
      const PIMLICO_ERC20_PAYMASTER = "0x777777777777AeC03fd955926DbF81597e66834C" as Address;
      const APPROVE_GAS = 65_000n;
      const isMainnet = targetChainId === 1;
      const APPROVE_THRESHOLD = isMainnet ? 5_000_000n : 100_000n;

      let totalGasEstimate = gasEstimate;
      if (token.address !== zeroAddress) {
        // Resolve paymaster candidate before allowance check (feeUsd=0 → native, fine for preview)
        const paymasterCandidate = await resolvePaymasterToken(userWallet, targetChainId, 0, pendingSpend);
        if (paymasterCandidate.address) {
          const allowance = await pc.readContract({
            address: paymasterCandidate.address,
            abi: erc20Abi,
            functionName: "allowance",
            args: [userWallet, PIMLICO_ERC20_PAYMASTER],
          }).catch(() => 0n);
          if (allowance < APPROVE_THRESHOLD) {
            totalGasEstimate += APPROVE_GAS;
          }
        }
      }

      const feeWei = totalGasEstimate * gasPrice;
      const feeEth = formatUnits(feeWei, 18);
      const ethUsd = getCachedPrice("eth") || 0;
      const feeUsd = parseFloat(feeEth) * ethUsd;

      const paymasterOpt = await resolvePaymasterToken(userWallet, targetChainId, feeUsd, pendingSpend);

      return {
        status: "success",
        trace: `<transaction-preview action="send" network="${args.chain}" token="${token.symbol}" amount="${args.amount}" gasFeeUsd="${feeUsd > 0 ? feeUsd.toFixed(4) : "Unknown"}" paymasterToken="${paymasterOpt.symbol}" toAddress="${args.toAddress}" />`
      };
    } catch (err) {
      return { status: "error", message: `Simulation failed: ${err instanceof Error ? err.message : String(err)}` };
    }
  }
};

export const sendTokensTool: AITool<z.infer<typeof traceSendTokensSchema>> = {
  definition: {
    name: "send_tokens",
    description: "Executes a token transfer. ONLY call this AFTER the user has explicitly approved the preview from trace_send_tokens.",
    input_schema: {
      type: "object",
      properties: {
        chain: { type: "string", enum: ["ethereum", "arbitrum", "base"] },
        tokenSymbol: { type: "string" },
        toAddress: { type: "string" },
        amount: { type: "string" }
      },
      required: ["chain", "tokenSymbol", "toAddress", "amount"]
    }
  },
  schema: traceSendTokensSchema,
  execute: async (args, context: AgentContext) => {
    const userId = context.userId;
    if (!userId || !context.smartWalletAddress) return { status: "error", message: "Not authenticated" };
    
    const targetChainId = Number(Object.keys(CHAIN_NETWORK_MAP).find(k => CHAIN_NETWORK_MAP[Number(k)] === args.chain));
    
    const sessionKey = await getActiveSessionKey(userId, targetChainId);
    if (!sessionKey) {
      return { status: "error", message: "User doesn't have an active session key. Terminate the process and strictly tell the user to create a new session key from the wallet's settings at the top right corner of the website." };
    }

    const token = findToken(args.tokenSymbol, targetChainId);
    if (!token) return { status: "error", message: `Token ${args.tokenSymbol} not found on ${args.chain}` };

    const amountWei = parseUnits(args.amount, token.decimals);
    const pc = getPublicClient(targetChainId);

    // Check balance before submitting
    if (token.address === zeroAddress) {
      const bal = await pc.getBalance({ address: context.smartWalletAddress as Address });
      if (bal < amountWei) {
        return { status: "error", message: `Insufficient ETH balance. Available: ${formatUnits(bal, 18)} ETH.` };
      }
    } else {
      const bal = await pc.readContract({ address: token.address, abi: erc20Abi, functionName: "balanceOf", args: [context.smartWalletAddress as Address] });
      if (bal < amountWei) {
        return { status: "error", message: `Insufficient ${token.symbol} balance. Available: ${formatUnits(bal, token.decimals)} ${token.symbol}.` };
      }
    }

    // Resolve paymaster at execution time, accounting for the tokens being spent
    // so the paymaster can still collect gas postOp (avoids AA50 postOp revert).
    const pendingSpend = token.address !== zeroAddress
      ? { tokenAddress: token.address, amount: amountWei }
      : undefined;
    const paymasterOpt = await resolvePaymasterToken(context.smartWalletAddress as Address, targetChainId, 0.5, pendingSpend);

    // Prepare call
    let call: { to: Address; data: Hex; value: bigint };
    if (token.address === zeroAddress) {
      call = { to: args.toAddress as Address, data: "0x", value: amountWei };
    } else {
      call = {
        to: token.address,
        data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [args.toAddress as Address, amountWei] }),
        value: 0n
      };
    }

    // Log pending transaction
    const [txRecord] = await db.insert(transactions).values({
      userId,
      chainId: targetChainId,
      type: "send",
      vaultSymbol: token.symbol,
      amount: args.amount,
      status: "pending",
      details: { to: args.toAddress }
    }).returning({ id: transactions.id });

    try {
      const result = await executeWithSessionKey(userId, targetChainId, [call], paymasterOpt.address ?? undefined);
      
      await db.update(transactions)
        .set({ txHash: result.txHash, status: "confirmed", details: { userOpHash: result.userOpHash, to: args.toAddress } })
        .where(eq(transactions.id, txRecord.id));

      return {
        status: "success",
        display: `<tx-receipt action="sent" network="${args.chain}" txHash="${result.txHash}" amount="${args.amount}" token="${token.symbol}" to="${args.toAddress}" />`,
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      await db.update(transactions).set({ status: "failed", details: { error: errMsg, to: args.toAddress } }).where(eq(transactions.id, txRecord.id));
      throw new Error(`Send failed: ${errMsg}`);
    }
  }
};

// ---------- SWAP TOOLS (Powered by LI.FI) ----------

const LIFI_API_KEY = process.env.LIFI_API_KEY ?? "";

export const traceSwapTokensSchema = z.object({
  chain: z.enum(["ethereum", "arbitrum", "base"]).describe("The blockchain network"),
  tokenInSymbol: z.string().describe("Token to sell (e.g. USDC)"),
  tokenOutSymbol: z.string().describe("Token to buy (e.g. WETH)"),
  amountIn: z.string().describe("Amount to sell (e.g. '100')"),
  slippagePct: z.number().optional().default(1).describe("Max slippage percentage (e.g. 1 for 1%)"),
});

export const traceSwapTokensTool: AITool<z.infer<typeof traceSwapTokensSchema>> = {
  definition: {
    name: "trace_swap_tokens",
    description: "Quotes a single-chain token swap using LI.FI aggregator. MUST be called before swap_tokens to preview expected output to the user.",
    input_schema: {
      type: "object",
      properties: {
        chain: { type: "string", enum: ["ethereum", "arbitrum", "base"] },
        tokenInSymbol: { type: "string" },
        tokenOutSymbol: { type: "string" },
        amountIn: { type: "string" },
        slippagePct: { type: "number", description: "Default is 1%" }
      },
      required: ["chain", "tokenInSymbol", "tokenOutSymbol", "amountIn"]
    }
  },
  schema: traceSwapTokensSchema,
  execute: async (args, context: AgentContext) => {
    const userWallet = context.smartWalletAddress as Address;
    if (!userWallet) return { status: "error", message: "User not authenticated" };

    const targetChainId = Number(Object.keys(CHAIN_NETWORK_MAP).find(k => CHAIN_NETWORK_MAP[Number(k)] === args.chain));
    if (isNaN(targetChainId)) return { status: "error", message: "Unsupported chain" };

    const tIn = findToken(args.tokenInSymbol, targetChainId);
    const tOut = findToken(args.tokenOutSymbol, targetChainId);

    if (!tIn) return { status: "error", message: `Input token ${args.tokenInSymbol} not found on ${args.chain}` };
    if (!tOut) return { status: "error", message: `Output token ${args.tokenOutSymbol} not found on ${args.chain}` };

    // LI.FI Swap Aggregator
    try {
      const pc = getPublicClient(targetChainId);

      // Check input token balance before quoting
      const amountInWei = parseUnits(args.amountIn, tIn.decimals);
      if (tIn.address === zeroAddress) {
        const bal = await pc.getBalance({ address: userWallet });
        if (bal < amountInWei) {
          return { status: "error", message: `Insufficient ETH balance. Available: ${formatUnits(bal, 18)} ETH.` };
        }
      } else {
        const bal = await pc.readContract({ address: tIn.address, abi: erc20Abi, functionName: "balanceOf", args: [userWallet] });
        if (bal < amountInWei) {
          return { status: "error", message: `Insufficient ${tIn.symbol} balance. Available: ${formatUnits(bal, tIn.decimals)} ${tIn.symbol}.` };
        }
      }

      const slippage = (args.slippagePct ?? 1) / 100;
      const url = `https://li.quest/v1/quote?fromChain=${targetChainId}&toChain=${targetChainId}&fromToken=${tIn.address}&toToken=${tOut.address}&fromAmount=${amountInWei.toString()}&fromAddress=${userWallet}&slippage=${slippage}`;

      const res = await fetch(url, { headers: { "x-lifi-api-key": LIFI_API_KEY } });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`LI.FI API error: ${errText}`);
      }
      const lifiRes = await res.json();
      if (!lifiRes.transactionRequest || !lifiRes.estimate) {
        throw new Error(`LI.FI API error: ${lifiRes.message ?? JSON.stringify(lifiRes)}`);
      }

      const amountOutHuman = formatUnits(BigInt(lifiRes.estimate.toAmount || 0), tOut.decimals);
      const feeUsd = parseFloat(lifiRes.estimate.gasCosts?.[0]?.amountUSD ?? "0");
      const paymasterOpt = await resolvePaymasterToken(userWallet, targetChainId, feeUsd);
      const dexRoute = lifiRes.toolDetails?.name ?? "LI.FI";

      return {
        status: "success",
        trace: `<transaction-preview action="swap" network="${args.chain}" sellToken="${tIn.symbol}" sellAmount="${args.amountIn}" buyToken="${tOut.symbol}" expectedBuyAmount="${amountOutHuman}" gasFeeUsd="${feeUsd > 0 ? feeUsd.toFixed(4) : "Unknown"}" paymasterToken="${paymasterOpt.symbol}" dexRoute="${dexRoute}" poweredBy="LI.FI" />`
      };
    } catch (err) {
      return { status: "error", message: `Swap simulation failed: ${err instanceof Error ? err.message : String(err)}` };
    }
  }
};

export const swapTokensTool: AITool<z.infer<typeof traceSwapTokensSchema>> = {
  definition: {
    name: "swap_tokens",
    description: "Executes a single-chain token swap via LI.FI aggregator. ONLY call this AFTER the user explicitly approves trace_swap_tokens preview.",
    input_schema: {
      type: "object",
      properties: {
        chain: { type: "string", enum: ["ethereum", "arbitrum", "base"] },
        tokenInSymbol: { type: "string" },
        tokenOutSymbol: { type: "string" },
        amountIn: { type: "string" },
        slippagePct: { type: "number", description: "Default is 1%" }
      },
      required: ["chain", "tokenInSymbol", "tokenOutSymbol", "amountIn"]
    }
  },
  schema: traceSwapTokensSchema,
  execute: async (args, context: AgentContext) => {
    const userId = context.userId;
    if (!userId || !context.smartWalletAddress) return { status: "error", message: "Not authenticated" };

    const targetChainId = Number(Object.keys(CHAIN_NETWORK_MAP).find(k => CHAIN_NETWORK_MAP[Number(k)] === args.chain));

    const sessionKey = await getActiveSessionKey(userId, targetChainId);
    if (!sessionKey) {
      return { status: "error", message: "User doesn't have an active session key. Terminate the process and strictly tell the user to create a new session key from the wallet's settings at the top right corner of the website." };
    }

    const tIn = findToken(args.tokenInSymbol, targetChainId);
    const tOut = findToken(args.tokenOutSymbol, targetChainId);

    if (!tIn || !tOut) return { status: "error", message: "Invalid tokens for swap" };
    const amountInWei = parseUnits(args.amountIn, tIn.decimals);

    try {
      // Check input token balance before submitting
      const pc = getPublicClient(targetChainId);
      if (tIn.address === zeroAddress) {
        const bal = await pc.getBalance({ address: context.smartWalletAddress as Address });
        if (bal < amountInWei) {
          return { status: "error", message: `Insufficient ETH balance. Available: ${formatUnits(bal, 18)} ETH.` };
        }
      } else {
        const bal = await pc.readContract({ address: tIn.address, abi: erc20Abi, functionName: "balanceOf", args: [context.smartWalletAddress as Address] });
        if (bal < amountInWei) {
          return { status: "error", message: `Insufficient ${tIn.symbol} balance. Available: ${formatUnits(bal, tIn.decimals)} ${tIn.symbol}.` };
        }
      }

      // Re-resolve paymaster for execution
      const paymasterOpt = await resolvePaymasterToken(context.smartWalletAddress as Address, targetChainId, 0.5);

      // 1. Fetch fresh routing data from LI.FI
      const slippage = (args.slippagePct ?? 1) / 100;
      const url = `https://li.quest/v1/quote?fromChain=${targetChainId}&toChain=${targetChainId}&fromToken=${tIn.address}&toToken=${tOut.address}&fromAmount=${amountInWei.toString()}&fromAddress=${context.smartWalletAddress}&slippage=${slippage}`;

      const res = await fetch(url, { headers: { "x-lifi-api-key": LIFI_API_KEY } });
      if (!res.ok) throw new Error("Could not fetch execution route from LI.FI.");
      const lifiRes = await res.json();
      if (!lifiRes.transactionRequest || !lifiRes.estimate) {
        throw new Error(lifiRes.message ?? "LI.FI Swap API Error");
      }

      const txReq = lifiRes.transactionRequest;
      const calls: { to: Address; data: Hex; value: bigint }[] = [];

      // 2. Add ERC20 approval if needed (approve the LI.FI router)
      if (tIn.address !== zeroAddress) {
        calls.push({
          to: tIn.address,
          data: encodeFunctionData({
            abi: erc20Abi,
            functionName: "approve",
            args: [txReq.to as Address, amountInWei]
          }),
          value: 0n
        });
      }

      // 3. Add swap transaction
      calls.push({
        to: txReq.to as Address,
        data: txReq.data as Hex,
        value: BigInt(txReq.value || 0)
      });

      const [txRecord] = await db.insert(transactions).values({
        userId,
        chainId: targetChainId,
        type: "swap",
        vaultSymbol: `${tIn.symbol}-${tOut.symbol}`,
        amount: args.amountIn,
        status: "pending"
      }).returning({ id: transactions.id });

      // Execute via session keys
      try {
        const result = await executeWithSessionKey(userId, targetChainId, calls, paymasterOpt.address ?? undefined);

        await db.update(transactions)
          .set({ txHash: result.txHash, status: "confirmed", details: { userOpHash: result.userOpHash } })
          .where(eq(transactions.id, txRecord.id));

        const buyAmount = formatUnits(BigInt(lifiRes.estimate.toAmount || 0), tOut.decimals);
        return {
          status: "success",
          display: `<tx-receipt action="swapped" network="${args.chain}" txHash="${result.txHash}" sell="${args.amountIn} ${tIn.symbol}" expectedBuy="${buyAmount} ${tOut.symbol}" poweredBy="LI.FI" />`,
        };
      } catch (execErr) {
        const errMsg = execErr instanceof Error ? execErr.message : String(execErr);
        await db.update(transactions).set({ status: "failed", details: { error: errMsg } }).where(eq(transactions.id, txRecord.id));
        throw execErr;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { status: "error", message: `Swap failed: ${msg}` };
    }
  }
};
