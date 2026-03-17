"use client";

import { useAuth } from "@/hooks/use-auth";
import { useState, useMemo, useRef, useEffect } from "react";
import { useWalletBalances } from "@/hooks/use-wallet-balances";
import {
  LogOut,
  RefreshCw,
  Copy,
  Settings,
  Loader2,
  QrCode,
  ArrowUpRight,
  ArrowLeft,
  ChevronDown,
  AlertTriangle,
} from "lucide-react";
import QRCode from "react-qr-code";
import { useSmartWallets } from "@privy-io/react-auth/smart-wallets";
import {
  encodeFunctionData,
  parseUnits,
  formatUnits,
  isAddress,
  createPublicClient,
  http,
  fallback,
} from "viem";
import { ScrollArea } from "@/components/ui/scroll-area";
import { VaultIcon } from "@/components/vault-icon";

const erc20TransferAbi = {
  inputs: [
    { name: "recipient", type: "address" },
    { name: "amount", type: "uint256" },
  ],
  name: "transfer",
  outputs: [{ name: "", type: "bool" }],
  stateMutability: "nonpayable",
  type: "function",
} as const;

import { NetworkIcon } from "@/components/network-icon";
import { CHAIN_NAMES } from "@/lib/tokens";

import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import {
  useSessionKeys,
  type Duration,
  type ApprovalStep,
} from "@/hooks/use-session-keys";
import { getChainName, getChain, getRpcUrls } from "@/lib/chains";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const DURATION_OPTIONS: { value: Duration; label: string }[] = [
  { value: "1d", label: "1 Day" },
  { value: "1w", label: "1 Week" },
  { value: "1m", label: "1 Month" },
];

const CHAIN_STEP_LABELS: Record<ApprovalStep, string> = {
  idle: "Enable",
  initializing: "Preparing...",
  signing: "Sign in wallet...",
  storing: "Saving...",
  done: "Enabled!",
  error: "Retry",
};

function formatExpiry(expiresAt: string | null): string {
  if (!expiresAt) return "";
  const diff = new Date(expiresAt).getTime() - Date.now();
  if (diff <= 0) return "Expired";
  const hours = Math.floor(diff / (1000 * 60 * 60));
  const days = Math.floor(hours / 24);
  if (days > 0) return `${days}d ${hours % 24}h remaining`;
  const mins = Math.floor((diff / (1000 * 60)) % 60);
  return `${hours}h ${mins}m remaining`;
}

