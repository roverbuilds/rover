import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Check,
  X,
  ShieldAlert,
  Zap,
  TrendingUp,
  Route,
  ArrowRight,
  Activity,
  Wallet,
} from "lucide-react";
import { NetworkIcon } from "./network-icon";
import { VaultIcon } from "./vault-icon";
import { cn } from "@/lib/utils";
import { TokenIcon } from "./token-icon";

interface TransactionPreviewProps {
  action?: string;
  network?: string;
  token?: string;
  amount?: string;
  expectedBuyAmount?: string;
  expectedAssets?: string;
  expectedShares?: string;
  depositAmount?: string;
  depositAsset?: string;
  sellAmount?: string;
  sellToken?: string;
  buyToken?: string;
  gasFeeUsd?: string;
  paymasterToken?: string;
  vault?: string;
  vaultApy?: string;
  vaultTvl?: string;
  exchangeRate?: string;
  toAddress?: string;
  dexRoute?: string;
  fulfillment?: string;
  poweredBy?: string;
  onApprove?: () => void;
  onReject?: () => void;
  disabled?: boolean;
}

const networkNames: Record<string, string> = {
  base: "Base",
  arbitrum: "Arbitrum",
  ethereum: "Ethereum",
};

const networkIds: Record<string, number> = {
  base: 8453,
  arbitrum: 42161,
  ethereum: 1,
};

const DexColorMap: Record<string, string> = {
  uniswap: "#ff007a",
  sushiswap: "#0d59d3",
  curve: "#2362b8",
  balancer: "#384250",
  pancake: "#1fc7d4",
  aerodrome: "#0050ff",
  camelot: "#ff5a00",
  baseswap: "#0052ff",
  kyber: "#31cb9e",
  dodo: "#eacb47",
  "0x": "#2c3e50",
  hashflow: "#2b2b2b",
  woofi: "#7ce0da",
  maverick: "#51179e",
  alienbase: "#3b82f6",
  swapbased: "#ff3b3b",
  synthswap: "#8b5cf6",
  smardex: "#10b981",
  velocimeter: "#14b8a6",
  dackie: "#f59e0b",
  default: "#6366f1", // indigo-500
};

function getDexColor(dexName: string) {
  const norm = dexName.toLowerCase();
  for (const [key, color] of Object.entries(DexColorMap)) {
    if (norm.includes(key)) return color;
  }
  return DexColorMap.default;
}

