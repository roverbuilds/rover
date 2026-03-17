"use client";

import { useState, useCallback } from "react";
import { useWallets } from "@privy-io/react-auth";
import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  fallback,
  type Address,
} from "viem";
import { signerToEcdsaValidator } from "@zerodev/ecdsa-validator";
import { toECDSASigner } from "@zerodev/permissions/signers";
import { toSudoPolicy } from "@zerodev/permissions/policies";
import { serializePermissionAccount, toPermissionValidator } from "@zerodev/permissions";
import {
  createKernelAccount,
  addressToEmptyAccount,
} from "@zerodev/sdk";
import { getEntryPoint, KERNEL_V3_1 } from "@zerodev/sdk/constants";
import { api } from "@/lib/api";
import { SUPPORTED_CHAINS, getRpcUrls } from "@/lib/chains";
import { useAuth } from "./use-auth";

export type ChainStatus = {
  chainId: number;
  active: boolean;
  approved: boolean;
  expiresAt: string | null;
};

export type ApprovalStep =
  | "idle"
  | "initializing"
  | "signing"
  | "storing"
  | "done"
  | "error";

export type Duration = "1d" | "1w" | "1m";

export function useSessionKeys() {
  const { getToken } = useAuth();
  const { wallets } = useWallets();

  const [statuses, setStatuses] = useState<ChainStatus[]>([]);
  // chainId → current step for that chain
  const [chainSteps, setChainSteps] = useState<Record<number, ApprovalStep>>({});
  const [error, setError] = useState<string | null>(null);

  const setChainStep = (chainId: number, step: ApprovalStep) =>
    setChainSteps((prev) => ({ ...prev, [chainId]: step }));

  const fetchStatus = useCallback(async () => {
    try {
      const token = await getToken();
      const data = await api.get<ChainStatus[]>("/session-keys/status", token);
      setStatuses(data);
    } catch {
      // Silently fail
    }
  }, [getToken]);

  const enableSessionKey = useCallback(
    async (chainId: number, duration: Duration) => {
      setError(null);
      try {
        const token = await getToken();

        // Step 1: Init — backend generates key pair for this chain only
        setChainStep(chainId, "initializing");
        const initResults = await api.post<
          { chainId: number; sessionKeyAddress: string }[]
        >("/session-keys/init", { duration, chainId }, token);

        // Step 2: Build kernel account and sign
        setChainStep(chainId, "signing");

        const embeddedWallet = wallets.find(
          (w) => w.walletClientType === "privy",
        );
        if (!embeddedWallet) {
          throw new Error("No embedded wallet found. Please reconnect.");
        }

        const provider = await embeddedWallet.getEthereumProvider();
        const entryPoint = getEntryPoint("0.7");

        const { sessionKeyAddress } = initResults[0];
        const chain = SUPPORTED_CHAINS.find((c) => c.id === chainId)?.chain;
        if (!chain) throw new Error(`Unsupported chain: ${chainId}`);

        const urls = getRpcUrls(chainId);
        const transports =
          urls.length > 0 ? fallback(urls.map((url) => http(url))) : http();

        const publicClient = createPublicClient({ chain, transport: transports });
        const walletClient = createWalletClient({
          account: embeddedWallet.address as Address,
          chain,
          transport: custom(provider),
        });

        const validator = await signerToEcdsaValidator(publicClient, {
          signer: walletClient,
          entryPoint,
          kernelVersion: KERNEL_V3_1,
        });

        const emptyAccount = addressToEmptyAccount(sessionKeyAddress as Address);
        const emptySessionKeySigner = await toECDSASigner({ signer: emptyAccount });

        const permissionPlugin = await toPermissionValidator(publicClient, {
          entryPoint,
          signer: emptySessionKeySigner,
          policies: [toSudoPolicy({})],
          kernelVersion: KERNEL_V3_1,
        });

        const account = await createKernelAccount(publicClient, {
          entryPoint,
          plugins: {
            sudo: validator,
            regular: permissionPlugin,
          },
          kernelVersion: KERNEL_V3_1,
        });

        // Step 3: Serialize and store approval
        setChainStep(chainId, "storing");
        const serializedApproval = await serializePermissionAccount(account);
        await api.post(
          "/session-keys/approve",
          { approvals: [{ chainId, serializedApproval }] },
          token,
        );

        setChainStep(chainId, "done");
        await fetchStatus();

        setTimeout(() => setChainStep(chainId, "idle"), 1500);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to enable session key",
        );
        setChainStep(chainId, "error");
      }
    },
    [getToken, wallets, fetchStatus],
  );

  const revokeKey = useCallback(
    async (chainId: number) => {
      setError(null);
      try {
        const token = await getToken();
        await api.post("/session-keys/revoke", { chainId }, token);
        await fetchStatus();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to revoke session key",
        );
      }
    },
    [getToken, fetchStatus],
  );

  const hasActiveKeys = statuses.some((s) => s.active && s.approved);

  return {
    statuses,
    chainSteps,
    error,
    hasActiveKeys,
    fetchStatus,
    enableSessionKey,
    revokeKey,
    clearError: () => setError(null),
  };
}
