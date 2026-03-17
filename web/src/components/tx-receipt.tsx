import { CheckCircle, ExternalLink, ArrowRight } from "lucide-react";
import { NetworkIcon } from "./network-icon";
import { TokenIcon } from "./token-icon";
import { VaultIcon } from "./vault-icon";

interface TxReceiptProps {
  action?: string;  // sent | swapped | deposited | redeemed
  network?: string;
  txHash?: string;
  // send
  amount?: string;
  token?: string;
  to?: string;
  // swap
  sell?: string;
  expectedBuy?: string;
  // deposit
  vault?: string;
  // redeem
  shares?: string;
  poweredBy?: string;
}

const networkIds: Record<string, number> = {
  base: 8453,
  arbitrum: 42161,
  ethereum: 1,
};

const explorerBase: Record<string, string> = {
  base: "https://basescan.org/tx/",
  arbitrum: "https://arbiscan.io/tx/",
  ethereum: "https://etherscan.io/tx/",
};

function shortenHash(hash: string) {
  return `${hash.slice(0, 10)}...${hash.slice(-8)}`;
}

function shortenAddress(addr: string) {
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

// Parse "100 USDC" → { amount: "100", symbol: "USDC" }
function parseTokenAmount(str: string) {
  const parts = str.trim().split(" ");
  return { amount: parts[0] ?? "", symbol: parts[1] ?? "" };
}

export function TxReceipt({
  action = "unknown",
  network = "base",
  txHash,
  amount,
  token,
  to,
  sell,
  expectedBuy,
  vault,
  shares,
  poweredBy,
}: TxReceiptProps) {
  const chainId = networkIds[network.toLowerCase()] ?? 8453;
  const explorerUrl = txHash ? `${explorerBase[network.toLowerCase()] ?? explorerBase.base}${txHash}` : null;

  const sellParsed = sell ? parseTokenAmount(sell) : null;
  const buyParsed = expectedBuy ? parseTokenAmount(expectedBuy) : null;

  return (
    <div className="my-4 w-full max-w-md rounded-xl border border-emerald-500/20 bg-black/40 p-5 shadow-lg backdrop-blur-md">
      {/* Header */}
      <div className="mb-4 flex items-center gap-2 border-b border-white/5 pb-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
          <CheckCircle className="h-4 w-4" />
        </div>
        <div>
          <h3 className="font-semibold capitalize text-white/90">Transaction Confirmed</h3>
          <div className="mt-0.5 flex items-center gap-1 text-xs text-white/50">
            <NetworkIcon chainId={chainId} className="h-3 w-3" />
            <span className="capitalize">{network}</span>
          </div>
        </div>
        <span className="ml-auto rounded-md bg-emerald-500/20 px-2 py-0.5 text-xs font-medium capitalize text-emerald-400">
          {action}
        </span>
      </div>

      {/* Details */}
      <div className="space-y-2 text-sm">
        {/* SEND */}
        {action === "sent" && amount && token && (
          <div className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2.5">
            <span className="text-white/50 text-xs">Amount</span>
            <span className="flex items-center gap-2 font-medium text-white/90">
              <TokenIcon symbol={token} className="h-4 w-4" />
              {amount} {token}
            </span>
          </div>
        )}
        {action === "sent" && to && (
          <div className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2.5">
            <span className="text-white/50 text-xs">To</span>
            <span className="font-mono text-xs text-white/80">{shortenAddress(to)}</span>
          </div>
        )}

        {/* SWAP */}
        {action === "swapped" && sellParsed && buyParsed && (
          <div className="flex items-stretch gap-2">
            <div className="flex-1 flex flex-col justify-center rounded-lg bg-white/5 px-3 py-2.5">
              <span className="text-white/50 text-xs mb-1">Sold</span>
              <span className="flex items-center gap-2 font-medium text-white/90 text-xs">
                <TokenIcon symbol={sellParsed.symbol} className="h-4 w-4" />
                {sellParsed.amount} {sellParsed.symbol}
              </span>
            </div>
            <div className="flex flex-col justify-center items-center px-1">
              <ArrowRight className="h-4 w-4 text-indigo-400/60" />
            </div>
            <div className="flex-1 flex flex-col justify-center rounded-lg bg-emerald-500/10 border border-emerald-500/10 px-3 py-2.5">
              <span className="text-emerald-300/70 text-xs mb-1">Received</span>
              <span className="flex items-center gap-2 font-medium text-emerald-300 text-xs">
                <TokenIcon symbol={buyParsed.symbol} className="h-4 w-4" />
                ~{buyParsed.amount} {buyParsed.symbol}
              </span>
            </div>
          </div>
        )}

        {/* DEPOSIT */}
        {action === "deposited" && amount && vault && (
          <div className="flex items-stretch gap-2">
            <div className="flex-1 flex flex-col justify-center rounded-lg bg-white/5 px-3 py-2.5">
              <span className="text-white/50 text-xs mb-1">Deposited</span>
              <span className="flex items-center gap-2 font-medium text-white/90 text-xs">
                <TokenIcon symbol={vault.replace(/^yo/, "")} className="h-4 w-4" />
                {amount}
              </span>
            </div>
            <div className="flex flex-col justify-center items-center px-1">
              <ArrowRight className="h-4 w-4 text-indigo-400/60" />
            </div>
            <div className="flex-1 flex flex-col justify-center rounded-lg bg-emerald-500/10 border border-emerald-500/10 px-3 py-2.5">
              <span className="text-emerald-300/70 text-xs mb-1">Into Vault</span>
              <span className="flex items-center gap-2 font-medium text-emerald-300 text-xs">
                <VaultIcon symbol={`yo${vault}` as any} className="size-4!" />
                yo{vault}
              </span>
            </div>
          </div>
        )}

        {/* REDEEM */}
        {action === "redeemed" && shares && vault && (
          <div className="flex items-stretch gap-2">
            <div className="flex-1 flex flex-col justify-center rounded-lg bg-white/5 px-3 py-2.5">
              <span className="text-white/50 text-xs mb-1">Redeemed</span>
              <span className="flex items-center gap-2 font-medium text-white/90 text-xs">
                <VaultIcon symbol={`yo${vault}` as any} className="size-4!" />
                {shares} yo{vault}
              </span>
            </div>
            <div className="flex flex-col justify-center items-center px-1">
              <ArrowRight className="h-4 w-4 text-indigo-400/60" />
            </div>
            <div className="flex-1 flex flex-col justify-center rounded-lg bg-emerald-500/10 border border-emerald-500/10 px-3 py-2.5">
              <span className="text-emerald-300/70 text-xs mb-1">Received</span>
              <span className="flex items-center gap-2 font-medium text-emerald-300 text-xs">
                <TokenIcon symbol={vault} className="h-4 w-4" />
                {vault}
              </span>
            </div>
          </div>
        )}

        {/* Powered By Badge */}
        {poweredBy && (
          <div className="flex justify-end pt-0.5">
            <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/25 bg-violet-500/10 px-2.5 py-0.5 text-[10px] font-medium text-violet-300/80 tracking-wide">
              <span className="h-1.5 w-1.5 rounded-full bg-violet-400/70" />
              Powered by {poweredBy}
            </span>
          </div>
        )}

        {/* TX Hash */}
        {txHash && (
          <a
            href={explorerUrl ?? "#"}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between rounded-lg border border-white/5 bg-white/5 px-3 py-2.5 transition-colors hover:bg-white/10 hover:border-white/10 group"
          >
            <span className="text-white/50 text-xs">Tx Hash</span>
            <span className="flex items-center gap-1.5 font-mono text-xs text-indigo-400 group-hover:text-indigo-300 transition-colors">
              {shortenHash(txHash)}
              <ExternalLink className="h-3 w-3" />
            </span>
          </a>
        )}
      </div>
    </div>
  );
}
