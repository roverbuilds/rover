import { TrendingUp } from "lucide-react";
import { NetworkIcon } from "./network-icon";
import { VaultIcon } from "./vault-icon";

interface VaultData {
  symbol: string;
  tvl: string;
  apy7d: string;
  apy30d: string;
  merklApr: string | null;
  pools: string;
}

interface NetworkVaults {
  network: string;
  vaults: VaultData[];
}

interface VaultListProps {
  data?: string; // URL-encoded JSON of NetworkVaults[]
}

const networkIds: Record<string, number> = {
  base: 8453,
  arbitrum: 42161,
  ethereum: 1,
};

export function VaultList({ data }: VaultListProps) {
  let networks: NetworkVaults[] = [];
  try {
    networks = JSON.parse(decodeURIComponent(data || "[]"));
  } catch {
    return null;
  }

  return (
    <div className="my-4 w-full max-w-lg rounded-xl border border-white/10 bg-black/40 p-5 shadow-lg backdrop-blur-md">
      <div className="mb-4 flex items-center gap-2 border-b border-white/5 pb-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-500/20 text-indigo-400">
          <TrendingUp className="h-4 w-4" />
        </div>
        <h3 className="font-semibold text-white/90">YO Protocol Vaults</h3>
      </div>

      <div className="space-y-4">
        {networks.map((net) => (
          <div key={net.network}>
            <div className="mb-2 flex items-center gap-1.5 text-xs text-white/50">
              <NetworkIcon
                chainId={networkIds[net.network.toLowerCase()] ?? 8453}
                className="h-3 w-3"
              />
              <span className="capitalize">{net.network}</span>
            </div>
            <div className="overflow-hidden rounded-lg border border-white/5">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-white/5 bg-white/5 text-white/50">
                    <th className="px-3 py-2 text-left font-normal">Vault</th>
                    <th className="px-3 py-2 text-right font-normal">TVL</th>
                    <th className="px-3 py-2 text-right font-normal">Base APY</th>
                    <th className="px-3 py-2 text-right font-normal">$YO</th>
                    <th className="px-3 py-2 text-right font-normal">🔥 Total</th>
                  </tr>
                </thead>
                <tbody>
                  {net.vaults.map((vault, i) => {
                    const baseApy = parseFloat(vault.apy7d?.replace("%", "") || "0");
                    const merklApy = parseFloat(vault.merklApr?.replace("%", "") || "0");
                    const totalApy = (baseApy + merklApy).toFixed(2);
                    return (
                      <tr
                        key={vault.symbol}
                        className={i < net.vaults.length - 1 ? "border-b border-white/5" : ""}
                      >
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <VaultIcon symbol={vault.symbol as any} className="size-4!" />
                            <span className="font-medium text-white/90">{vault.symbol}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right text-white/60">{vault.tvl}</td>
                        <td className="px-3 py-2 text-right text-white/70">{vault.apy7d}</td>
                        <td className="px-3 py-2 text-right text-indigo-400">
                          {vault.merklApr ? `+${vault.merklApr}` : "—"}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-emerald-400">
                          {totalApy}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