export function Wallet() {
  const { walletAddress, smartWalletAddress, logout } = useAuth();
  const [isWalletOpen, setIsWalletOpen] = useState(false);
  const [view, setView] = useState<"tokens" | "settings" | "send" | "deposit">(
    "tokens"
  );
  const [prevView, setPrevView] = useState<
    "tokens" | "settings" | "send" | "deposit"
  >("tokens");

  const [isAssetSelectorOpen, setIsAssetSelectorOpen] = useState(false);
  const [selectedAssetSymbol, setSelectedAssetSymbol] = useState<string | null>(
    null
  );
  const [selectedSendChain, setSelectedSendChain] = useState<number>(8453);
  const [expandedTokenSymbol, setExpandedTokenSymbol] = useState<string | null>(
    null
  );

  const [sendRecipient, setSendRecipient] = useState("");
  const [sendAmount, setSendAmount] = useState("");
  const [isSending, setIsSending] = useState(false);
  const { client: smartWalletClient } = useSmartWallets();

  // Paymaster gas estimate state
  type GasEstimate =
    | { mode: "erc20"; ethAmount: number; tokenAmount: number }
    | { mode: "native"; ethAmount: number }
    | null;
  const [gasEstimate, setGasEstimate] = useState<GasEstimate>(null);
  const [isEstimatingGas, setIsEstimatingGas] = useState(false);
  const [gasPaymentAsset, setGasPaymentAsset] = useState<
    "ETH" | "USDC" | "USDT"
  >("ETH");
  const [isPayInDropdownOpen, setIsPayInDropdownOpen] = useState(false);

  const VIEW_ORDER = ["tokens", "deposit", "send", "settings"];

  const CHAIN_DISPLAY_NAMES: Record<number, string> = {
    1: "Ethereum",
    8453: "Base",
    42161: "Arbitrum",
  };

  const handleSetView = (
    newView: "tokens" | "settings" | "send" | "deposit"
  ) => {
    setPrevView(view);
    setView(newView);
  };

  const getTabClasses = (tabId: string) => {
    const myIdx = VIEW_ORDER.indexOf(tabId);
    const currentIdx = VIEW_ORDER.indexOf(view);

    let transform = "translate-x-0";
    if (myIdx < currentIdx) transform = "-translate-x-full";
    if (myIdx > currentIdx) transform = "translate-x-full";

    const isParticipating = tabId === view || tabId === prevView;
    const transitionClass = isParticipating
      ? "transition-transform duration-400 ease-[cubic-bezier(0.23,1,0.32,1)]"
      : "transition-none";

    return `absolute inset-0 w-full h-full ${transitionClass} ${transform}`;
  };
  const {
    balances,
    prices,
    isLoading: isWalletLoading,
    refresh: refreshWallet,
  } = useWalletBalances();
  const walletRef = useRef<HTMLDivElement>(null);

  // Settings logic
  const {
    statuses,
    chainSteps,
    error,
    hasActiveKeys,
    fetchStatus,
    enableSessionKey,
    revokeKey,
    clearError,
  } = useSessionKeys();
  const [selectedDuration, setSelectedDuration] = useState<Duration>("1d");
  const isAnyChainLoading = Object.values(chainSteps).some(
    (s) => s === "initializing" || s === "signing" || s === "storing"
  );

  useEffect(() => {
    if (isWalletOpen && view === "settings") {
      fetchStatus();
      clearError();
    }
  }, [isWalletOpen, view, fetchStatus, clearError]);

  const activeAddress = smartWalletAddress || walletAddress;
  const truncatedAddress = activeAddress
    ? `${activeAddress.slice(0, 6)}...${activeAddress.slice(-4)}`
    : null;

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        walletRef.current &&
        !walletRef.current.contains(event.target as Node)
      ) {
        setIsAssetSelectorOpen(false);
        setIsPayInDropdownOpen(false);
        // Prevent closing if interacting with Privy's dialogs or modals
        const target = event.target as HTMLElement;
        const isPrivyModal =
          target.closest("#privy-dialog") || target.closest('[id^="privy"]');

        if (!isPrivyModal) {
          setIsWalletOpen(false);
        }
      }
    }
    if (isWalletOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isWalletOpen]);

  const { unifiedTokens, rawTokens } = useMemo(() => {
    if (!balances || balances.length === 0)
      return { unifiedTokens: [], rawTokens: [] };

    // Abstract tokens into base variants
    const getBaseSymbol = (sym: string) => {
      if (["USDC", "USDT", "DAI", "USDbC"].includes(sym)) return "USD";
      if (["EURC", "EURA"].includes(sym)) return "EUR";
      if (["cbBTC", "wBTC", "WBTC", "tBTC"].includes(sym)) return "BTC";
      if (["weETH", "wETH", "WETH", "rETH", "wstETH"].includes(sym))
        return "ETH";
      return sym;
    };

    const DEFILLAMA_CHAIN_NAMES: Record<number, string> = {
      1: "ethereum",
      8453: "base",
      42161: "arbitrum",
    };

    const getPrice = (chainId: number, address: string, symbol?: string) => {
      const dlChain = DEFILLAMA_CHAIN_NAMES[chainId];
      if (!dlChain) return 0;
      // Native ETH
      if (address === "native") {
        return (
          prices[`${dlChain}:0x0000000000000000000000000000000000000000`] || 0
        );
      }
      // Try chain:address (underlying tokens)
      const chainPrice = prices[`${dlChain}:${address}`.toLowerCase()];
      if (chainPrice) return chainPrice;
      // Vault share tokens: fall back to symbol key set by useVaultPrices
      if (symbol) return prices[symbol.toLowerCase()] || 0;
      return 0;
    };

    type AggregatedToken = {
      symbol: string;
      baseSymbol: string; // The unified symbol (e.g. "USD")
      isVaultShare: boolean;
      totalAmount: number;
      totalUsdValue: number;
      price: number;
      priceSum: number;
      priceCount: number;
      chains: number[];
      address: string;
    };

    const tokenMap = new Map<string, AggregatedToken>();
    const rawMap = new Map<string, AggregatedToken>();

    const updateMap = (
      map: Map<string, AggregatedToken>,
      symbolKey: string,
      symbolDisplay: string,
      val: number,
      price: number,
      isVaultShare: boolean,
      chainId: number,
      address: string
    ) => {
      const existing = map.get(symbolKey);
      if (existing) {
        existing.totalAmount += val;
        existing.totalUsdValue += val * price;
        if (price > 0) {
          existing.priceSum += price;
          existing.priceCount += 1;
          existing.price = existing.priceSum / existing.priceCount;
        }
        if (!existing.chains.includes(chainId)) existing.chains.push(chainId);
      } else {
        map.set(symbolKey, {
          symbol: symbolDisplay,
          baseSymbol: symbolDisplay,
          isVaultShare,
          totalAmount: val,
          totalUsdValue: val * price,
          price,
          priceSum: price > 0 ? price : 0,
          priceCount: price > 0 ? 1 : 0,
          chains: [chainId],
          address,
        });
      }
    };

    for (const chain of balances) {
      if (chain.nativeBalance > BigInt(0)) {
        const val = parseFloat(chain.nativeFormatted) || 0;
        const price = getPrice(chain.chainId, "native");
        updateMap(
          tokenMap,
          "ETH",
          "ETH",
          val,
          price,
          false,
          chain.chainId,
          "native"
        );
        updateMap(
          rawMap,
          `${chain.chainId}-ETH`,
          "ETH",
          val,
          price,
          false,
          chain.chainId,
          "native"
        );
      }

      for (const t of chain.tokens) {
        if (t.balance > BigInt(0)) {
          const val = parseFloat(t.formatted) || 0;
          const displaySymbol = getBaseSymbol(t.symbol);
          const price = getPrice(
            chain.chainId,
            t.address,
            t.isVaultShare ? t.symbol : undefined
          );

          updateMap(
            tokenMap,
            displaySymbol,
            displaySymbol,
            val,
            price,
            t.isVaultShare || false,
            t.chainId,
            t.address
          );
          updateMap(
            rawMap,
            `${t.chainId}-${t.symbol}`,
            t.symbol,
            val,
            price,
            t.isVaultShare || false,
            t.chainId,
            t.address
          );

          // Force the base symbol manually on raw map instances just created or updated so it can be correctly matched
          const rawEntry = rawMap.get(`${t.chainId}-${t.symbol}`);
          if (rawEntry) rawEntry.baseSymbol = displaySymbol;
        }
      }
    }

    const pinYoFirst = (a: AggregatedToken, b: AggregatedToken) => {
      if (a.symbol === "YO") return -1;
      if (b.symbol === "YO") return 1;
      return b.totalUsdValue - a.totalUsdValue;
    };

    return {
      unifiedTokens: Array.from(tokenMap.values()).sort(pinYoFirst),
      rawTokens: Array.from(rawMap.values()).sort(pinYoFirst),
    };
  }, [balances, prices]);

  const filteredTokens = rawTokens.filter(
    (t) => t.chains.includes(selectedSendChain) && t.symbol !== "YO"
  );
  const activeSymbol =
    selectedAssetSymbol ||
    (filteredTokens.length > 0 ? filteredTokens[0].symbol : null);
  const activeToken = filteredTokens.find((t) => t.symbol === activeSymbol);

  const totalPortfolioUsd = unifiedTokens.reduce(
    (sum, token) => sum + token.totalUsdValue,
    0
  );

  // Deriving Gas Fee & Insufficient Balance State
  const { estimatedFee, estimatedFiat, isGasInsufficient, activeTokenBalance } =
    useMemo(() => {
      const DEFILLAMA_NAMES: Record<number, string> = {
        1: "ethereum",
        8453: "base",
        42161: "arbitrum",
      };
      const dlChain = DEFILLAMA_NAMES[selectedSendChain];
      const ethPriceUSD =
        prices[`${dlChain}:0x0000000000000000000000000000000000000000`] || 0;

      let fee = 0;
      let fiat = 0;
      if (gasEstimate?.mode === "native") {
        fee = gasEstimate.ethAmount;
        fiat = fee * ethPriceUSD;
      }

      const chainData = balances.find((b) => b.chainId === selectedSendChain);
      let gasAssetBalance = 0;
      if (gasPaymentAsset === "ETH") {
        gasAssetBalance = parseFloat(
          formatUnits(chainData?.nativeBalance || BigInt(0), 18)
        );
      }

      let tokenBalance = 0;
      if (activeToken) {
        if (activeToken.symbol === "ETH") {
          tokenBalance = parseFloat(
            formatUnits(chainData?.nativeBalance || BigInt(0), 18)
          );
        } else {
          const tDat = chainData?.tokens.find(
            (t) => t.symbol === activeToken.symbol
          );
          tokenBalance = tDat
            ? parseFloat(formatUnits(tDat.balance, tDat.decimals))
            : 0;
        }
      }

      let remainingForGas = gasAssetBalance;
      if (activeToken?.symbol === gasPaymentAsset && sendAmount) {
        remainingForGas -= parseFloat(sendAmount) || 0;
      }

      return {
        estimatedFee: fee,
        estimatedFiat: fiat,
        isGasInsufficient: remainingForGas < fee,
        activeTokenBalance: tokenBalance,
      };
    }, [
      selectedSendChain,
      gasPaymentAsset,
      prices,
      gasEstimate,
      balances,
      activeToken,
      sendAmount,
    ]);

  // Frontend-only gas estimation
  useEffect(() => {
    if (view !== "send") return;
    const tok = activeToken;
    if (!tok) {
      setGasEstimate(null);
      return;
    }

    const isNativeTransfer = tok.symbol === "ETH";
    const transferContractAddress = isNativeTransfer
      ? "native"
      : (balances
          .find((b) => b.chainId === selectedSendChain)
          ?.tokens.find((t) => t.symbol === tok.symbol)?.address ?? null);

    if (!transferContractAddress) {
      setGasEstimate(null);
      return;
    }

    // 1. Get the address we are sending TO (dummy address for estimation)
    const txTo = isNativeTransfer
      ? "0x0000000000000000000000000000000000000001"
      : transferContractAddress;

    // 2. Build calldata for the requested transfer
    let txData: `0x${string}` = "0x";
    if (!isNativeTransfer) {
      // ERC20 transfer(address,uint256) dummy calldata
      txData = `0xa9059cbb00000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000000001`;
    }

    const estimateNatively = async () => {
      setIsEstimatingGas(true);
      try {
        const urls = getRpcUrls(selectedSendChain);
        const transports =
          urls.length > 0 ? fallback(urls.map((url) => http(url))) : http();

        const publicClient = createPublicClient({
          chain: getChain(selectedSendChain),
          transport: transports,
        });

        const fromAddress = (smartWalletAddress ||
          walletAddress ||
          "0x0000000000000000000000000000000000000001") as `0x${string}`;

        let gasUnits = BigInt(90000);
        try {
          gasUnits = await publicClient.estimateGas({
            account: fromAddress,
            to: txTo as `0x${string}`,
            data: txData,
            value: isNativeTransfer ? BigInt(1) : BigInt(0),
          });
        } catch (e) {
          gasUnits = BigInt(90000);
        }

        const gasPrice = await publicClient.getGasPrice();
        // Add 20% safety buffer for paymaster overhead
        const totalWei = (gasUnits * gasPrice * BigInt(120)) / BigInt(100);
        const ethAmount = Number(formatUnits(totalWei, 18));

        setGasEstimate({ mode: "native", ethAmount });
      } catch (err) {
        setGasEstimate(null);
      } finally {
        setIsEstimatingGas(false);
      }
    };

    // Initial estimate
    estimateNatively();

    // 10s auto-refresh
    const intervalId = setInterval(() => {
      estimateNatively();
    }, 10000);

    return () => clearInterval(intervalId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    view,
    selectedSendChain,
    activeSymbol,
    gasPaymentAsset,
    prices,
    walletAddress,
    smartWalletAddress,
  ]);

  const handleCopyAddress = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (activeAddress) {
      navigator.clipboard.writeText(activeAddress);
      toast.success("Address copied to clipboard!");
    }
  };

  const handleCopyTokenAddress = (
    e: React.MouseEvent,
    tokenAddress: string
  ) => {
    e.stopPropagation();
    if (tokenAddress && tokenAddress !== "native") {
      navigator.clipboard.writeText(tokenAddress);
      toast.success("Contract address copied!");
    } else {
      toast.error("Cannot copy native token address");
    }
  };

  const handleSendFromRawToken = (rawToken: (typeof rawTokens)[0]) => {
    setSelectedSendChain(rawToken.chains[0]);
    setSelectedAssetSymbol(rawToken.symbol);
    handleSetView("send");
  };

  const handleSend = async () => {
    if (!smartWalletClient) {
      toast.error("Smart wallet not connected");
      return;
    }
    if (!isAddress(sendRecipient)) {
      toast.error("Invalid recipient address");
      return;
    }
    if (!sendAmount || isNaN(Number(sendAmount)) || Number(sendAmount) <= 0) {
      toast.error("Invalid amount");
      return;
    }
    if (!activeToken) {
      toast.error("No asset selected");
      return;
    }

    let isNative = false;
    let tokenAddress = "0x0";
    let tokenDecimals = 18;

    if (activeToken.symbol === "ETH") {
      isNative = true;
    } else {
      const chainData = balances.find((b) => b.chainId === selectedSendChain);
      const tokenData = chainData?.tokens.find(
        (t) => t.symbol === activeToken.symbol
      );
      if (!tokenData) {
        toast.error("Token details not found");
        return;
      }
      tokenAddress = tokenData.address;
      tokenDecimals = tokenData.decimals;
    }

    setIsSending(true);
    const toastId = toast.loading("Sending transaction...");

    try {
      const amountBigInt = parseUnits(sendAmount, tokenDecimals);

      if (amountBigInt > BigInt(0)) {
        let currentBalance = BigInt(0);
        if (isNative) {
          const chainData = balances.find(
            (b) => b.chainId === selectedSendChain
          );
          currentBalance = chainData?.nativeBalance || BigInt(0);
        } else {
          const chainData = balances.find(
            (b) => b.chainId === selectedSendChain
          );
          const tokenData = chainData?.tokens.find(
            (t) => t.symbol === activeToken.symbol
          );
          currentBalance = tokenData?.balance || BigInt(0);
        }

        if (amountBigInt > currentBalance) {
          toast.error("Insufficient balance", { id: toastId });
          setIsSending(false);
          return;
        }
      }

      await smartWalletClient.switchChain({ id: selectedSendChain });

      let hash;
      const calls: any[] = [];

      if (isNative) {
        hash = await smartWalletClient.sendTransaction({
          to: sendRecipient as `0x${string}`,
          value: amountBigInt,
        });
      } else {
        // Build the main transfer call
        const transferData = encodeFunctionData({
          abi: [erc20TransferAbi],
          functionName: "transfer",
          args: [sendRecipient as `0x${string}`, amountBigInt],
        });

        const mainCall: any = {
          to: tokenAddress as `0x${string}`,
          data: transferData,
          value: BigInt(0),
        };

        toast.loading("Executing transfer...", { id: toastId });

        hash = await smartWalletClient.sendTransaction({
          to: mainCall.to,
          data: mainCall.data,
          value: mainCall.value,
        });
      }

      toast.success(
        <div className="flex flex-col gap-1">
          <span>Transaction sent!</span>
          <a
            href={
              selectedSendChain === 8453
                ? `https://basescan.org/tx/${hash}`
                : selectedSendChain === 42161
                  ? `https://arbiscan.io/tx/${hash}`
                  : `https://etherscan.io/tx/${hash}`
            }
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-blue-400 hover:underline"
          >
            View on Explorer
          </a>
        </div>,
        { id: toastId }
      );
      setSendAmount("");
      setSendRecipient("");

      // Refresh wallet balance
      refreshWallet();
    } catch (e: any) {
      console.error(e);
      toast.error(e.shortMessage || e.message || "Transaction failed", {
        id: toastId,
      });
    } finally {
      setIsSending(false);
    }
  };

  const handleMax = () => {
    if (activeToken) {
      const isNative = activeToken.symbol === "ETH";
      if (isNative) {
        const ethData = balances.find(
          (b) => b.chainId === selectedSendChain
        )?.nativeBalance;
        const fullBalance = ethData ? parseFloat(formatUnits(ethData, 18)) : 0;
        // Deduct estimated gas if paying in ETH
        const gasDeduct =
          gasPaymentAsset === "ETH" && gasEstimate?.mode === "native"
            ? gasEstimate.ethAmount * 1.1
            : 0;
        setSendAmount(Math.max(fullBalance - gasDeduct, 0).toFixed(6));
      } else {
        const chainData = balances.find((b) => b.chainId === selectedSendChain);
        const tokenData = chainData?.tokens.find(
          (t) => t.symbol === activeToken.symbol
        );
        if (tokenData) {
          const fullBalance = parseFloat(
            formatUnits(tokenData.balance, tokenData.decimals)
          );
          // Deduct estimated gas if paying in this specific token
          let gasDeduct = 0;
          if (
            gasPaymentAsset === activeToken.symbol &&
            gasEstimate?.mode === "erc20"
          ) {
            gasDeduct = gasEstimate.tokenAmount * 1.1; // 10% safety buffer
          }
          setSendAmount(Math.max(fullBalance - gasDeduct, 0).toFixed(6));
        }
      }
    }
  };

  // Helper
  const getDisplaySymbol = (t: (typeof rawTokens)[0]) => t.symbol;

  // Derived from gasEstimate state
  const isNativeToken = activeToken?.symbol === "ETH";
  const isPaymasterSupported = gasEstimate?.mode === "erc20";
  const activeTokenContractAddress = (() => {
    if (!activeToken || isNativeToken) return null;
    const chainData = balances.find((b) => b.chainId === selectedSendChain);
    return (
      chainData?.tokens
        .find((t) => t.symbol === activeToken.symbol)
        ?.address?.toLowerCase() ?? null
    );
  })();

  return (
    <div className="relative" ref={walletRef}>
      <button
        onClick={() => setIsWalletOpen(!isWalletOpen)}
        className={`flex items-center gap-2.5 px-3 py-1.5 rounded-lg border transition-all duration-300 group cursor-pointer select-none ${
          isWalletOpen
            ? "border-white/30 bg-white/10 shadow-[0_0_15px_rgba(255,255,255,0.1)]"
            : "border-white/10 bg-black/50 hover:border-white/30 hover:bg-white/5 hover:shadow-[0_0_15px_rgba(255,255,255,0.05)]"
        }`}
      >
        <div className="relative flex items-center justify-center">
          <div className="absolute inset-0 rounded-full bg-white/20 blur-xs opacity-0 group-hover:opacity-100 transition-opacity" />
          <div className="relative w-2 h-2 rounded-full bg-white border border-white/50 shadow-[0_0_8px_rgba(255,255,255,0.8)]" />
        </div>

        <div className="flex flex-col items-start leading-none gap-0.5">
          <span className="text-[10px] text-white/50 font-medium font-mono uppercase tracking-wider">
            {truncatedAddress}
          </span>
          <span className="text-xs font-bold text-white tabular-nums drop-shadow-[0_0_8px_rgba(255,255,255,0.3)]">
            $
            {totalPortfolioUsd.toLocaleString("en-US", {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </span>
        </div>
      </button>

      {/* Wallet Dropdown Panel */}
      <div
        className={`absolute top-[calc(100%+12px)] right-0 w-100 bg-neutral-950/90 backdrop-blur-3xl border border-white/10 rounded-2xl shadow-[0_0_40px_rgba(0,0,0,0.8)] z-100 flex flex-col overflow-hidden origin-top-right transition-all duration-400 ease-[cubic-bezier(0.23,1,0.32,1)] ${
          isWalletOpen
            ? "opacity-100 scale-100 translate-y-0 pointer-events-auto"
            : "opacity-0 scale-95 -translate-y-2 pointer-events-none"
        }`}
      >
        {/* Panel Header */}
        <div className="flex flex-col p-5 border-b border-white/5 bg-white/5 gap-4">
          <div className="flex items-center justify-between">
            <div
              className="flex items-center gap-2 hover:bg-white/5 px-2 py-1 -ml-2 rounded-md transition-colors cursor-pointer"
              onClick={handleCopyAddress}
            >
              <div className="w-8 h-8 rounded-full bg-linear-to-br from-blue-500 to-purple-600 flex items-center justify-center shrink-0 border border-white/20"></div>
              <div className="flex flex-col">
                <span className="text-sm font-semibold text-white/90 font-mono flex items-center gap-1.5 select-none">
                  {truncatedAddress} <Copy className="w-3 h-3 text-white/30" />
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={refreshWallet}
                disabled={isWalletLoading || view === "settings"}
                className={`p-1.5 rounded-md text-white/40 hover:text-white/80 transition-colors cursor-pointer ${view === "settings" ? "opacity-30 cursor-not-allowed" : "hover:bg-white/5"}`}
              >
                <RefreshCw
                  className={`w-4 h-4 ${isWalletLoading && view === "tokens" ? "animate-spin" : ""}`}
                />
              </button>
              <button
                onClick={() =>
                  handleSetView(view === "settings" ? "tokens" : "settings")
                }
                className={`p-1.5 rounded-md text-white/40 transition-colors cursor-pointer ${view === "settings" ? "bg-white/10 text-white" : "hover:text-white/80 hover:bg-white/5"}`}
                title={view === "settings" ? "Back to Tokens" : "Settings"}
              >
                <Settings className="w-4 h-4" />
              </button>
              <button
                onClick={logout}
                className="p-1.5 rounded-md text-white/40 hover:text-red-400 hover:bg-white/5 transition-colors cursor-pointer"
                title="Disconnect"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between w-full">
            <div className="flex gap-4 select-none">
              <button
                onClick={() => handleSetView("tokens")}
                className={`text-xs font-bold uppercase tracking-wider pb-1 transition-colors ${view === "tokens" ? "text-white border-b-2 border-white" : "text-white/30 border-b-2 border-transparent hover:text-white/60"} cursor-pointer`}
              >
                Tokens
              </button>
              <button className="text-xs font-bold text-white/30 uppercase tracking-wider hover:text-white/60 transition-colors pb-1 cursor-not-allowed">
                NFTs
              </button>
              <button className="text-xs font-bold text-white/30 uppercase tracking-wider hover:text-white/60 transition-colors pb-1 cursor-not-allowed">
                History
              </button>
            </div>

            <div className="flex items-center gap-1.5 opacity-80">
              <button
                onClick={() => handleSetView("deposit")}
                className="p-1.5 rounded-md text-white/40 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title="Deposit"
              >
                <QrCode className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => handleSetView("send")}
                className="p-1.5 rounded-md text-white/40 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title="Send"
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Content Area with Fixed Height and Animation Wrapper */}
        <div className="relative w-full h-115 overflow-hidden bg-neutral-950/50">
          {/* Tokens View */}
          <div className={`${getTabClasses("tokens")} flex flex-col`}>
            <div className="px-6 pt-6 pb-4 flex flex-col items-center justify-center bg-linear-to-b from-white/3 to-transparent select-none">
              <span className="text-white/40 text-[11px] uppercase tracking-widest font-medium mb-1.5">
                Total Balance
              </span>
              <h2 className="text-4xl font-space font-bold text-white tracking-tight tabular-nums mb-3">
                $
                {totalPortfolioUsd.toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </h2>
            </div>

            {/* Token List */}
            <TooltipProvider delayDuration={200}>
              <div className="relative flex-1 min-h-0">
                <ScrollArea className="h-full px-3 pb-3">
                  <div className="flex flex-col gap-1.5">
                    {unifiedTokens.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-12 select-none">
                        <p className="text-sm text-white/30">No assets found</p>
                      </div>
                    ) : (
                      unifiedTokens.map((token) => (
                        <div key={token.symbol} className="flex flex-col gap-1">
                          <div
                            onClick={() =>
                              setExpandedTokenSymbol(
                                expandedTokenSymbol === token.symbol
                                  ? null
                                  : token.symbol
                              )
                            }
                            className="flex items-center justify-between p-3 rounded-xl hover:bg-white/5 transition-colors cursor-pointer group border border-transparent hover:border-white/5"
                          >
                            <div className="flex items-center gap-3.5">
                              <div className="relative w-9 h-9 rounded-full bg-black border border-white/10 flex items-center justify-center shrink-0 shadow-inner">
                                {token.isVaultShare ? (
                                  <VaultIcon
                                    symbol={token.symbol as any}
                                    className="w-full h-full"
                                  />
                                ) : (
                                  <img
                                    src={`/assets/tokens/${token.symbol.toLowerCase()}.svg`}
                                    alt={token.symbol}
                                    className="w-full h-full rounded-full object-cover select-none"
                                    onError={(e) => {
                                      // Fallback if SVG doesn't exist
                                      e.currentTarget.style.display = "none";
                                      e.currentTarget.parentElement!.innerHTML =
                                        `<span class="text-[10px] font-bold text-white/70 leading-none">${token.symbol.slice(0, 3)}</span>` +
                                        e.currentTarget.parentElement!
                                          .innerHTML;
                                    }}
                                  />
                                )}
                              </div>

                              <div className="flex flex-col text-left select-none">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`text-sm font-semibold ${token.isVaultShare ? "text-" + token.symbol.toLowerCase() : "text-white/90"}`}
                                  >
                                    {token.symbol}
                                  </span>
                                  {token.symbol === "YO" && (
                                    <span className="rounded px-1 py-0.5 text-[9px] font-medium bg-amber-500/15 text-amber-400/80 border border-amber-500/20 leading-none">
                                      non-transferable
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 mt-0.5">
                                  <span className="text-[11px] text-white/40 font-medium tracking-wide">
                                    $
                                    {token.price.toLocaleString("en-US", {
                                      minimumFractionDigits: 2,
                                      maximumFractionDigits: 2,
                                    })}
                                  </span>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <div className="flex -space-x-1 hover:z-10 bg-white/5 px-1.5 py-0.5 rounded-full cursor-help">
                                        {token.chains.map((chainId) => (
                                          <NetworkIcon
                                            key={chainId}
                                            chainId={chainId}
                                            className="w-3 h-3 border border-neutral-900"
                                          />
                                        ))}
                                      </div>
                                    </TooltipTrigger>
                                    <TooltipContent
                                      side="top"
                                      className="bg-neutral-900/95 backdrop-blur-md border border-white/10 text-white shadow-xl px-3 py-2"
                                    >
                                      <div className="flex flex-col gap-1">
                                        <span className="text-[10px] text-white/50 uppercase font-semibold">
                                          Available on
                                        </span>
                                        {token.chains.map((chainId) => (
                                          <span
                                            key={chainId}
                                            className="text-xs text-white"
                                          >
                                            {CHAIN_NAMES[chainId]}
                                          </span>
                                        ))}
                                      </div>
                                    </TooltipContent>
                                  </Tooltip>
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-col text-right">
                              <span className="text-sm font-semibold text-white tabular-nums">
                                {token.symbol === "YO" &&
                                token.totalUsdValue === 0
                                  ? `${token.totalAmount.toFixed(2)} YO`
                                  : `$${token.totalUsdValue.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                              </span>
                              {!(
                                token.symbol === "YO" &&
                                token.totalUsdValue === 0
                              ) && (
                                <span className="text-[11px] font-medium text-white/40 tabular-nums">
                                  {token.totalAmount.toFixed(3)} {token.symbol}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Expandable Asset Details */}
                          {expandedTokenSymbol === token.symbol && (
                            <div className="flex flex-col gap-1.5 pl-9.5 pr-2 pb-2 mt-1 animate-in slide-in-from-top-2 fade-in duration-200">
                              {rawTokens
                                .filter(
                                  (raw) => raw.baseSymbol === token.symbol
                                )
                                .map((rawToken, idx) => (
                                  <div
                                    key={idx}
                                    className="flex items-center justify-between p-2 rounded-lg bg-black/20 border border-white/5 hover:bg-white/5 transition-colors"
                                  >
                                    <div className="flex items-center gap-2 select-none">
                                      <NetworkIcon
                                        chainId={rawToken.chains[0]}
                                        className="w-4 h-4 pointer-events-none"
                                      />
                                      <div className="flex flex-col">
                                        <span className="text-xs font-semibold text-white/80">
                                          {rawToken.symbol}
                                        </span>
                                        <span className="text-[10px] text-white/40">
                                          {CHAIN_NAMES[rawToken.chains[0]]}
                                        </span>
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-3">
                                      <div className="flex flex-col text-right select-none">
                                        <span className="text-xs font-semibold text-white/80 tabular-nums">
                                          $
                                          {rawToken.totalUsdValue.toLocaleString(
                                            "en-US",
                                            {
                                              minimumFractionDigits: 2,
                                              maximumFractionDigits: 2,
                                            }
                                          )}
                                        </span>
                                        <span className="text-[10px] text-white/40 tabular-nums">
                                          {rawToken.totalAmount.toFixed(4)}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-1.5 ml-2">
                                        {rawToken.address !== "native" && (
                                          <button
                                            onClick={(e) =>
                                              handleCopyTokenAddress(
                                                e,
                                                rawToken.address
                                              )
                                            }
                                            className="p-1.5 rounded-md bg-white/5 hover:bg-white/20 text-white/60 hover:text-white transition-colors cursor-pointer"
                                            title={`Copy ${rawToken.symbol} contract address`}
                                          >
                                            <Copy className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                        {rawToken.symbol !== "YO" && (
                                          <button
                                            onClick={() =>
                                              handleSendFromRawToken(rawToken)
                                            }
                                            className="p-1.5 rounded-md bg-white/10 hover:bg-white hover:text-black text-white transition-colors cursor-pointer"
                                            title={`Send ${rawToken.symbol} on ${CHAIN_NAMES[rawToken.chains[0]]}`}
                                          >
                                            <ArrowUpRight className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                ))}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </ScrollArea>
                {/* Gradient fade: hints at more content + smoothly hides glow clipping at bottom edge */}
                <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-14 bg-linear-to-t from-neutral-950 to-transparent rounded-b-xl" />
              </div>
            </TooltipProvider>
          </div>

          {/* Settings View */}
          <div className={getTabClasses("settings")}>
            <ScrollArea className="w-full h-full p-5 bg-linear-to-b from-white/3 to-transparent">
              <div className="flex items-center gap-3 mb-4 select-none">
                <button
                  onClick={() => handleSetView("tokens")}
                  className="p-1.5 -ml-1.5 bg-white/5 hover:bg-white/10 rounded-lg text-white/50 hover:text-white transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <h3 className="text-xl font-space font-bold text-white">
                  Settings
                </h3>
              </div>

              <p className="text-sm text-white/40 leading-relaxed font-medium mb-6 select-none">
                Session keys let Rover execute transactions on your behalf
                without requiring wallet approval each time.
              </p>

              {/* Session Keys Section */}
              <div className="flex flex-col gap-4">
                {/* Duration picker — always visible */}
                <div className="flex gap-2 p-1 rounded-xl bg-white/5 border border-white/10">
                  {DURATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      className={`flex-1 flex justify-center p-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                        selectedDuration === opt.value
                          ? "bg-white text-black"
                          : "text-white/50 hover:text-white"
                      }`}
                      onClick={() => {
                        setSelectedDuration(opt.value);
                        clearError();
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Per-chain rows */}
                <div className="flex flex-col gap-2">
                  {statuses.map((s) => {
                    const chainStep = chainSteps[s.chainId] ?? "idle";
                    const isLoading =
                      chainStep === "initializing" ||
                      chainStep === "signing" ||
                      chainStep === "storing";
                    const isActive = s.active && s.approved;

                    return (
                      <div
                        key={s.chainId}
                        className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-4 py-3 gap-3"
                      >
                        {/* Chain info */}
                        <div className="flex items-center gap-2 min-w-0">
                          <NetworkIcon
                            chainId={s.chainId}
                            className="w-4 h-4 shrink-0"
                          />
                          <span className="text-sm font-semibold text-white/90 truncate">
                            {getChainName(s.chainId)}
                          </span>
                        </div>

                        {/* Status + action */}
                        <div className="flex items-center gap-2 shrink-0">
                          {isActive && (
                            <span className="text-[10px] uppercase font-bold text-white/40 hidden sm:block">
                              {formatExpiry(s.expiresAt)}
                            </span>
                          )}

                          {isActive ? (
                            <button
                              onClick={() => revokeKey(s.chainId)}
                              disabled={isAnyChainLoading}
                              className="px-3 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-400 text-[10px] font-bold uppercase tracking-wider transition-colors disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                            >
                              Revoke
                            </button>
                          ) : (
                            <button
                              onClick={() =>
                                enableSessionKey(s.chainId, selectedDuration)
                              }
                              disabled={
                                isLoading ||
                                chainStep === "done" ||
                                isAnyChainLoading
                              }
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/10 text-white text-[10px] font-bold uppercase tracking-wider transition-colors disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                            >
                              {isLoading && (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              )}
                              {CHAIN_STEP_LABELS[chainStep]}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {error && (
                  <p className="text-xs text-red-400 mt-1 font-medium bg-red-400/10 p-3 rounded-xl border border-red-400/20">
                    {error}
                  </p>
                )}
              </div>
            </ScrollArea>
          </div>

          {/* Deposit View */}
          <div className={`${getTabClasses("deposit")} bg-neutral-950`}>
            <div className="flex flex-col h-full bg-linear-to-b from-white/3 to-transparent">
              <ScrollArea className="flex-1 w-full h-full p-5">
                <div className="flex flex-col flex-1 pb-4">
                  <div className="flex items-center gap-3 mb-2 select-none">
                    <button
                      onClick={() => handleSetView("tokens")}
                      className="p-1.5 -ml-1.5 bg-white/5 hover:bg-white/10 rounded-lg text-white/50 hover:text-white transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <h3 className="text-xl font-space font-bold text-white">
                      Deposit Assets
                    </h3>
                  </div>

                  <p className="text-sm text-white/40 leading-relaxed font-medium mb-2 select-none">
                    Scan this QR code or copy the address below to deposit
                    tokens.
                  </p>
                  <p className="text-xs font-semibold mb-6 select-none text-amber-400/90">
                    ⚠ Only deposit on{" "}
                    <span className="text-white/90">Ethereum</span>,{" "}
                    <span className="text-white/90">Base</span>, or{" "}
                    <span className="text-white/90">Arbitrum</span>. Other
                    networks are not supported.
                  </p>

                  <div className="flex flex-col items-center">
                    <div className="p-3 bg-white rounded-2xl shadow-xl border-4 border-white/10 mb-6 mt-1 self-center">
                      <QRCode
                        value={activeAddress || ""}
                        size={160}
                        level="H"
                        className="rounded-lg"
                      />
                    </div>

                    <div
                      onClick={handleCopyAddress}
                      className="flex items-center gap-3 px-4 py-3 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl transition-colors cursor-pointer w-full max-w-70"
                    >
                      <div className="flex-1 truncate font-mono text-sm text-white/80">
                        {activeAddress}
                      </div>
                      <Copy className="w-4 h-4 text-white/40" />
                    </div>
                  </div>
                </div>
              </ScrollArea>
            </div>
          </div>

          {/* Send View */}
          <div className={`${getTabClasses("send")} bg-neutral-950`}>
            <div className="flex flex-col h-full bg-linear-to-b from-white/3 to-transparent">
              <ScrollArea className="flex-1 w-full h-full p-5">
                <div className="flex flex-col flex-1 pb-4">
                  <div className="flex items-center gap-3 mb-2 select-none">
                    <button
                      onClick={() => handleSetView("tokens")}
                      className="p-1.5 -ml-1.5 bg-white/5 hover:bg-white/10 rounded-lg text-white/50 hover:text-white transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <h3 className="text-xl font-space font-bold text-white">
                      Send Tokens
                    </h3>
                  </div>

                  <p className="text-sm text-white/40 leading-relaxed font-medium mb-6 select-none">
                    Transfer assets to any 0x address or ENS domain across
                    supported networks.
                  </p>

                  <div
                    className="flex flex-col gap-3"
                    onClick={() => {
                      setIsAssetSelectorOpen(false);
                      setIsPayInDropdownOpen(false);
                    }}
                  >
                    <div className="flex gap-3">
                      <div className="flex flex-col gap-1.5 shrink-0 select-none">
                        <label className="text-xs font-semibold text-white/40 uppercase tracking-widest pl-1">
                          Network
                        </label>
                        <div className="flex gap-1 p-1 bg-white/5 border border-white/10 rounded-xl h-10.5 items-center">
                          {[8453, 42161, 1].map((chainId) => (
                            <button
                              key={chainId}
                              onClick={() => {
                                setSelectedSendChain(chainId);
                                setSelectedAssetSymbol(null);
                              }}
                              className={`relative w-8 h-8 rounded-lg flex items-center justify-center transition-all cursor-pointer border ${selectedSendChain === chainId ? "bg-white/10 border-white/20 shadow-sm" : "border-transparent hover:bg-white/10"}`}
                              title={CHAIN_DISPLAY_NAMES[chainId]}
                            >
                              <NetworkIcon
                                chainId={chainId}
                                className="w-5 h-5 shrink-0"
                              />
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5 flex-1 relative min-w-0 select-none">
                        <label className="text-xs font-semibold text-white/40 uppercase tracking-widest pl-1">
                          Asset
                        </label>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsPayInDropdownOpen(false);
                            setIsAssetSelectorOpen(!isAssetSelectorOpen);
                          }}
                          type="button"
                          className="w-full h-10.5 flex items-center justify-between bg-white/5 border border-white/10 rounded-xl px-2.5 text-sm font-semibold text-white focus:outline-none hover:border-white/20 transition-all cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0 overflow-hidden">
                            {activeToken ? (
                              <div className="relative w-5 h-5 rounded-full bg-black border border-white/10 flex items-center justify-center shrink-0">
                                {activeToken.isVaultShare ? (
                                  <VaultIcon
                                    symbol={activeToken.symbol as any}
                                    className="w-full h-full"
                                  />
                                ) : (
                                  <img
                                    src={`/assets/tokens/${activeToken.symbol.toLowerCase()}.svg`}
                                    alt={activeToken.symbol}
                                    className="w-full h-full rounded-full object-cover"
                                    onError={(e) => {
                                      e.currentTarget.style.display = "none";
                                      e.currentTarget.parentElement!.innerHTML = `<span class="text-[8px] font-bold text-white/70 leading-none">${activeToken.symbol.slice(0, 3)}</span>`;
                                    }}
                                  />
                                )}
                              </div>
                            ) : null}
                            <span className="truncate">
                              {activeToken
                                ? activeToken.symbol
                                : filteredTokens.length === 0
                                  ? "No Assets"
                                  : "Select"}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 ml-2">
                            <span className="text-xs text-white/40 font-normal truncate max-w-15">
                              {activeToken
                                ? `${activeToken.totalAmount.toFixed(3)}`
                                : ""}
                            </span>
                            <ChevronDown
                              className={`w-3.5 h-3.5 text-white/40 shrink-0 transition-transform ${isAssetSelectorOpen ? "rotate-180" : ""}`}
                            />
                          </div>
                        </button>

                        {isAssetSelectorOpen && filteredTokens.length > 0 && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute top-15 left-0 w-full bg-neutral-950 border border-white/10 rounded-xl shadow-2xl z-9999 max-h-48 overflow-y-auto [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.1)_transparent]"
                          >
                            {filteredTokens.map((t) => (
                              <div
                                key={t.symbol}
                                onClick={() => {
                                  setSelectedAssetSymbol(t.symbol);
                                  setIsAssetSelectorOpen(false);
                                }}
                                className={`px-3 py-2.5 flex items-center justify-between text-sm cursor-pointer hover:bg-white/10 transition-colors ${activeSymbol === t.symbol ? "bg-white/5" : ""}`}
                              >
                                <div className="flex items-center gap-2">
                                  <div className="relative w-6 h-6 rounded-full bg-black border border-white/10 flex items-center justify-center shrink-0">
                                    {t.isVaultShare ? (
                                      <VaultIcon
                                        symbol={t.symbol as any}
                                        className="w-full h-full"
                                      />
                                    ) : (
                                      <img
                                        src={`/assets/tokens/${t.symbol.toLowerCase()}.svg`}
                                        alt={t.symbol}
                                        className="w-full h-full rounded-full object-cover"
                                        onError={(e) => {
                                          e.currentTarget.style.display =
                                            "none";
                                          e.currentTarget.parentElement!.innerHTML = `<span class="text-[8px] font-bold text-white/70 leading-none">${t.symbol.slice(0, 3)}</span>`;
                                        }}
                                      />
                                    )}
                                  </div>
                                  <span className="font-semibold text-white">
                                    {t.symbol}
                                  </span>
                                </div>
                                <div className="flex flex-col items-end gap-0.5">
                                  <span className="text-white/70 text-xs font-medium tabular-nums">
                                    {t.totalAmount.toFixed(3)}
                                  </span>
                                  <span className="text-white/30 text-[10px]">
                                    available
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-semibold text-white/40 uppercase tracking-widest pl-1">
                        Send To
                      </label>
                      <input
                        type="text"
                        value={sendRecipient}
                        onChange={(e) => setSendRecipient(e.target.value)}
                        placeholder="0x..."
                        className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder:text-white/20 focus:outline-none focus:border-white/20 transition-all outline-none"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5 w-full">
                      <div className="flex w-full justify-between">
                        <label className="text-xs font-semibold text-white/40 uppercase tracking-widest pl-1">
                          Amount
                        </label>
                        <label className="text-xs font-semibold text-white/40 uppercase tracking-widest pl-1">
                          Gas Fee
                        </label>
                      </div>
                      <div className="flex items-center gap-2 w-full">
                        {/* Amount Input */}
                        <div className="relative flex-1">
                          <input
                            type="number"
                            value={sendAmount}
                            onChange={(e) => setSendAmount(e.target.value)}
                            placeholder="0.00"
                            className={`w-full bg-white/5 border border-white/10 rounded-xl pl-3 pr-14 py-2 text-lg font-mono placeholder:text-white/20 focus:outline-none focus:border-white/20 transition-all outline-none tabular-nums appearance-none [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none m-0 ${
                              parseFloat(sendAmount || "0") > activeTokenBalance
                                ? "text-red-500/80"
                                : "text-white"
                            }`}
                          />
                          <button
                            type="button"
                            onClick={handleMax}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-white hover:text-black py-1 px-2 rounded-md bg-white/10 hover:bg-white transition-colors cursor-pointer uppercase"
                          >
                            Max
                          </button>
                        </div>

                        {/* Radial Pay In Gas Selector as a separate Block */}
                        {(() => {
                          const options = [
                            { symbol: "ETH", label: "ETH", active: true },
                            { symbol: "USDC", label: "USDC", active: false },
                            { symbol: "USDT", label: "USDT", active: false },
                          ];

                          const selectedOpt =
                            options.find((o) => o.symbol === gasPaymentAsset) ||
                            options[0];

                          return (
                            <div className="relative shrink-0 h-11.5">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setIsAssetSelectorOpen(false);
                                  setIsPayInDropdownOpen(!isPayInDropdownOpen);
                                }}
                                className="h-full flex items-center gap-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 focus:border-white/20 transition-all outline-none cursor-pointer"
                              >
                                <img
                                  src={`/assets/tokens/${selectedOpt.symbol.toLowerCase()}.svg`}
                                  alt=""
                                  className="w-4 h-4 rounded-full"
                                />
                                <span className="text-[11px] font-bold uppercase tracking-wider text-white/80">
                                  PAY {selectedOpt.label}
                                </span>
                              </button>

                              {isPayInDropdownOpen && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="absolute right-0 bottom-full mb-2 w-35 bg-neutral-950 border border-white/10 rounded-xl shadow-2xl z-9999 p-1 flex flex-col"
                                >
                                  {options.map((opt) => (
                                    <button
                                      key={opt.symbol}
                                      onClick={() => {
                                        if (opt.active) {
                                          setGasPaymentAsset(opt.symbol as any);
                                          setIsPayInDropdownOpen(false);
                                        }
                                      }}
                                      disabled={!opt.active}
                                      className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-bold transition-colors rounded-lg ${!opt.active ? "opacity-30 cursor-not-allowed grayscale" : "cursor-pointer"} ${gasPaymentAsset === opt.symbol ? "bg-white/10 text-white" : opt.active ? "text-white/60 hover:bg-white/5 hover:text-white/90" : "text-white/60"}`}
                                      title={!opt.active ? "Coming soon" : ""}
                                    >
                                      <img
                                        src={`/assets/tokens/${opt.symbol.toLowerCase()}.svg`}
                                        alt=""
                                        className="w-4 h-4 rounded-full"
                                      />
                                      PAY {opt.label}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    {/* Gas Fee Row */}
                    <div className="flex items-center justify-between px-1 select-none mt-2 pb-2 relative z-10">
                      <span className="text-xs text-white/40 font-medium font-space">
                        Network Fee
                      </span>
                      <div className="flex items-end gap-0.5">
                        {isEstimatingGas && !gasEstimate ? (
                          <span className="text-xs text-white/30">
                            Estimating...
                          </span>
                        ) : gasEstimate ? (
                          <>
                            <span
                              className={`text-xs font-mono tabular-nums font-medium ${isGasInsufficient ? "text-red-500" : "text-white/80"}`}
                            >
                              ~{estimatedFee.toFixed(6).replace(/\.?0+$/, "")}{" "}
                              {gasPaymentAsset}
                            </span>
                            {estimatedFiat > 0 && (
                              <span
                                className={`text-[10px] font-mono tabular-nums opacity-60 ${isGasInsufficient ? "text-red-500/80" : "text-white/50"}`}
                              >
                                (${estimatedFiat.toFixed(2)})
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-xs text-white/20">—</span>
                        )}
                      </div>
                    </div>

                    <button
                      onClick={handleSend}
                      disabled={
                        isSending ||
                        !sendAmount ||
                        parseFloat(sendAmount) <= 0 ||
                        !sendRecipient ||
                        !activeToken ||
                        isGasInsufficient ||
                        parseFloat(sendAmount || "0") > activeTokenBalance
                      }
                      className="mt-1 w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-white text-black text-sm font-bold uppercase tracking-wider transition-all hover:bg-white/90 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none shadow-lg shadow-white/10 cursor-pointer"
                    >
                      {isSending ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <>
                          Send <ArrowUpRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </ScrollArea>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
