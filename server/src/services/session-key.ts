import { createKernelAccountClient } from "@zerodev/sdk";
import { toECDSASigner } from "@zerodev/permissions/signers";
import { deserializePermissionAccount } from "@zerodev/permissions";
import { getEntryPoint, KERNEL_V3_1 } from "@zerodev/sdk/constants";
import { createPimlicoClient } from "permissionless/clients/pimlico";
import {
  type Address,
  type Hex,
  createPublicClient,
  http,
  erc20Abi,
  encodeFunctionData,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { base, mainnet, arbitrum } from "viem/chains";
import { eq, and } from "drizzle-orm";
import { db } from "../db";
import { sessionKeys } from "../db/schema";
import { SUPPORTED_CHAIN_IDS } from "../blockchain";

// Pimlico bundler/paymaster RPC per chain
function getPimlicoRpc(chainId: number): string {
  const apiKey = Bun.env.PIMLICO_API_KEY;
  if (!apiKey) throw new Error("PIMLICO_API_KEY not set");

  const chainSlug: Record<number, string> = {
    [base.id]: "base",
    [mainnet.id]: "ethereum",
    [arbitrum.id]: "arbitrum",
  };

  const slug = chainSlug[chainId];
  if (!slug) throw new Error(`No Pimlico chain slug for chainId: ${chainId}`);

  return `https://api.pimlico.io/v2/${slug}/rpc?apikey=${apiKey}`;
}

function getChain(chainId: number) {
  switch (chainId) {
    case base.id:
      return base;
    case mainnet.id:
      return mainnet;
    case arbitrum.id:
      return arbitrum;
    default:
      throw new Error(`Unsupported chainId: ${chainId}`);
  }
}

// We need a separate RPC for on-chain reads (not Pimlico bundler)
function getNodeRpc(chainId: number): string {
  switch (chainId) {
    case base.id:
      return Bun.env.BASE_RPC_URL!;
    case mainnet.id:
      return Bun.env.ETH_RPC_URL!;
    case arbitrum.id:
      return Bun.env.ARB_RPC_URL!;
    default:
      throw new Error(`No RPC for chainId: ${chainId}`);
  }
}

const entryPoint = getEntryPoint("0.7");
const DEFAULT_EXPIRY_HOURS = 24;

interface SessionKeyInitResult {
  chainId: number;
  sessionKeyAddress: Address;
}

export interface SessionKeyData {
  sessionPrivateKey: Hex;
  serializedApproval: string | null;
  sessionKeyAddress: Address;
}

// Generate session key pairs for all supported chains.
// Returns the session key addresses that the frontend needs
// to create owner-signed approvals.
const DURATION_HOURS: Record<string, number> = {
  "1d": 24,
  "1w": 168,
  "1m": 720,
};

export async function initSessionKeys(
  userId: string,
  duration: string = "1d",
  chainId?: number
): Promise<SessionKeyInitResult[]> {
  const expiryHours = DURATION_HOURS[duration] ?? DEFAULT_EXPIRY_HOURS;
  const results: SessionKeyInitResult[] = [];
  const chains = chainId ? [chainId] : SUPPORTED_CHAIN_IDS;

  for (const chainId of chains) {
    const sessionPrivateKey = generatePrivateKey();
    const sessionKeyAccount = privateKeyToAccount(sessionPrivateKey);

    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + expiryHours);

    const data: SessionKeyData = {
      sessionPrivateKey,
      serializedApproval: null,
      sessionKeyAddress: sessionKeyAccount.address,
    };

    // Deactivate any existing active keys for this user+chain
    await db
      .update(sessionKeys)
      .set({ status: "revoked" })
      .where(
        and(
          eq(sessionKeys.userId, userId),
          eq(sessionKeys.chainId, chainId),
          eq(sessionKeys.status, "active")
        )
      );

    await db.insert(sessionKeys).values({
      userId,
      chainId,
      sessionKeyData: data,
      status: "active",
      expiresAt,
    });

    results.push({
      chainId,
      sessionKeyAddress: sessionKeyAccount.address,
    });
  }

  return results;
}

// Store the serialized approval from the frontend for a specific chain.
export async function storeApproval(
  userId: string,
  chainId: number,
  serializedApproval: string
): Promise<void> {
  const key = await db.query.sessionKeys.findFirst({
    where: and(
      eq(sessionKeys.userId, userId),
      eq(sessionKeys.chainId, chainId),
      eq(sessionKeys.status, "active")
    ),
  });

  if (!key) {
    throw new Error(`No active session key for chainId ${chainId}`);
  }

  const data = key.sessionKeyData as SessionKeyData;
  data.serializedApproval = serializedApproval;

  await db
    .update(sessionKeys)
    .set({ sessionKeyData: data })
    .where(eq(sessionKeys.id, key.id));
}

// Get active, approved session key for a given chain
export async function getActiveSessionKey(
  userId: string,
  chainId: number
): Promise<{ id: string; data: SessionKeyData; expiresAt: Date } | null> {
  const key = await db.query.sessionKeys.findFirst({
    where: and(
      eq(sessionKeys.userId, userId),
      eq(sessionKeys.chainId, chainId),
      eq(sessionKeys.status, "active")
    ),
  });

  if (!key) return null;

  if (new Date() > key.expiresAt) {
    await db
      .update(sessionKeys)
      .set({ status: "expired" })
      .where(eq(sessionKeys.id, key.id));
    return null;
  }

  const data = key.sessionKeyData as SessionKeyData;
  if (!data.serializedApproval) return null;

  return { id: key.id, data, expiresAt: key.expiresAt };
}

