import { VAULTS } from "@yo-protocol/core";
import type { Address } from "viem";
import { base, mainnet, arbitrum } from "viem/chains";

export type TokenInfo = {
  symbol: string;
  decimals: number;
  address: Address;
  chainId: number;
  isVaultShare?: boolean;
};

// All consumer vault underlying tokens per chain
function getUnderlyingTokens(): TokenInfo[] {
  const vaults = [VAULTS.yoUSD, VAULTS.yoETH, VAULTS.yoBTC, VAULTS.yoEUR, VAULTS.yoGOLD];
  const tokens: TokenInfo[] = [];

  for (const vault of vaults) {
    for (const chainId of vault.chains) {
      const addr = vault.underlying.address[chainId] as Address | undefined;
      if (addr) {
        tokens.push({
          symbol: vault.underlying.symbol,
          decimals: vault.underlying.decimals,
          address: addr,
          chainId,
        });
      }
    }
  }

  return tokens;
}

// All vault share tokens per chain
function getVaultShareTokens(): TokenInfo[] {
  const vaults = [VAULTS.yoUSD, VAULTS.yoETH, VAULTS.yoBTC, VAULTS.yoEUR, VAULTS.yoGOLD];
  const tokens: TokenInfo[] = [];

  for (const vault of vaults) {
    for (const chainId of vault.chains) {
      tokens.push({
        symbol: vault.symbol,
        decimals: vault.underlying.decimals,
        address: vault.address as Address,
        chainId,
        isVaultShare: true,
      });
    }
  }

  return tokens;
}

// YO governance token — same CREATE2 address on all chains, non-transferable
export const YO_TOKEN_INFO: TokenInfo[] = [
  { symbol: "YO", decimals: 18, address: "0x1925450f5e5fb974b0aae1f3408cf5286fbd1a72", chainId: mainnet.id },
  { symbol: "YO", decimals: 18, address: "0x1925450f5e5fb974b0aae1f3408cf5286fbd1a72", chainId: base.id },
  { symbol: "YO", decimals: 18, address: "0x1925450f5e5fb974b0aae1f3408cf5286fbd1a72", chainId: arbitrum.id },
];

export const UNDERLYING_TOKENS = getUnderlyingTokens();
export const VAULT_SHARE_TOKENS = getVaultShareTokens();
export const ALL_TOKENS = [...UNDERLYING_TOKENS, ...VAULT_SHARE_TOKENS, ...YO_TOKEN_INFO];

// Group tokens by chainId for efficient querying
export const TOKENS_BY_CHAIN: Record<number, TokenInfo[]> = {};
for (const t of ALL_TOKENS) {
  (TOKENS_BY_CHAIN[t.chainId] ??= []).push(t);
}

export const CHAIN_IDS = [base.id, mainnet.id, arbitrum.id] as const;

export const CHAIN_NAMES: Record<number, string> = {
  [base.id]: "Base",
  [mainnet.id]: "Ethereum",
  [arbitrum.id]: "Arbitrum",
};

