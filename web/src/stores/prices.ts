import { create } from "zustand";
import { TOKENS_BY_CHAIN, CHAIN_IDS } from "@/lib/tokens";

const DEFILLAMA_CHAIN_NAMES: Record<number, string> = {
  1: "ethereum",
  8453: "base",
  42161: "arbitrum",
};

// Global base currencies we want to price explicitly
const EXTRA_COIN_KEYS = [
  "coingecko:tether-gold", // xAUT
  "coingecko:euro-coin",   // EURC
  "coingecko:ethereum",    // ETH
  "coingecko:usd-coin",    // USDC
  "coingecko:bitcoin",     // BTC
];

// Canonical vault endpoints for yoToken share price fetching.
// Prices are chain-agnostic — one fetch per vault is enough.
const YO_VAULT_ENDPOINTS = [
  { chainSlug: "base",     address: "0x3A43AEC53490CB9Fa922847385D82fe25d0E9De7" },
  { chainSlug: "base",     address: "0x0000000f2eB9f69274678c76222B35eEc7588a65" },
  { chainSlug: "base",     address: "0xbCbc8cb4D1e8ED048a6276a5E94A3e952660BcbC" },
  { chainSlug: "base",     address: "0x50c749aE210D3977ADC824AE11F3c7fd10c871e9" },
  { chainSlug: "ethereum", address: "0x586675A3a46B008d8408933cf42d8ff6c9CC61a1" },
] as const;

type PriceState = {
  prices: Record<string, number>;
  isLoading: boolean;
  lastUpdated: number | null;
  fetchPrices: () => Promise<void>;
};

export const usePriceStore = create<PriceState>((set, get) => ({
  prices: {},
  isLoading: false,
  lastUpdated: null,

  fetchPrices: async () => {
    const currentState = get();
    if (currentState.isLoading) return;
    if (currentState.lastUpdated && Date.now() - currentState.lastUpdated < 30000) {
      return;
    }

    set({ isLoading: true });

    try {
      const coinKeys = [...EXTRA_COIN_KEYS];

      CHAIN_IDS.forEach((chainId) => {
        const dlChain = DEFILLAMA_CHAIN_NAMES[chainId];
        if (!dlChain) return;
        coinKeys.push(`${dlChain}:0x0000000000000000000000000000000000000000`);
        const tokensOnChain = TOKENS_BY_CHAIN[chainId] ?? [];
        tokensOnChain.forEach(t => {
          coinKeys.push(`${dlChain}:${t.address}`);
        });
      });

      const uniqueKeys = Array.from(new Set(coinKeys));
      const chunk = uniqueKeys.join(",");
      const res = await fetch(`https://coins.llama.fi/prices/current/${chunk}`);
      if (!res.ok) throw new Error("DefiLlama API error");
      const json = await res.json();

      const priceMap: Record<string, number> = {};
      if (json.coins) {
        for (const [key, data] of Object.entries(json.coins)) {
          priceMap[key.toLowerCase()] = (data as any).price;
        }
      }

      // Fetch yoToken prices: sharePrice × underlying_coingecko_price.
      // Done inside fetchPrices so no React hook is involved — no re-render loop.
      await Promise.all(
        YO_VAULT_ENDPOINTS.map(async ({ chainSlug, address }) => {
          try {
            const r = await fetch(`https://api.yo.xyz/api/v1/vault/${chainSlug}/${address}`);
            if (!r.ok) return;
            const data = await r.json();
            const snapshot = data?.data;
            if (!snapshot?.stats?.sharePrice || !snapshot?.asset?.coingeckoId) return;
            const sharePrice = parseFloat(snapshot.stats.sharePrice.formatted);
            const underlyingPrice = priceMap[`coingecko:${snapshot.asset.coingeckoId}`] ?? 1;
            const symbol = snapshot.shareAsset.symbol.toLowerCase();
            priceMap[symbol] = sharePrice * underlyingPrice;
          } catch {
            // Silently skip — stale price is better than crashing
          }
        })
      );

      set({ prices: priceMap, lastUpdated: Date.now() });
    } catch (e) {
      console.error("[PriceStore] Error fetching prices:", e);
    } finally {
      set({ isLoading: false });
    }
  },
}));
