"use client";

import { useEffect, useCallback, useRef } from "react";
import type { Address } from "viem";
import { useWalletStore } from "@/stores/wallet";
import { usePriceStore } from "@/stores/prices";
import { useAuth } from "./use-auth";

const REFRESH_INTERVAL = 30_000; // 30 seconds

export function useWalletBalances() {
  const { smartWalletAddress } = useAuth();
  const { balances, isLoading: isWalletLoading, lastUpdated, fetchBalances } = useWalletStore();
  const { prices, isLoading: isPriceLoading, fetchPrices } = usePriceStore();
  const intervalRef = useRef<ReturnType<typeof setInterval>>(undefined);

  const refresh = useCallback(() => {
    fetchPrices();
    if (smartWalletAddress) {
      fetchBalances(smartWalletAddress as Address);
    }
  }, [smartWalletAddress, fetchBalances, fetchPrices]);

  useEffect(() => {
    fetchPrices();
    if (!smartWalletAddress) return;

    // Initial fetch
    fetchBalances(smartWalletAddress as Address);

    // Auto-refresh
    intervalRef.current = setInterval(() => {
      fetchPrices();
      fetchBalances(smartWalletAddress as Address);
    }, REFRESH_INTERVAL);

    return () => clearInterval(intervalRef.current);
  }, [smartWalletAddress, fetchBalances, fetchPrices]);

  return { balances, prices, isLoading: isWalletLoading || isPriceLoading, lastUpdated, refresh };
}
