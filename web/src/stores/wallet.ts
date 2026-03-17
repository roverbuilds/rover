import { create } from "zustand";
import {
  type Address,
  createPublicClient,
  http,
  fallback,
  formatUnits,
} from "viem";
import { base, mainnet, arbitrum } from "viem/chains";
import { TOKENS_BY_CHAIN, CHAIN_IDS, type TokenInfo } from "@/lib/tokens";
import { getRpcUrls } from "@/lib/chains";

const erc20BalanceOf = {
  inputs: [{ name: "account", type: "address" }],
  name: "balanceOf",
  outputs: [{ name: "", type: "uint256" }],
  stateMutability: "view",
  type: "function",
} as const;

const chains = {
  [base.id]: base,
  [mainnet.id]: mainnet,
  [arbitrum.id]: arbitrum,
};

export type TokenBalance = TokenInfo & {
  balance: bigint;
  formatted: string;
};

export type ChainBalance = {
  chainId: number;
  nativeBalance: bigint;
  nativeFormatted: string;
  tokens: TokenBalance[];
};

type WalletState = {
  balances: ChainBalance[];
  isLoading: boolean;
  lastUpdated: number | null;
  fetchBalances: (address: Address) => Promise<void>;
};

export const useWalletStore = create<WalletState>((set, get) => ({
  balances: [],
  isLoading: false,
  lastUpdated: null,

  fetchBalances: async (address: Address) => {
    const currentState = get();
    if (currentState.isLoading) return;

    // Prevent spam: require at least 5 seconds between fetches
    if (
      currentState.lastUpdated &&
      Date.now() - currentState.lastUpdated < 5000
    ) {
      return;
    }

    set({ isLoading: true });

    try {
      const results = await Promise.all(
        CHAIN_IDS.map(async (chainId) => {
          const urls = getRpcUrls(chainId);
          const transports =
            urls.length > 0 ? fallback(urls.map((url) => http(url))) : http();

          const pc = createPublicClient({
            chain: chains[chainId],
            transport: transports,
          });

          const tokensOnChain = TOKENS_BY_CHAIN[chainId] ?? [];

          const [nativeBalance, ...tokenBalances] = await Promise.all([
            pc.getBalance({ address }).catch(() => BigInt(0)),
            ...tokensOnChain.map((t) =>
              pc
                .readContract({
                  address: t.address,
                  abi: [erc20BalanceOf],
                  functionName: "balanceOf",
                  args: [address],
                })
                .catch(() => BigInt(0))
            ),
          ]);

          const tokens: TokenBalance[] = tokensOnChain.map((t, i) => {
            const bal = tokenBalances[i] as bigint;
            return {
              ...t,
              balance: bal,
              formatted: formatBalance(bal, t.decimals),
            };
          });

          return {
            chainId,
            nativeBalance,
            nativeFormatted: formatBalance(nativeBalance, 18),
            tokens,
          };
        })
      );

      set({ balances: results, lastUpdated: Date.now() });
    } catch (err) {
      console.error("[WalletStore] fetchBalances error:", err);
    } finally {
      set({ isLoading: false });
    }
  },
}));

function formatBalance(value: bigint, decimals: number): string {
  if (value === BigInt(0)) return "0";
  const full = formatUnits(value, decimals);
  const [int, frac] = full.split(".");
  if (!frac) return int;

  if (int !== "0") {
    // Has integer part — show up to 4 decimal places
    const trimmed = frac.slice(0, 4).replace(/0+$/, "");
    return trimmed ? `${int}.${trimmed}` : int;
  }

  // Integer part is "0" — preserve leading zeros and show 4 significant digits
  const firstSig = frac.search(/[1-9]/);
  if (firstSig === -1) return "0";
  const trimmed = frac.slice(0, firstSig + 4).replace(/0+$/, "");
  return trimmed ? `0.${trimmed}` : "0";
}
