import { Wallet } from "lucide-react";
import { NetworkIcon } from "./network-icon";
import { TokenIcon } from "./token-icon";
import { VaultIcon } from "./vault-icon";

interface TokenBalance {
  symbol: string;
  balance: string;
  usd: string;
}

interface ChainBalance {
  network: string;
  tokens: TokenBalance[];
}

interface WalletOverviewProps {
  wallet?: string;
  data?: string; // URL-encoded JSON of ChainBalance[]
}

const networkIds: Record<string, number> = {
  base: 8453,
  arbitrum: 42161,
  ethereum: 1,
};

export function WalletOverview({ wallet, data }: WalletOverviewProps) {
  let chains: ChainBalance[] = [];
  try {
    chains = JSON.parse(decodeURIComponent(data || "[]"));
  } catch {
    return null;
  }

  const totalUsd = chains
    .flatMap((c) => c.tokens)
    .reduce((sum, t) => sum + parseFloat(t.usd.replace(/[$,]/g, "") || "0"), 0);

  return (
    <div className="my-4 w-full max-w-md rounded-xl border border-white/10 bg-black/40 p-5 shadow-lg backdrop-blur-md">
      <div className="mb-4 flex items-center gap-2 border-b border-white/5 pb-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-500/20 text-indigo-400">
          <Wallet className="h-4 w-4" />
        </div>
        <div>
          <h3 className="font-semibold text-white/90">Wallet Overview</h3>
          {wallet && <div className="font-mono text-xs text-white/50">{wallet}</div>}
        </div>
        <span className="ml-auto text-sm font-semibold text-emerald-400">
          ~${totalUsd.toFixed(2)}
        </span>
      </div>

      <div className="space-y-4">
        {chains.map((chain) => (
          <div key={chain.network}>
            <div className="mb-2 flex items-center gap-1.5 text-xs text-white/50">
              <NetworkIcon
                chainId={networkIds[chain.network.toLowerCase()] ?? 8453}
                className="h-3 w-3"
              />
              <span className="capitalize">{chain.network}</span>
            </div>
            <div className="overflow-hidden rounded-lg border border-white/5">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-white/5 bg-white/5 text-white/50">
                    <th className="px-3 py-2 text-left font-normal">Token</th>
                    <th className="px-3 py-2 text-right font-normal">Balance</th>
                    <th className="px-3 py-2 text-right font-normal">Value</th>
                  </tr>
                </thead>
                <tbody>
                  {chain.tokens.map((token, i) => (
                    <tr
                      key={token.symbol}
                      className={i < chain.tokens.length - 1 ? "border-b border-white/5" : ""}
                    >
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          {token.symbol.startsWith("yo") ? (
                            <VaultIcon symbol={token.symbol as any} className="size-4!" />
                          ) : (
                            <TokenIcon symbol={token.symbol} className="h-4 w-4" />
                          )}
                          <span className="font-medium text-white/90">{token.symbol}</span>
                          {token.symbol.toUpperCase() === "YO" && (
                            <span className="rounded px-1 py-0.5 text-[10px] font-medium bg-amber-500/15 text-amber-400/80 border border-amber-500/20">
                              non-transferable
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right text-white/70">{token.balance}</td>
                      <td className="px-3 py-2 text-right font-medium text-white/90">{token.usd}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 flex justify-end gap-1.5 border-t border-white/5 pt-3 text-xs">
        <span className="text-white/50">Total Portfolio Value:</span>
        <span className="font-semibold text-emerald-400">~${totalUsd.toFixed(2)}</span>
      </div>
    </div>
  );
}
