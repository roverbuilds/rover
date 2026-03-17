import { type Address } from "viem";
import { arbitrum, base, mainnet } from "viem/chains";
import { getUserBalances } from "../yo";
import { parseUnits } from "viem";

/**
 * ERC-20 paymaster token addresses supported by Pimlico per chain.
 * Pimlico primarily supports USDC and USDT on Base/Arbitrum/Standard chains.
 */
export const USDC_ADDRESS: Record<number, Address> = {
  [mainnet.id]: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
  [base.id]: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  [arbitrum.id]: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
};

export const USDT_ADDRESS: Record<number, Address> = {
  [mainnet.id]: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
  [base.id]: "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2",
  [arbitrum.id]: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9",
};

/**
 * Determines the best token to pay for gas based on the user's balances
 * and the estimated gas fee (in USD).
 * 
 * Order of preference: 
 * 1. USDC
 * 2. USDT
 * 3. Native ETH (returns null)
 * 
 * @param userAddress The smart wallet address
 * @param chainId The target chain ID
 * @param estimatedGasFeeUsd The estimated gas cost in US dollars
 * @returns The selected paymaster token address, or null if Native ETH should be used
 */
export async function resolvePaymasterToken(
  userAddress: Address,
  chainId: number,
  estimatedGasFeeUsd: number,
  // When a token is being spent in the same operation, subtract it from the
  // effective balance so the paymaster can actually collect gas postOp.
  pendingSpend?: { tokenAddress: Address; amount: bigint }
): Promise<{ address: Address | null; symbol: string }> {
  // If gas fee isn't determinable safely, default to Native (null)
  if (estimatedGasFeeUsd <= 0) {
    return { address: null, symbol: "ETH" };
  }

  try {
    const chainBalancesResponse = await getUserBalances(userAddress);
    const balances = chainBalancesResponse.find(c => c.chainId === chainId);

    if (!balances) {
        return { address: null, symbol: "ETH" };
    }

    // Since USDC and USDT are basically $1 = 1 token,
    // gas required in token terms matches gas in USD.
    // We add a tiny 10% safety buffer for price fluctuations.
    const requiredAmountStr = (estimatedGasFeeUsd * 1.1).toFixed(6);
    const requiredAmountDecimals6 = parseUnits(requiredAmountStr, 6); // Both USDC/USDT use 6 decimals

    const usdcAddr = USDC_ADDRESS[chainId];
    const usdtAddr = USDT_ADDRESS[chainId];

    // Returns the effective balance of a token after accounting for pending spend.
    // The ERC-20 paymaster collects gas postOp, so the balance available to it
    // is whatever remains after the main call executes.
    function effectiveBalance(rawBalance: bigint, tokenAddr: Address): bigint {
      if (
        pendingSpend &&
        pendingSpend.tokenAddress.toLowerCase() === tokenAddr.toLowerCase()
      ) {
        return rawBalance > pendingSpend.amount
          ? rawBalance - pendingSpend.amount
          : 0n;
      }
      return rawBalance;
    }

    // Priority 1: Check USDC balance
    if (usdcAddr) {
        const usdcBal = balances.tokens.find(t => t.address.toLowerCase() === usdcAddr.toLowerCase());
        if (usdcBal && effectiveBalance(BigInt(usdcBal.balance), usdcAddr) >= requiredAmountDecimals6) {
           return { address: usdcAddr, symbol: "USDC" };
        }
    }

    // Priority 2: Check USDT balance
    if (usdtAddr) {
        const usdtBal = balances.tokens.find(t => t.address.toLowerCase() === usdtAddr.toLowerCase());
        if (usdtBal && effectiveBalance(BigInt(usdtBal.balance), usdtAddr) >= requiredAmountDecimals6) {
           return { address: usdtAddr, symbol: "USDT" };
        }
    }

    // Priority 3: Fallback to Native ETH
    return { address: null, symbol: "ETH" };

  } catch (err) {
    console.error(`Paymaster resolution failed: ${err}`);
    return { address: null, symbol: "ETH" };
  }
}
