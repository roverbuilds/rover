import { Coins } from "lucide-react";
import { NetworkIcon } from "./network-icon";
import { VaultIcon } from "./vault-icon";

interface Breakdown {
  symbol: string | null;
  campaignId: string;
  amount: string;
}

interface ChainRewards {
  chain: string;
  claimable: string;
  pending: string;
  claimed: string;
  breakdowns: Breakdown[];
}

interface MerklRewardsProps {
  data?: string; // URL-encoded JSON of ChainRewards[]
}

const networkIds: Record<string, number> = {
  base: 8453,
  arbitrum: 42161,
  ethereum: 1,
};

function shortId(id: string) {
  if (!id || id.length < 12) return id;
  return `${id.slice(0, 6)}…${id.slice(-4)}`;
}

export function MerklRewards({ data }: MerklRewardsProps) {
  let rewards: ChainRewards[] = [];
  try {
    rewards = JSON.parse(decodeURIComponent(data || "[]"));
  } catch {
    return null;
  }

  if (rewards.length === 0) return null;

  const totalClaimable = rewards
    .reduce((sum, r) => sum + parseFloat(r.claimable), 0)
    .toFixed(4);

  const totalPending = rewards
    .reduce((sum, r) => sum + parseFloat(r.pending), 0)
    .toFixed(4);

  const allBreakdowns = rewards.flatMap((r) => r.breakdowns);

  return (
    <div className="my-4 w-full max-w-md rounded-xl border border-white/10 bg-black/40 p-5 shadow-lg backdrop-blur-md">
      {/* Header */}
      <div className="mb-4 flex items-center gap-2 border-b border-white/5 pb-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-500/20 text-amber-400">
          <Coins className="h-4 w-4" />
        </div>
        <h3 className="font-semibold text-white/90">YO Rewards via Merkl</h3>
        <span className="ml-auto rounded-md bg-amber-500/20 px-2 py-0.5 text-xs font-medium text-amber-400">
          {rewards.length} chain{rewards.length !== 1 ? "s" : ""}
        </span>
      </div>

      {/* Summary row */}
      <div className="mb-4 grid grid-cols-2 gap-2">
        <div className="rounded-lg border border-green-500/20 bg-green-500/10 px-3 py-2.5">
          <p className="mb-0.5 text-xs text-white/40">Claimable</p>
          <p className="text-sm font-semibold text-green-400">{totalClaimable} YO</p>
        </div>
        <div className="rounded-lg border border-white/10 bg-white/5 px-3 py-2.5">
          <p className="mb-0.5 text-xs text-white/40">Pending</p>
          <p className="text-sm font-semibold text-white/70">{totalPending} YO</p>
        </div>
      </div>

      {/* Per-chain table */}
      <div className="overflow-hidden rounded-lg border border-white/5">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-white/5 bg-white/5 text-white/50">
              <th className="px-3 py-2 text-left font-normal">Chain</th>
              <th className="px-3 py-2 text-right font-normal">Claimable</th>
              <th className="px-3 py-2 text-right font-normal">Pending</th>
              <th className="px-3 py-2 text-right font-normal">Claimed</th>
            </tr>
          </thead>
          <tbody>
            {rewards.map((r, i) => (
              <tr
                key={r.chain}
                className={i < rewards.length - 1 ? "border-b border-white/5" : ""}
              >
                <td className="px-3 py-2">
                  <div className="flex items-center gap-1.5 text-white/60">
                    <NetworkIcon
                      chainId={networkIds[r.chain.toLowerCase()] ?? 1}
                      className="h-3 w-3"
                    />
                    <span className="capitalize">{r.chain}</span>
                  </div>
                </td>
                <td className="px-3 py-2 text-right font-medium text-green-400">
                  {r.claimable}
                </td>
                <td className="px-3 py-2 text-right text-white/50">{r.pending}</td>
                <td className="px-3 py-2 text-right text-white/30">{r.claimed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Campaign breakdowns */}
      {allBreakdowns.length > 0 && (
        <div className="mt-3 space-y-1.5">
          <p className="text-xs text-white/30">Campaigns</p>
          {allBreakdowns.map((b, i) => (
            <div
              key={i}
              className="flex items-center justify-between rounded-md bg-white/5 px-2.5 py-2"
            >
              <div className="flex items-center gap-2">
                {b.symbol ? (
                  <>
                    <VaultIcon symbol={b.symbol as any} className="size-5!" />
                    <span className="text-xs font-medium text-white/80">{b.symbol}</span>
                  </>
                ) : (
                  <span className="font-mono text-xs text-white/40">
                    {shortId(b.campaignId)}
                  </span>
                )}
              </div>
              <span className="text-xs text-amber-400">{b.amount} YO</span>
            </div>
          ))}
        </div>
      )}

      <p className="mt-3 text-xs text-white/30">
        Rewards have a 90-day claim window. Claim at{" "}
        <span className="text-white/50">app.merkl.xyz</span>
      </p>
    </div>
  );
}
