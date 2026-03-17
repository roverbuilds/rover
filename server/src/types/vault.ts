export interface FormattedValue {
  raw: number | string;
  formatted: string;
}

export interface AssetInfo {
  name: string;
  symbol: string;
  decimals: number;
  address: string;
  coingeckoId: string;
}

export interface ChainInfo {
  id: number;
  name: string;
  nativeAsset: {
    name: string;
    symbol: string;
    decimals: number;
  };
  explorer: string;
  blockTime: number;
}

export interface ContractInfo {
  vaultAddress: string;
  authorityAddress: string;
}

export interface DeploymentInfo {
  blockNumber: number;
  timestamp: number;
  txHash: string;
}

export interface SecondaryVault {
  id: string;
  name: string;
  type: string;
  depositVaultName: string;
  asset: AssetInfo;
  shareAsset: AssetInfo;
  chain: ChainInfo;
  contracts: ContractInfo;
  deployment: DeploymentInfo;
}

export interface YieldData {
  "1d": string;
  "7d": string;
  "30d": string;
}

export interface ProtocolInfo {
  pricingAdapter: string;
  name: string;
  protocol: string;
  yieldStrategy: string;
  poolUrl: string;
  defillamaId: string | null;
  operator: string;
  risk: string;
  network: string;
  description: string;
  addresses: {
    protocol: string;
  };
}

export interface ProtocolStat {
  pool: string;
  yield: YieldData;
  balance: FormattedValue;
  tvlUsd: FormattedValue;
  protocol: string;
  allocation: FormattedValue;
}

export interface NetworkBalance {
  network: string;
  raw: number;
  formatted: string;
}

export interface VaultStats {
  tvl: FormattedValue;
  totalSupply: FormattedValue;
  maxCap: FormattedValue;
  yield: YieldData;
  merklRewardYield: string;
  sharePrice: FormattedValue;
  idleBalance: FormattedValue;
  investedBalance: FormattedValue;
  idleBalances: NetworkBalance[];
  protocolStats: ProtocolStat[];
}

export interface VaultSnapshot {
  id: string;
  name: string;
  type: string;
  asset: AssetInfo;
  shareAsset: AssetInfo;
  chain: ChainInfo;
  contracts: ContractInfo;
  deployment: DeploymentInfo;
  secondaryVaults: SecondaryVault[];
  protocols: ProtocolInfo[];
  stats: VaultStats;
}