// Check session key status across all chains
export async function getSessionKeyStatus(
  userId: string
): Promise<
  { chainId: number; active: boolean; approved: boolean; expiresAt: Date | null }[]
> {
  return Promise.all(
    SUPPORTED_CHAIN_IDS.map(async (chainId) => {
      const key = await getActiveSessionKey(userId, chainId);
      if (!key) {
        return { chainId, active: false, approved: false, expiresAt: null };
      }
      return {
        chainId,
        active: true,
        approved: !!key.data.serializedApproval,
        expiresAt: key.expiresAt,
      };
    })
  );
}

// Execute calls on-chain using the stored session key + Pimlico ERC-20 paymaster
export async function executeWithSessionKey(
  userId: string,
  chainId: number,
  calls: { to: Address; data: Hex; value: bigint }[],
  paymasterToken?: Address,
): Promise<{ txHash: string; userOpHash: string }> {
  const key = await getActiveSessionKey(userId, chainId);
  if (!key) {
    throw new Error(
      `No active approved session key for chainId ${chainId}. User needs to set up session keys first.`
    );
  }

  const { sessionPrivateKey, serializedApproval } = key.data;
  const chain = getChain(chainId);
  const pimlicoRpc = getPimlicoRpc(chainId);
  const nodeRpc = getNodeRpc(chainId);

  const publicClient = createPublicClient({
    chain,
    transport: http(nodeRpc),
  });

  // Reconstruct the session key signer
  let account;
  try {
    const sessionKeyAccount = privateKeyToAccount(sessionPrivateKey);
    const sessionKeySigner = await toECDSASigner({
      signer: sessionKeyAccount,
    });

    account = await deserializePermissionAccount(
      publicClient,
      entryPoint,
      KERNEL_V3_1,
      serializedApproval!,
      sessionKeySigner
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    throw new Error(
      `Session key is corrupted or invalid. Please set up new session keys. (${msg})`
    );
  }

  // Pimlico client for ERC-20 paymaster (gas paid with token)
  const pimlicoClient = createPimlicoClient({
    chain,
    transport: http(pimlicoRpc),
  });

  const kernelClient = createKernelAccountClient({
    account,
    chain,
    bundlerTransport: http(pimlicoRpc),
    paymaster: pimlicoClient,
    ...(paymasterToken ? { paymasterContext: { token: paymasterToken } } : {}),
    userOperation: {
      estimateFeesPerGas: async () => {
        return (await pimlicoClient.getUserOperationGasPrice()).fast;
      },
    },
  });

  // Pimlico ERC-20 paymaster collects gas via transferFrom(smartAccount, paymaster, amount)
  // in postOp, so the smart account must have approved it first. If the current allowance
  // is too low, prepend an approve call to the same UserOp batch — callData executes before
  // postOp, so the approval is in place by the time the paymaster tries to collect.
  const PIMLICO_ERC20_PAYMASTER = "0x777777777777AeC03fd955926DbF81597e66834C" as Address;
  let finalCalls = calls;
  if (paymasterToken) {
    const currentAllowance = await publicClient.readContract({
      address: paymasterToken,
      abi: erc20Abi,
      functionName: "allowance",
      args: [account.address, PIMLICO_ERC20_PAYMASTER],
    });
    // Ethereum gas is 10-50x more expensive than L2s, so we need higher
    // approval caps to cover multiple transactions without re-approving each time.
    const isMainnet = chainId === 1;
    const approveThreshold = isMainnet ? 5_000_000n : 100_000n; // 5 USDC (L1) vs 0.1 USDC (L2)
    const approveCap = isMainnet ? 50_000_000n : 1_000_000n;    // 50 USDC (L1) vs 1 USDC (L2)

    if (currentAllowance < approveThreshold) {
      finalCalls = [
        {
          to: paymasterToken,
          data: encodeFunctionData({
            abi: erc20Abi,
            functionName: "approve",
            args: [PIMLICO_ERC20_PAYMASTER, approveCap],
          }),
          value: 0n,
        },
        ...calls,
      ];
    }
  }

  let userOpHash: `0x${string}`;
  try {
    userOpHash = await kernelClient.sendUserOperation({
      callData: await account.encodeCalls(finalCalls),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error("[SessionKey] sendUserOperation failed:", err);
    throw new Error(`Transaction submission failed: ${msg}`);
  }

  try {
    const receipt = await kernelClient.waitForUserOperationReceipt({
      hash: userOpHash,
    });

    return {
      txHash: receipt.receipt.transactionHash,
      userOpHash,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error("[SessionKey] waitForReceipt failed:", err);
    throw new Error(
      `Transaction submitted (${userOpHash}) but confirmation failed: ${msg}`
    );
  }
}

// Revoke all active session keys for a user
export async function revokeSessionKeys(userId: string, chainId?: number): Promise<void> {
  const conditions = chainId
    ? and(eq(sessionKeys.userId, userId), eq(sessionKeys.chainId, chainId), eq(sessionKeys.status, "active"))
    : and(eq(sessionKeys.userId, userId), eq(sessionKeys.status, "active"));

  await db.update(sessionKeys).set({ status: "revoked" }).where(conditions);
}
