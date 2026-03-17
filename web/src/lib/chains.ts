import { base, mainnet, arbitrum, type Chain } from "viem/chains";

export const SUPPORTED_CHAINS = [
  { id: base.id, name: "Base", chain: base },
  { id: mainnet.id, name: "Ethereum", chain: mainnet },
  { id: arbitrum.id, name: "Arbitrum", chain: arbitrum },
] as const;

export const RPC_URL_FALLBACKS: Record<number, string[]> = {
  [mainnet.id]: ["https://ethereum-rpc.publicnode.com", "https://0xrpc.io/eth", "https://eth.drpc.org"],
  [base.id]: ["https://base-public.nodies.app", "https://base.drpc.org", "https://mainnet.base.org"],
  [arbitrum.id]: ["https://arb1.arbitrum.io/rpc", "https://rpc.ankr.com/arbitrum", "https://arbitrum-one-rpc.publicnode.com"]
};

const RPC_URLS: Record<number, string | undefined> = {
  [base.id]: process.env.NEXT_PUBLIC_BASE_RPC_URL,
  [mainnet.id]: process.env.NEXT_PUBLIC_ETH_RPC_URL,
  [arbitrum.id]: process.env.NEXT_PUBLIC_ARB_RPC_URL,
};

export function getRpcUrl(chainId: number): string {
  const url = RPC_URLS[chainId];
  if (url) return url;
  
  const fallbacks = RPC_URL_FALLBACKS[chainId];
  if (fallbacks && fallbacks.length > 0) return fallbacks[0];

  throw new Error(`Missing RPC URL for chainId ${chainId}.`);
}

export function getRpcUrls(chainId: number): string[] {
  const url = RPC_URLS[chainId];
  const fallbacks = RPC_URL_FALLBACKS[chainId] || [];
  if (url) return [url, ...fallbacks];
  if (fallbacks.length > 0) return fallbacks;
  throw new Error(`Missing RPC URL for chainId ${chainId}.`);
}

export function getChain(chainId: number): Chain {
  const entry = SUPPORTED_CHAINS.find((c) => c.id === chainId);
  if (!entry) throw new Error(`Unsupported chainId: ${chainId}`);
  return entry.chain;
}

export function getChainName(chainId: number): string {
  return SUPPORTED_CHAINS.find((c) => c.id === chainId)?.name ?? `Chain ${chainId}`;
}
