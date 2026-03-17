"use client";

import { usePrivy } from "@privy-io/react-auth";
import { useSmartWallets } from "@privy-io/react-auth/smart-wallets";
import { useCallback } from "react";

export function useAuth() {
  const { ready, authenticated, user, login, logout, getAccessToken } =
    usePrivy();
  const { client: smartWalletClient } = useSmartWallets();

  const getToken = useCallback(async () => {
    if (!authenticated) return null;
    return getAccessToken();
  }, [authenticated, getAccessToken]);

  // Smart wallet address comes from the actual smart wallet client, not linkedAccounts
  const smartWalletAddress =
    (smartWalletClient?.account?.address as string) ?? null;

  return {
    ready,
    authenticated,
    user,
    walletAddress: user?.wallet?.address ?? null,
    smartWalletAddress,
    login,
    logout,
    getToken,
  };
}
