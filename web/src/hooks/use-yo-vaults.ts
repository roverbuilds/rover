"use client";

import { useQuery, useQueries } from "@tanstack/react-query";

export const YO_VAULTS = [
  { chainSlug: "ethereum", address: "0x586675A3a46B008d8408933cf42d8ff6c9CC61a1" },
  { chainSlug: "base", address: "0x3A43AEC53490CB9Fa922847385D82fe25d0E9De7" },
  { chainSlug: "base", address: "0x0000000f2eB9f69274678c76222B35eEc7588a65" },
  { chainSlug: "base", address: "0xbCbc8cb4D1e8ED048a6276a5E94A3e952660BcbC" },
  { chainSlug: "base", address: "0x50c749aE210D3977ADC824AE11F3c7fd10c871e9" },
];

export type YoVaultResponse = {
  id: string;
  name: string;
  type: string;
  depositVaultName?: string;
  asset: {
    name: string;
    symbol: string;
    decimals: number;
    address: string;
    coingeckoId: string;
  };
  shareAsset: {
    name: string;
    symbol: string;
    decimals: number;
    address: string;
    coingeckoId: string;
  };
  chain: {
    id: number;
    name: string;
    nativeAsset: {
      name: string;
      symbol: string;
      decimals: number;
    };
    explorer: string;
    blockTime: number;
  };
  contracts: {
    vaultAddress: string;
    authorityAddress: string;
  };
  deployment: {
    blockNumber: number;
    timestamp: number;
    txHash: string;
  };
  secondaryVaults: Array<{
    id: string;
    name: string;
    type: string;
    depositVaultName?: string;
    asset: {
      name: string;
      symbol: string;
      decimals: number;
      address: string;
      coingeckoId: string;
    };
    shareAsset: {
      name: string;
      symbol: string;
      decimals: number;
      address: string;
      coingeckoId: string;
    };
    chain: {
      id: number;
      name: string;
      nativeAsset: {
        name: string;
        symbol: string;
        decimals: number;
      };
      explorer: string;
      blockTime: number;
    };
    contracts: {
      vaultAddress: string;
      authorityAddress: string;
    };
    deployment: {
      blockNumber: number;
      timestamp: number;
      txHash: string;
    };
  }>;
  protocols: Array<{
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
  }>;
  stats: {
    tvl: { raw: number; formatted: string };
    totalSupply: { raw: number; formatted: string };
    maxCap: { raw: number; formatted: string };
    yield: {
      "1d": string;
      "7d": string;
      "30d": string;
    };
    merklRewardYield: string;
    sharePrice: { raw: number; formatted: string };
    idleBalance: { raw: number; formatted: string };
    investedBalance: { raw: number; formatted: string };
    idleBalances: Array<{ network: string; raw: number; formatted: string }>;
    protocolStats: Array<{
      pool: string;
      yield: { "1d": string; "7d": string; "30d": string };
      balance: { raw: number; formatted: string };
      tvlUsd: { raw: number; formatted: string };
      protocol: string;
      allocation: { raw: string; formatted: string };
    }>;
  };
  lastUpdated: number;
};

// API'nin dış wrapper (message, statusCode, data) yapısını temsil eden geçici tip
type YoApiWrapper = {
  data: YoVaultResponse;
  message: string;
  statusCode: number;
};

/**
 * Tekil bir Yo Protocol Vault datasını çeken fonksiyon
 */
export const fetchYoVault = async (chainSlug: string, address: string): Promise<YoVaultResponse> => {
  const url = `https://api.yo.xyz/api/v1/vault/${chainSlug}/${address}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch Yo vault data for ${chainSlug}/${address}`);
  }
  
  const json = (await response.json()) as YoApiWrapper;
  return json.data;
};

/**
 * Herhangi bir component'ta tek bir vault'u çekmek isterseniz bu hook'u kullanabilirsiniz.
 * Aynı chainSlug ve address argümanlarıyla çağrıldığında, farklı component'larda dahi olsalar
 * request'i çoklamadan cache'den besler ve 30 saniyede bir arkada günceller.
 */
export const useYoVault = (index: number) => {
    var chainSlug = YO_VAULTS[index].chainSlug;
    var address = YO_VAULTS[index].address;

    return useQuery({
        queryKey: ["yo-vault", chainSlug, address],
        queryFn: () => fetchYoVault(chainSlug, address),
        staleTime: 1000 * 30, // Veri 30 saniye "fresh" kabul edilir
        refetchInterval: 1000 * 30, // Her 30 saniyede bir arka planda otomatik günceller
    });
};

/**
 * Sisteme tanımlı tüm (5 adet) vault datasını tek seferde paralel çeker.
 * Dönecek array, YO_VAULTS arrayi ile aynı sıradadır.
 */
export const useAllYoVaults = () => {
  return useQueries({
    queries: YO_VAULTS.map((vault) => ({
      queryKey: ["yo-vault", vault.chainSlug, vault.address],
      queryFn: () => fetchYoVault(vault.chainSlug, vault.address),
      staleTime: 1000 * 30, // Cache'den sunması için
      refetchInterval: 1000 * 30, // 30 sn'de bir oto-yenileme
    })),
  });
};
