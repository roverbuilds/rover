import { CONSUMER_VAULTS } from "../yo";
import { CHAIN_NETWORK_MAP } from "../blockchain";

export type TokenPriceMap = Record<string, number>;

// Global memory cache for token prices
let cachedPrices: TokenPriceMap = {};
let fetchInterval: ReturnType<typeof setInterval> | null = null;

// CoinGecko IDs via DefiLlama — address-independent, always accurate
const DEFILLAMA_TOKENS = [
  "coingecko:ethereum",    // ETH / WETH
  "coingecko:usd-coin",    // USDC
  "coingecko:bitcoin",     // BTC / cbBTC / WBTC
  "coingecko:euro-coin",   // EURC
  "coingecko:tether-gold", // XAUt
  // YO token by contract address on Ethereum
  "ethereum:0x1925450f5e5fb974b0aae1f3408cf5286fbd1a72",
];

const SYMBOL_MAP: Record<string, string> = {
  "coingecko:ethereum":    "eth",
  "coingecko:usd-coin":    "usd",
  "coingecko:bitcoin":     "btc",
  "coingecko:euro-coin":   "eur",
  "coingecko:tether-gold": "gold",
  "ethereum:0x1925450f5e5fb974b0aae1f3408cf5286fbd1a72": "yo",
};

export async function fetchPricesFromDefiLlama() {
  try {
    const ids = DEFILLAMA_TOKENS.join(",");
    // DefiLlama endpoint for current prices
    const response = await fetch(`https://coins.llama.fi/prices/current/${ids}`);
    
    if (!response.ok) {
      console.error("[Prices] Failed to fetch from DefiLlama:", response.statusText);
      return;
    }

    const data = await response.json();
    const coins = data.coins || {};

    const newPrices: TokenPriceMap = {};

    for (const [llamaId, coinData] of Object.entries(coins)) {
      const price = (coinData as any).price;
      const internalSymbol = SYMBOL_MAP[llamaId.toLowerCase()];
      
      if (internalSymbol && price !== undefined) {
        newPrices[internalSymbol] = price;
      }
    }

    // Update global cache with underlying prices first
    cachedPrices = { ...cachedPrices, ...newPrices };

    // Fetch yoToken share prices: sharePrice × underlying_price
    await fetchYoTokenPrices();
  } catch (error) {
    console.error("[Prices] Error fetching prices:", error);
  }
}

async function fetchYoTokenPrices() {
  await Promise.all(
    CONSUMER_VAULTS.map(async (vault) => {
      try {
        // Use the first supported chain as canonical (primary deployment)
        const chainId = vault.chains[0] as number;
        const network = CHAIN_NETWORK_MAP[chainId];
        if (!network) return;

        const res = await fetch(`https://api.yo.xyz/api/v1/vault/${network}/${vault.address}`);
        if (!res.ok) return;
        const json = await res.json();

        const sharePrice = parseFloat(json?.data?.stats?.sharePrice?.formatted ?? "0");
        if (!sharePrice) return;

        const underlyingPrice = getCachedPrice(vault.underlying.symbol) ?? 1;
        cachedPrices[vault.symbol.toLowerCase()] = sharePrice * underlyingPrice;
      } catch {
        // Silently skip — underlying price fallback still works
      }
    })
  );
}

export function startPriceFetcher(intervalMs = 10000) {
  if (fetchInterval) {
    clearInterval(fetchInterval);
  }
  
  // Initial fetch
  fetchPricesFromDefiLlama();

  // Periodic fetch
  fetchInterval = setInterval(fetchPricesFromDefiLlama, intervalMs);
}

export function stopPriceFetcher() {
  if (fetchInterval) {
    clearInterval(fetchInterval);
    fetchInterval = null;
  }
}

export function getCachedPrice(symbol: string): number | undefined {
  // Exact match first — covers yoToken prices stored as "yousd", "yoeth", etc.
  const exact = cachedPrices[symbol.toLowerCase()];
  if (exact !== undefined) return exact;

  const normalizedSymbol = symbol.toLowerCase().replace("yo", "");

  const aliases: Record<string, string> = {
    "ethereum": "eth",
    "weth": "eth",
    "usdc": "usd",
    "usdt": "usd",
    "dai": "usd",
    "cbbtc": "btc",
    "wbtc": "btc",
    "xaut": "gold",
    "eurc": "eur"
  };

  const alias = aliases[normalizedSymbol] || normalizedSymbol;
  return cachedPrices[alias] || cachedPrices[normalizedSymbol];
}

export function getAllCachedPrices(): TokenPriceMap {
  return { ...cachedPrices };
}
