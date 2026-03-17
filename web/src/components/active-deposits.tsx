import { Activity, Coins } from "lucide-react";
import { NetworkIcon } from "./network-icon";
import { VaultIcon } from "./vault-icon";

interface Position {
  network: string;
  vaultSymbol: string;
  underlyingSymbol: string;
  underlyingAmount: string;
  apy7d: string | null;
  merklApr: string | null;
  netDeposited: string | null;
  profit: string | null;
  profitPct: string | null;
}

interface ActiveDepositsPayload {
  positions: Position[];
  totalYoClaimable: string;
}

interface ActiveDepositsProps {
  data?: string; // URL-encoded JSON of ActiveDepositsPayload
}

const networkIds: Record<string, number> = {
  base: 8453,
  arbitrum: 42161,
  ethereum: 1,
};

export function ActiveDeposits({ data }: ActiveDepositsProps) {
  let payload: ActiveDepositsPayload = { positions: [], totalYoClaimable: "0" };
  try {
    payload = JSON.parse(decodeURIComponent(data || "{}"));
  } catch {
    return null;
  }

  const { positions, totalYoClaimable } = payload;
  if (!positions || positions.length === 0) return null;

  const hasYoRewards = parseFloat(totalYoClaimable) > 0;

  return (
    <div className="my-4 w-full max-w-md rounded-xl border border-white/10 bg-black/40 p-5 shadow-lg backdrop-blur-md">
      {/* Header */}
      <div className="mb-4 flex items-center gap-2 border-b border-white/5 pb-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-500/20 text-indigo-400">
          <Activity className="h-4 w-4" />
        </div>
        <h3 className="font-semibold text-white/90">Active YO Positions</h3>
        <span className="ml-auto rounded-md bg-indigo-500/20 px-2 py-0.5 text-xs font-medium text-indigo-400">
          {positions.length} position{positions.length !== 1 ? "s" : ""}
        </span>
      </div>

      {/* Positions table */}
      <div className="overflow-hidden rounded-lg border border-white/5">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-white/5 bg-white/5 text-white/50">
              <th className="px-3 py-2 text-left font-normal">Network</th>
              <th className="px-3 py-2 text-left font-normal">Vault</th>
              <th className="px-3 py-2 text-right font-normal">Current Value</th>
              <th className="px-3 py-2 text-right font-normal">P&amp;L</th>
            </tr>
          </thead>
          <tbody>
            {positions.map((pos, i) => {
              return (
                <tr
                  key={`${pos.network}-${pos.vaultSymbol}`}
                  className={i < positions.length - 1 ? "border-b border-white/5" : ""}
                >
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1.5 text-white/60">
                      <NetworkIcon
                        chainId={networkIds[pos.network.toLowerCase()] ?? 8453}
                        className="h-3 w-3"
                      />
                      <span className="capitalize">{pos.network}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <VaultIcon symbol={pos.vaultSymbol as any} className="size-4!" />
                      <span className="font-medium text-white/90">{pos.vaultSymbol}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <span className="font-medium text-white/90">
                      {parseFloat(pos.underlyingAmount).toFixed(4)}
                    </span>
                    <span className="ml-1 text-white/40">{pos.underlyingSymbol}</span>
                  </td>
                  <td className="px-3 py-2 text-right">
                    {pos.profit !== null ? (
                      <div>
                        <span
                          className={`font-medium ${parseFloat(pos.profit) >= 0 ? "text-emerald-400" : "text-red-400"}`}
                        >
                          {parseFloat(pos.profit) >= 0 ? "+" : ""}
                          {parseFloat(pos.profit).toFixed(4)}
                        </span>
                        <span className="ml-1 text-white/40">{pos.underlyingSymbol}</span>
                        {pos.profitPct !== null && (
                          <div
                            className={`text-[10px] ${parseFloat(pos.profitPct) >= 0 ? "text-emerald-400/70" : "text-red-400/70"}`}
                          >
                            {parseFloat(pos.profitPct) >= 0 ? "+" : ""}
                            {pos.profitPct}%
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-white/30">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* YO Rewards summary */}
      {hasYoRewards && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2.5">
          <Coins className="h-4 w-4 shrink-0 text-amber-400" />
          <div className="flex-1">
            <span className="text-xs text-white/50">Claimable YO Rewards</span>
            <span className="ml-2 text-sm font-semibold text-amber-400">
              {totalYoClaimable} YO
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
