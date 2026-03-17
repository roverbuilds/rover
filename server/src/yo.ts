import {
  createYoClient,
  VaultConfig,
  VAULTS,
  YoClient,
} from "@yo-protocol/core";
import { type Address } from "viem";
import type { VaultSnapshot } from "./types/vault";
import { arbitrum, base, mainnet } from "viem/chains";
import {
  publicClientBase,
  publicClientEth,
  publicClientArb,
  getMultichainBalances,
  type TokenConfig,
  type ChainBalances,
} from "./blockchain";

export const YO_API_BASE = "https://api.yo.xyz";

const yoBase = createYoClient({
  chainId: base.id,
  publicClient: publicClientBase as any,
});

const yoEth = createYoClient({
  chainId: mainnet.id,
  publicClient: publicClientEth as any,
});

const yoArb = createYoClient({
  chainId: arbitrum.id,
  publicClient: publicClientArb as any,
});

export function getYoClient(chainId: number): YoClient {
  switch (chainId) {
    case base.id:
      return yoBase;
    case mainnet.id:
      return yoEth;
    case arbitrum.id:
      return yoArb;
    default:
      throw new Error(`Unsupported chainId: ${chainId}`);
  }
}

export function getVault(vaultQuote: string): VaultConfig {
  switch (vaultQuote) {
    case "ETH":
      return VAULTS.yoETH;
    case "BTC":
      return VAULTS.yoBTC;
    case "USD":
      return VAULTS.yoUSD;
    case "EUR":
      return VAULTS.yoEUR;
    case "GOLD":
      return VAULTS.yoGOLD;
    default:
      throw new Error(`Unsupported vault quote: ${vaultQuote}`);
  }
}

export function getUnderlyingAddress(vault: VaultConfig, chainId: number): Address | undefined {
  const addr = vault.underlying.address[chainId];
  return addr ? (addr as Address) : undefined;
}

// All consumer vaults (excluding yoUSDT which is B2B only)
export const CONSUMER_VAULTS = [
  VAULTS.yoUSD,
  VAULTS.yoETH,
  VAULTS.yoBTC,
  VAULTS.yoEUR,
  VAULTS.yoGOLD,
] as const;

// YO governance token — same CREATE2 address on Ethereum, Base, Arbitrum
// Non-transferable: cannot be sent between wallets
export const YO_TOKEN = {
  symbol: "YO",
  decimals: 18,
  address: "0x1925450f5e5fb974b0aae1f3408cf5286fbd1a72" as Address,
} as const;

// Fetch all relevant token balances for a user across all supported chains
export async function getUserBalances(
  userAddress: Address
): Promise<ChainBalances[]> {
  const { SUPPORTED_CHAIN_IDS } = await import("./blockchain");
  const chainConfigs = SUPPORTED_CHAIN_IDS.map((chainId) => {
    const tokens: TokenConfig[] = [];

    // Underlying tokens
    for (const vault of CONSUMER_VAULTS) {
      const tokenAddr = getUnderlyingAddress(vault, chainId);
      if (tokenAddr) {
        tokens.push({
          symbol: vault.underlying.symbol,
          decimals: vault.underlying.decimals,
          address: tokenAddr,
        });
      }
    }

    // yoTokens — use underlying decimals (yoUSD inherits USDC's 6 decimals, not 18)
    for (const vault of CONSUMER_VAULTS) {
      if (vault.chains.includes(chainId)) {
        tokens.push({
          symbol: vault.symbol,
          decimals: vault.underlying.decimals,
          address: vault.address as Address,
        });
      }
    }

    // YO governance token (same address on all supported chains)
    tokens.push({
      symbol: YO_TOKEN.symbol,
      decimals: YO_TOKEN.decimals,
      address: YO_TOKEN.address,
    });

    return { chainId, tokens };
  });

  return getMultichainBalances(userAddress, chainConfigs);
}

// Custom getVaultSnapshot to bypass SDK Zod validation bug (idleBalances.raw type mismatch)
export async function getVaultSnapshot(
  chainId: number,
  vaultAddress: string
): Promise<VaultSnapshot> {
  const { CHAIN_NETWORK_MAP } = await import("./blockchain");
  const network = CHAIN_NETWORK_MAP[chainId];
  if (!network) throw new Error(`No network mapping for chainId: ${chainId}`);

  const res = await fetch(
    `${YO_API_BASE}/api/v1/vault/${network}/${vaultAddress}`
  );

  if (!res.ok) throw new Error(`YO API error: ${res.status}`);

  const json = await res.json();
  return json.data;
}
