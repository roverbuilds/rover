"use client";

import { ArrowLeft, ExternalLink } from "lucide-react";
import { YoVaultResponse } from "@/hooks/use-yo-vaults";
import { VaultIcon } from "./vault-icon";
import { useState } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { NetworkIcon } from "@/components/network-icon";

// ─── Shared constants ─────────────────────────────────────────────────────────

export const VAULT_PRICE_KEYS: Record<string, string> = {
  yoGOLD: "coingecko:tether-gold",
  yoETH:  "coingecko:ethereum",
  yoUSD:  "coingecko:usd-coin",
  yoBTC:  "coingecko:bitcoin",
  yoEUR:  "coingecko:euro-coin",
};

export const VAULT_GLOW: Record<string, { text: string; shadow: string; hex: string }> = {
  yoGOLD: { text: "text-yogold", shadow: "drop-shadow-[0_0_12px_rgba(255,191,0,0.8)]",  hex: "#ffbf00" },
  yoETH:  { text: "text-yoeth",  shadow: "drop-shadow-[0_0_12px_rgba(93,226,255,0.8)]",  hex: "#5de2ff" },
  yoUSD:  { text: "text-yousd",  shadow: "drop-shadow-[0_0_12px_rgba(0,255,139,0.8)]",   hex: "#00ff8b" },
  yoBTC:  { text: "text-yobtc",  shadow: "drop-shadow-[0_0_12px_rgba(255,175,79,0.8)]",  hex: "#ffaf4f" },
  yoEUR:  { text: "text-yoeur",  shadow: "drop-shadow-[0_0_12px_rgba(78,111,255,0.8)]",  hex: "#4e6fff" },
};

export function fmtUsd(n: number) {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}b`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}m`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(2)}k`;
  return `$${n.toFixed(2)}`;
}
export function fmtTok(n: number, sym: string) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}m ${sym}`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(2)}k ${sym}`;
  return `${n.toFixed(3)} ${sym}`;
}

// ─── Sparkline ────────────────────────────────────────────────────────────────

export function VaultSparkline({ v30, v7, v1, color, w = 80, h = 28 }: {
  v30: number; v7: number; v1: number; color: string; w?: number; h?: number;
}) {
  const pts  = [v30, v7, v1];
  const lo   = Math.min(...pts) * 0.85;
  const hi   = Math.max(...pts) * 1.15 || 1;
  const px   = (i: number) => (i / 2) * (w - 4) + 2;
  const py   = (v: number) => h - 2 - ((v - lo) / (hi - lo)) * (h - 4);
  const poly  = pts.map((v, i) => `${px(i)},${py(v)}`).join(" ");
  const area  = `M ${px(0)},${h} L ${poly} L ${px(2)},${h} Z`;
  const uid   = `sp-${color.replace("#", "")}-${w}-${h}`;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible shrink-0">
      <defs>
        <linearGradient id={uid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.4" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${uid})`} />
      <polyline points={poly} fill="none" stroke={color} strokeWidth="1.5"
        strokeLinecap="round" strokeLinejoin="round" />
      {pts.map((v, i) => <circle key={i} cx={px(i)} cy={py(v)} r="2.5" fill={color} />)}
    </svg>
  );
}

// ─── StatBox ──────────────────────────────────────────────────────────────────

export function VaultStatBox({ label, main, sub }: { label: string; main: string; sub?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl bg-white/5 border border-white/8 p-4">
      <span className="text-[10px] text-white/40 uppercase font-bold tracking-widest">{label}</span>
      <span className="text-base font-bold text-white tabular-nums">{main}</span>
      {sub && <span className="text-xs text-white/30 tabular-nums">{sub}</span>}
    </div>
  );
}

// ─── Compact nav row for left sidebar ────────────────────────────────────────

export function VaultNavRow({ vault, price, active, onClick }: {
  vault?: YoVaultResponse; price: number; active?: boolean; onClick: () => void;
}) {
  const name   = vault?.name ?? "";
  const g      = VAULT_GLOW[name] ?? { text: "text-white", shadow: "", hex: "#fff" };
  const sym    = vault?.asset.symbol ?? "";
  const base   = Number(vault?.stats.tvl?.formatted || 0);
  const tvlUsd = price > 0 ? base * price : 0;
  const a1     = Number(vault?.stats.yield["1d"] || 0);
  const merkl  = Number(vault?.stats.merklRewardYield || 0);
  const total  = a1 + merkl;

  return (
    <button onClick={onClick}
      className={`flex items-center gap-3 w-full px-3 py-2.5 rounded-xl transition-all cursor-pointer text-left group ${
        active ? "bg-white/8 border border-white/10" : "hover:bg-white/5 border border-transparent"
      }`}>
      <VaultIcon symbol={name as any} className="w-6 h-6 shrink-0" />
      <div className="flex flex-col min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className={`text-sm font-semibold ${active ? "text-white" : "text-white/60 group-hover:text-white/85"} transition-colors`}>{name || "…"}</span>
          <span className={`text-sm font-bold tabular-nums shrink-0 ${g.text} ${g.shadow}`}>{total.toFixed(2)}%</span>
        </div>
        <span className="text-[10px] text-white/30 tabular-nums mt-0.5">
          TVL {tvlUsd > 0 ? fmtUsd(tvlUsd) : fmtTok(base, sym)}
        </span>
      </div>
    </button>
  );
}

