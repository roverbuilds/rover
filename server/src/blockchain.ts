import { createPublicClient, http, type PublicClient, type Address } from "viem";
import { base, mainnet, arbitrum } from "viem/chains";

export const SUPPORTED_CHAIN_IDS = [base.id, mainnet.id, arbitrum.id] as const;

export const CHAIN_NETWORK_MAP: Record<number, string> = {
  [base.id]: "base",
  [mainnet.id]: "ethereum",
  [arbitrum.id]: "arbitrum",
};

export const publicClientBase = createPublicClient({
  chain: base,
  transport: http(Bun.env.BASE_RPC_URL),
});

export const publicClientEth = createPublicClient({
  chain: mainnet,
  transport: http(Bun.env.ETH_RPC_URL),
});

export const publicClientArb = createPublicClient({
  chain: arbitrum,
  transport: http(Bun.env.ARB_RPC_URL),
});

export function getPublicClient(chainId: number): PublicClient {
  switch (chainId) {
    case base.id:
      return publicClientBase as PublicClient;
    case mainnet.id:
      return publicClientEth as PublicClient;
    case arbitrum.id:
      return publicClientArb as PublicClient;
    default:
      throw new Error(`Unsupported chainId: ${chainId}`);
  }
}

// ERC-20 balanceOf ABI fragment
export const erc20BalanceOf = {
  inputs: [{ name: "account", type: "address" }],
  name: "balanceOf",
  outputs: [{ name: "", type: "uint256" }],
  stateMutability: "view",
  type: "function",
} as const;

export interface TokenBalance {
  symbol: string;
  decimals: number;
  address: Address;
  balance: string;
  balanceFormatted: string;
}

export interface ChainBalances {
  chainId: number;
  network: string;
  nativeBalance: string;
  nativeBalanceSymbol: string;
  nativeBalanceFormatted: string;
  tokens: TokenBalance[];
}

export function formatBalance(value: bigint, decimals: number): string {
  if (value === 0n) return "0";
  const str = value.toString().padStart(decimals + 1, "0");
  const intPart = str.slice(0, str.length - decimals) || "0";
  const fracPart = str.slice(str.length - decimals).replace(/0+$/, "");
  return fracPart ? `${intPart}.${fracPart}` : intPart;
}

export interface TokenConfig {
  symbol: string;
  decimals: number;
  address: Address;
}

export async function getMultichainBalances(
  userAddress: Address,
  chainConfigs: { chainId: number; tokens: TokenConfig[] }[]
): Promise<ChainBalances[]> {
  return Promise.all(
    chainConfigs.map(async ({ chainId, tokens }) => {
      const pc = getPublicClient(chainId);
      const network = CHAIN_NETWORK_MAP[chainId];
      if (!network) throw new Error(`Unsupported chain: ${chainId}`);

      const [nativeBalance, ...tokenResults] = await Promise.all([
        pc.getBalance({ address: userAddress }).catch(() => 0n),
        ...tokens.map(t =>
          pc
            .readContract({
              address: t.address,
              abi: [erc20BalanceOf],
              functionName: "balanceOf",
              args: [userAddress],
            })
            .catch(() => 0n)
        ),
      ]);

      const tokenBalances: TokenBalance[] = tokens.map((t, i) => {
        const bal = tokenResults[i] as bigint;
        return {
          symbol: t.symbol,
          decimals: t.decimals,
          address: t.address,
          balance: bal.toString(),
          balanceFormatted: formatBalance(bal, t.decimals),
        };
      });

      return {
        chainId,
        network,
        nativeBalance: nativeBalance.toString(),
        nativeBalanceSymbol: "ETH",
        nativeBalanceFormatted: formatBalance(nativeBalance, 18),
        tokens: tokenBalances,
      };
    })
  );
}

// Alchemy getAssetTransfers integration
export interface AlchemyTransfer {
  blockNum: string;
  uniqueId: string;
  hash: string;
  from: string;
  to: string;
  value: number | null;
  asset: string | null;
  category: string;
  rawContract: {
    value: string;
    address: string | null;
    decimal: string;
  };
  metadata: {
    blockTimestamp: string;
  };
}

export async function getAlchemyAssetTransfers(
  chainId: number,
  userAddress: Address,
  category: string[] = ["external", "erc20"]
): Promise<AlchemyTransfer[]> {
  let rpcUrl = "";
  switch (chainId) {
    case base.id:
      rpcUrl = Bun.env.BASE_RPC_URL as string;
      break;
    case mainnet.id:
      rpcUrl = Bun.env.ETH_RPC_URL as string;
      break;
    case arbitrum.id:
      rpcUrl = Bun.env.ARB_RPC_URL as string;
      break;
    default:
      throw new Error(`Unsupported chainId: ${chainId}`);
  }

  if (!rpcUrl) throw new Error(`RPC URL missing for chain: ${chainId}`);

  const fetchTransfers = async (isFrom: boolean) => {
    const params: any = {
      fromBlock: "0x0",
      toBlock: "latest",
      category,
      withMetadata: true,
      excludeZeroValue: true,
      maxCount: "0x3e8", // up to 1000
    };
    if (isFrom) params.fromAddress = userAddress;
    else params.toAddress = userAddress;

    const res = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: 1,
        jsonrpc: "2.0",
        method: "alchemy_getAssetTransfers",
        params: [params],
      }),
    });
    
    const data: any = await res.json();
    return data?.result?.transfers || [];
  };

  const [fromTransfers, toTransfers] = await Promise.all([
    fetchTransfers(true),
    fetchTransfers(false),
  ]);

  const transfers = [...fromTransfers, ...toTransfers];

  // Sort by timestamp descending
  transfers.sort((a, b) => {
    const timeA = new Date(a.metadata.blockTimestamp).getTime();
    const timeB = new Date(b.metadata.blockTimestamp).getTime();
    return timeB - timeA;
  });

  return transfers as AlchemyTransfer[];
}