export function TransactionPreview({
  action = "unknown",
  network = "base",
  token,
  amount,
  expectedBuyAmount,
  expectedAssets,
  expectedShares,
  depositAmount,
  depositAsset,
  sellAmount,
  sellToken,
  buyToken,
  gasFeeUsd,
  paymasterToken,
  vault,
  vaultApy,
  vaultTvl,
  exchangeRate,
  toAddress,
  dexRoute,
  fulfillment,
  poweredBy,
  onApprove,
  onReject,
  disabled = false,
}: TransactionPreviewProps) {
  const chainId = networkIds[network.toLowerCase()] || 8453;
  const netName = networkNames[network.toLowerCase()] || network;

  const [interactionState, setInteractionState] = useState<
    "idle" | "approved" | "rejected"
  >("idle");

  const handleApprove = () => {
    setInteractionState("approved");
    onApprove?.();
  };

  const handleReject = () => {
    setInteractionState("rejected");
    onReject?.();
  };

  const isGrayscale = disabled && interactionState === "idle";
  const hideButtons = disabled;

  // Resolve unified labels for swap vs send vs deposit
  const mainToken = token || depositAsset || sellToken;
  const mainAmount = amount || depositAmount || sellAmount;
  const receiveAmount = expectedBuyAmount || expectedAssets || expectedShares;
  const receiveToken =
    buyToken ||
    (action === "deposit" && vault
      ? vault
      : action === "redeem"
        ? token
        : undefined);

  // Parse DEX colors
  const dexes = dexRoute ? dexRoute.split(" -> ") : [];
  const firstColor =
    dexes.length > 0 ? getDexColor(dexes[0]) : DexColorMap.default;
  const lastColor =
    dexes.length > 1 ? getDexColor(dexes[dexes.length - 1]) : firstColor;

  return (
    <div
      className={cn(
        "my-4 w-full max-w-md rounded-xl border border-white/10 p-5 shadow-lg backdrop-blur-md transition-all duration-500",
        isGrayscale ? "bg-black/20 grayscale opacity-80" : "bg-black/40"
      )}
    >
      <div className="mb-4 flex items-center justify-between border-b border-white/5 pb-3">
        <div className="flex items-center gap-2">
          <div
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-full transition-colors",
              isGrayscale
                ? "bg-white/10 text-white/50"
                : "bg-indigo-500/20 text-indigo-400"
            )}
          >
            <Zap className="h-4 w-4" />
          </div>
          <div>
            <h3
              className={cn(
                "font-semibold capitalize transition-colors flex items-center gap-2",
                isGrayscale ? "text-white/60" : "text-white/90"
              )}
            >
              {action.replace(/_/g, " ")} Preview
            </h3>
            <div className="text-xs text-white/50 flex items-center gap-1 mt-0.5">
              <NetworkIcon chainId={chainId} className="h-3 w-3" />
              {netName} Network
            </div>
          </div>
        </div>

        {/* Status Badge Top Right */}
        <div className="flex items-center gap-3">
          {vault && (
            <div className="group relative pr-1 pt-1 cursor-help">
              <VaultIcon
                symbol={vault as any}
                className="size-8! rounded-full shadow-lg shadow-black/50"
              />
              <div className="absolute -bottom-7 right-0 whitespace-nowrap rounded-md bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100 border border-white/10 z-10 pointer-events-none">
                Target: {vault}
              </div>
            </div>
          )}
          {interactionState === "approved" && (
            <span className="flex items-center gap-1 rounded-md bg-emerald-500/20 px-2 py-1 text-xs font-medium text-emerald-400">
              <Check className="h-3 w-3" /> Approved
            </span>
          )}
          {interactionState === "rejected" && (
            <span className="flex items-center gap-1 rounded-md bg-red-500/20 px-2 py-1 text-xs font-medium text-red-400">
              <X className="h-3 w-3" /> Rejected
            </span>
          )}
        </div>
      </div>

      <div className="space-y-3 text-sm mt-2">
        {/* Full To Address block (Above amount) */}
        {toAddress && (
          <div className="flex flex-col gap-1.5 rounded-lg bg-white/5 px-3 py-2.5">
            <span className="text-white/50 flex items-center gap-1.5 text-xs">
              <Wallet className="h-3 w-3" /> Target Address
            </span>
            <span className="font-medium text-white/90 text-sm font-mono tracking-tight leading-tight break-all">
              {toAddress}
            </span>
          </div>
        )}

        {/* Horizontal Input / Output Row */}
        {(mainAmount || receiveAmount) && (
          <div className="flex items-stretch gap-2 mb-2">
            {/* Input Side */}
            {mainAmount && (
              <div className="flex-1 flex flex-col justify-center rounded-lg bg-white/5 px-3 py-2.5">
                <span className="text-white/50 text-xs mb-1">
                  {action === "swap"
                    ? "Sell"
                    : action === "deposit"
                      ? "Deposit"
                      : action === "redeem"
                        ? "Redeem"
                        : "Amount"}
                </span>
                <span className="font-medium text-white flex items-center gap-2 text-sm">
                  {mainToken && (
                    <TokenIcon symbol={mainToken} className="h-5 w-5" />
                  )}
                  {mainAmount} {mainToken}
                </span>
              </div>
            )}

            {/* Arrow Divider */}
            {mainAmount && receiveAmount && (
              <div className="flex flex-col justify-center items-center px-1">
                <ArrowRight
                  className={cn(
                    "h-4 w-4",
                    isGrayscale ? "text-white/20" : "text-indigo-400/60"
                  )}
                />
              </div>
            )}

            {/* Output Side */}
            {receiveAmount && receiveAmount !== "null" && action !== "send" && (
              <div
                className={cn(
                  "flex-1 flex flex-col justify-center rounded-lg px-3 py-2.5",
                  isGrayscale
                    ? "bg-white/5"
                    : "bg-indigo-500/10 border border-indigo-500/10"
                )}
              >
                <span
                  className={cn(
                    "text-xs mb-1",
                    isGrayscale ? "text-white/50" : "text-indigo-300/70"
                  )}
                >
                  {action === "swap" ? "Expected Buy" : "Expected Receive"}
                </span>
                <span
                  className={cn(
                    "font-medium flex items-center gap-2 text-sm",
                    isGrayscale ? "text-white/80" : "text-indigo-300"
                  )}
                >
                  {receiveToken &&
                    (receiveToken.startsWith("yo") ? (
                      <VaultIcon
                        symbol={receiveToken as any}
                        className="size-5!"
                      />
                    ) : (
                      <TokenIcon symbol={receiveToken} className="h-5 w-5" />
                    ))}
                  ~{receiveAmount} {receiveToken}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Vault Context Data */}
        {vaultApy && (
          <div className="flex justify-between items-center rounded-lg bg-white/5 px-3 py-2">
            <span className="text-white/50 flex items-center gap-1.5">
              <TrendingUp className="h-3 w-3" /> APY View
            </span>
            <span className="font-medium text-emerald-400 text-xs whitespace-nowrap">
              {vaultApy}
            </span>
          </div>
        )}

        {exchangeRate && (
          <div className="flex justify-between items-center rounded-lg bg-white/5 px-3 py-2">
            <span className="text-white/50 flex items-center gap-1.5">
              <Activity className="h-3 w-3" /> Rate
            </span>
            <span className="font-medium text-white/80 text-xs text-right whitespace-pre-wrap">
              {exchangeRate}
            </span>
          </div>
        )}

        {dexRoute && (
          <div className="relative group mt-2">
            {/* Background Glow (Behind the element) */}
            <div
              className="absolute -inset-0.5 rounded-lg blur opacity-30 transition-opacity duration-500 group-hover:opacity-60 z-0"
              style={{
                backgroundImage: `linear-gradient(to top right, ${firstColor}, ${lastColor})`,
              }}
            />
            {/* Actual Row Container */}
            <div className="relative z-10 flex justify-between items-center rounded-lg bg-[#111] px-3 py-2 border border-white/5">
              <span className="text-white/50 text-xs flex items-center gap-1.5">
                <Route className="h-3 w-3" /> DEX Route
              </span>
              <span
                className="font-medium text-white/90 text-xs truncate max-w-50"
                title={dexRoute}
              >
                {dexRoute}
              </span>
            </div>
          </div>
        )}

        {/* Gas Field */}
        {gasFeeUsd && (
          <div className="flex justify-between items-center rounded-lg bg-white/5 px-3 py-2 border border-white/5">
            <span className="text-white/50 text-xs flex items-center gap-1.5">
              <ShieldAlert className="h-3 w-3" /> Est. Gas Fee
            </span>
            <span className="font-medium text-white/80 text-xs">
              ${gasFeeUsd}{" "}
              {paymasterToken ? `(via ${paymasterToken})` : "(Native)"}
            </span>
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
      </div>

      {/* Interactive Actions */}
      {!hideButtons && (
        <div className="mt-5 grid grid-cols-2 gap-3 relative overflow-hidden">
          <Button
            variant="outline"
            onClick={handleReject}
            disabled={disabled}
            className={cn(
              "transition-all duration-500 ease-out border-red-500/30 bg-red-500/10 text-red-400 hover:bg-red-500/20 hover:text-red-300",
              interactionState === "rejected" &&
                "col-span-2 shadow-[0_0_20px_rgba(239,68,68,0.2)]",
              interactionState === "approved" && "hidden"
            )}
          >
            <X className="mr-2 h-4 w-4" /> Reject
          </Button>
          <Button
            onClick={handleApprove}
            disabled={disabled}
            className={cn(
              "transition-all duration-500 ease-out bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 border border-emerald-500/30",
              interactionState === "approved" &&
                "col-span-2 shadow-[0_0_20px_rgba(16,185,129,0.2)]",
              interactionState === "rejected" && "hidden"
            )}
          >
            <Check className="mr-2 h-4 w-4" /> Approve
          </Button>
        </div>
      )}
    </div>
  );
}