export function VaultNavRowLoading() {
  return (
    <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl animate-pulse">
      <div className="w-6 h-6 rounded-full bg-white/10 shrink-0" />
      <div className="flex flex-col gap-1.5 flex-1">
        <div className="h-3 w-16 rounded bg-white/10" />
        <div className="h-2.5 w-10 rounded bg-white/5" />
      </div>
    </div>
  );
}

// ─── Main area vault card ─────────────────────────────────────────────────────

export function VaultMainCard({ vault, price, onClick }: {
  vault?: YoVaultResponse; price: number; onClick: () => void;
}) {
  const name   = vault?.name ?? "";
  const g      = VAULT_GLOW[name] ?? { text: "text-white", shadow: "", hex: "#fff" };
  const sym    = vault?.asset.symbol ?? "";
  const base   = Number(vault?.stats.tvl?.formatted || 0);
  const tvlUsd = price > 0 ? base * price : 0;
  const a1     = Number(vault?.stats.yield["1d"] || 0);
  const merkl  = Number(vault?.stats.merklRewardYield || 0);
  const total  = a1 + merkl;
  const a30    = Number(vault?.stats.yield["30d"] || 0);
  const a7     = Number(vault?.stats.yield["7d"]  || 0);
  const idle   = Number(vault?.stats.idleBalance?.formatted || 0);
  const inv    = Number(vault?.stats.investedBalance?.formatted || 0);
  const alloc  = base > 0 ? Math.min(inv / base * 100, 100) : 0;

  return (
    <button onClick={onClick}
      className="relative flex flex-col gap-5 p-6 rounded-2xl border border-white/8 bg-linear-to-b from-white/4 to-transparent hover:border-white/20 hover:from-white/6 transition-all duration-300 cursor-pointer text-left w-full group overflow-hidden"
      style={{ boxShadow: `0 0 40px ${g.hex}08, inset 0 0 40px ${g.hex}05` }}>
      {/* Ambient glow blob */}
      <div className="absolute top-0 right-0 w-32 h-32 rounded-full opacity-10 blur-3xl pointer-events-none"
        style={{ background: g.hex }} />

      {/* Top row */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <VaultIcon symbol={name as any} className="w-12 h-12 shrink-0" />
          <div>
            <div className="text-base font-bold text-white">{name}</div>
            <div className="flex items-center gap-1.5 mt-1">
              <NetworkIcon chainId={vault?.chain.id ?? 1} className="w-3.5 h-3.5" />
              <span className="text-xs text-white/40">{vault?.chain.name}</span>
            </div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs text-white/40 uppercase font-bold tracking-widest mb-1">APY</div>
          <div className={`text-4xl font-bold leading-none tabular-nums ${g.text} ${g.shadow}`}>{total.toFixed(2)}%</div>
        </div>
      </div>

      {/* Sparkline */}
      <VaultSparkline v30={a30} v7={a7} v1={a1} color={g.hex} w={140} h={36} />

      {/* Allocation bar */}
      <div className="space-y-1.5">
        <div className="flex justify-between text-[10px] text-white/30">
          <span>Idle</span>
          <span className="font-mono">{alloc.toFixed(0)}% deployed</span>
          <span>Invested</span>
        </div>
        <div className="h-1 w-full rounded-full bg-white/10 overflow-hidden">
          <div className="h-full rounded-full" style={{ width: `${alloc}%`, background: g.hex }} />
        </div>
      </div>

      {/* Bottom stats */}
      <div className="flex items-center justify-between pt-3 border-t border-white/5">
        <div>
          <div className="text-[10px] text-white/30 uppercase font-bold tracking-widest">TVL</div>
          <div className="text-sm font-bold text-white tabular-nums mt-0.5">{tvlUsd > 0 ? fmtUsd(tvlUsd) : fmtTok(base, sym)}</div>
        </div>
        <div>
          <div className="text-[10px] text-white/30 uppercase font-bold tracking-widest text-right">Idle</div>
          <div className="text-sm font-semibold text-white/60 tabular-nums mt-0.5">{price > 0 ? fmtUsd(idle * price) : fmtTok(idle, sym)}</div>
        </div>
        <div className="text-xs text-white/25 group-hover:text-white/60 transition-colors font-medium">
          Details →
        </div>
      </div>
    </button>
  );
}

// ─── Detail panel ────────────────────────────────────────────────────────────

export function VaultDetailPanel({ vault, price, onBack }: {
  vault: YoVaultResponse; price: number; onBack: () => void;
}) {
  const name = vault.name;
  const g    = VAULT_GLOW[name] ?? { text: "text-white", shadow: "", hex: "#fff" };
  const sym  = vault.asset.symbol;
  const [showAll, setShowAll] = useState(false);
  const PROTO_LIMIT = 5;

  const base  = Number(vault.stats.tvl.formatted           || 0);
  const idle  = Number(vault.stats.idleBalance.formatted   || 0);
  const inv   = Number(vault.stats.investedBalance?.formatted || 0);
  const toUsd = (t: number) => price > 0 ? fmtUsd(t * price) : fmtTok(t, sym);
  const a1    = Number(vault.stats.yield["1d"]  || 0);
  const a7    = Number(vault.stats.yield["7d"]  || 0);
  const a30   = Number(vault.stats.yield["30d"] || 0);
  const merkl = Number(vault.stats.merklRewardYield || 0);
  const total = a1 + merkl;
  const alloc = base > 0 ? Math.min(inv / base * 100, 100) : 0;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Detail header */}
      <div className="relative flex items-center gap-5 px-8 py-6 border-b border-white/5 shrink-0 overflow-hidden">
        <div className="absolute inset-0 opacity-5 pointer-events-none"
          style={{ background: `radial-gradient(ellipse at 80% 50%, ${g.hex} 0%, transparent 70%)` }} />
        <button onClick={onBack}
          className="p-2.5 rounded-xl bg-white/6 hover:bg-white/12 text-white/50 hover:text-white transition-all cursor-pointer shrink-0">
          <ArrowLeft className="w-4.5 h-4.5" />
        </button>
        <VaultIcon symbol={name as any} className="w-14 h-14" />
        <div className="flex flex-col gap-1">
          <span className={`text-2xl font-bold ${g.text} ${g.shadow}`}>{name}</span>
          <div className="flex items-center gap-2">
            <NetworkIcon chainId={vault.chain.id} className="w-4 h-4" />
            <span className="text-sm text-white/40">{vault.chain.name}</span>
            <span className="text-white/15">·</span>
            <span className="text-xs text-white/30 font-mono">{sym}</span>
          </div>
        </div>
        <div className="ml-auto text-right shrink-0">
          <div className="text-xs text-white/40 uppercase font-bold tracking-widest mb-1">Total APY</div>
          <div className={`text-5xl font-bold leading-none tabular-nums ${g.text} ${g.shadow}`}>{total.toFixed(2)}%</div>
        </div>
      </div>

      <ScrollArea className="flex-1 min-h-0">
        <div className="flex flex-col gap-6 p-8 pb-12">

          {/* ── Top 2-col layout ── */}
          <div className="grid grid-cols-5 gap-6">

            {/* LEFT col (3/5): stats + allocation */}
            <div className="col-span-3 flex flex-col gap-5">
              {/* 2×2 stats grid */}
              <div className="grid grid-cols-2 gap-4">
                <VaultStatBox label="TVL"      main={toUsd(base)} sub={fmtTok(base, sym)} />
                <VaultStatBox label="Idle"     main={toUsd(idle)} sub={fmtTok(idle, sym)} />
                <VaultStatBox label="Invested" main={toUsd(inv)}  sub={fmtTok(inv, sym)} />
                <VaultStatBox label="Max Cap"  main={vault.stats.maxCap?.formatted ?? "—"} />
              </div>

              {/* Allocation */}
              <div className="flex flex-col gap-3 rounded-2xl bg-white/3 border border-white/6 p-5 flex-1">
                <div className="flex justify-between">
                  <span className="text-sm font-semibold text-white/50">Allocation</span>
                  <span className="text-sm font-mono text-white/70">{alloc.toFixed(1)}% deployed</span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <div className="h-full rounded-full transition-all duration-700"
                    style={{ width: `${alloc}%`, background: `linear-gradient(90deg, ${g.hex}80, ${g.hex})` }} />
                </div>
                <div className="flex justify-between text-xs text-white/35">
                  <div>
                    <div className="font-medium text-white/40 mb-0.5">Idle</div>
                    <div className="tabular-nums">{toUsd(idle)}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-medium text-white/40 mb-0.5">Invested</div>
                    <div className="tabular-nums">{toUsd(inv)}</div>
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT col (2/5): APY card */}
            <div className="col-span-2">
              <div className="flex flex-col gap-5 rounded-2xl border border-white/10 p-6 h-full"
                style={{ background: `linear-gradient(145deg, ${g.hex}10 0%, transparent 55%)`, boxShadow: `inset 0 0 50px ${g.hex}08` }}>
                {/* Big APY */}
                <div>
                  <div className="text-xs text-white/40 uppercase font-bold tracking-widest mb-2">Total APY (1d)</div>
                  <div className={`text-6xl font-bold leading-none tabular-nums ${g.text} ${g.shadow}`}>{total.toFixed(2)}%</div>
                </div>

                {/* Sparkline */}
                <div className="flex flex-col gap-1.5">
                  <VaultSparkline v30={a30} v7={a7} v1={a1} color={g.hex} w={180} h={55} />
                  <div className="flex justify-between text-[10px] text-white/25">
                    <span>30d</span><span>7d</span><span>1d</span>
                  </div>
                </div>

                <div className="h-px bg-white/8" />

                {/* Breakdown */}
                <div className="flex flex-col gap-3">
                  {([["30d APY", a30], ["7d APY", a7], ["Merkl Rewards", merkl]] as [string, number][]).map(([label, val]) => (
                    <div key={label} className="flex items-center justify-between">
                      <span className="text-xs text-white/40">{label}</span>
                      <span className={`text-base font-bold tabular-nums ${val > 0 && label === "Merkl Rewards" ? `${g.text} ${g.shadow}` : "text-white/75"}`}>
                        {val > 0 ? `${label === "Merkl Rewards" ? "+" : ""}${val.toFixed(2)}%` : "—"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* ── Full-width yield sources ── */}
          {vault.protocols.length > 0 && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-white/60">Yield Sources</div>
                <div className="text-xs text-white/30">{vault.protocols.length} active protocols</div>
              </div>
              {/* 2-col grid for protocols */}
              <div className="grid grid-cols-2 gap-2">
                {(showAll ? vault.protocols : vault.protocols.slice(0, PROTO_LIMIT * 2)).map((proto, i) => {
                  const stat = vault.stats.protocolStats.find(s => s.protocol === proto.protocol);
                  return (
                    <div key={i}
                      className="flex items-center justify-between px-4 py-3.5 rounded-2xl bg-white/4 border border-white/6 hover:bg-white/6 hover:border-white/12 transition-all gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-sm font-semibold text-white/90 truncate">{proto.name}</span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-white/35">{proto.network}</span>
                          <span className="text-white/15">·</span>
                          <span className={`text-xs font-medium ${proto.risk === "Low" ? "text-green-400/65" : proto.risk === "High" ? "text-red-400/65" : "text-yellow-400/65"}`}>
                            {proto.risk} risk
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-4 shrink-0">
                        <div className="text-right">
                          <div className="text-[10px] text-white/30 uppercase font-bold tracking-wider mb-0.5">Alloc</div>
                          <div className="text-sm font-bold text-white/65">{stat?.allocation?.formatted ?? "—"}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] text-white/30 uppercase font-bold tracking-wider mb-0.5">APY 1d</div>
                          <div className={`text-sm font-bold tabular-nums ${g.text}`}>
                            {stat ? `${Number(stat.yield["1d"]).toFixed(2)}%` : "—"}
                          </div>
                        </div>
                        {proto.poolUrl ? (
                          <a href={proto.poolUrl} target="_blank" rel="noopener noreferrer"
                            className="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-white/30 hover:text-white/70 transition-all">
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        ) : <div className="w-8 shrink-0" />}
                      </div>
                    </div>
                  );
                })}
              </div>
              {vault.protocols.length > PROTO_LIMIT * 2 && (
                <button onClick={() => setShowAll(p => !p)}
                  className="w-full py-2.5 text-xs font-bold uppercase tracking-wider text-white/30 hover:text-white/60 transition-colors cursor-pointer">
                  {showAll ? "↑ Show Less" : `↓ Show ${vault.protocols.length - PROTO_LIMIT * 2} More Protocols`}
                </button>
              )}
            </div>
          )}
        </div>
      </ScrollArea>

    </div>
  );
}
