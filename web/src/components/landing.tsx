"use client";

import { useAuth } from "@/hooks/use-auth";
import { TechOrb } from "@/components/tech-orb";
import { VaultIcon } from "@/components/vault-icon";
import { useYoVault } from "@/hooks/use-yo-vaults";
import { ArrowRight, Loader2 } from "lucide-react";
import CountUp from "./CountUp";
import { useRouter } from "next/navigation";
import { usePriceStore } from "@/stores/prices";
import { useEffect, useRef } from "react";

const SUGGESTED = [
  "What vaults are available?",
  "Show my balances",
  "Best yield right now?",
  "How does YO Protocol work?",
];

export function Landing() {
  const { login, authenticated, ready } = useAuth();
  const router = useRouter();

  const {data, isLoading, isError} = useYoVault(0);
  const { prices, fetchPrices } = usePriceStore();

  // Snapshot auth state once Privy is ready (first load).
  // Only redirect if the user was NOT authenticated when ready fired —
  // meaning they freshly logged in during this page visit.
  const snapshotRef = useRef<boolean | null>(null);

  useEffect(() => {
    if (!ready) return;
    if (snapshotRef.current === null) {
      // Privy just became ready → capture initial auth state
      snapshotRef.current = authenticated;
      return;
    }
    // Auth state changed AFTER ready was captured → fresh login
    if (authenticated && snapshotRef.current === false) {
      router.replace("/app");
    }
  }, [ready, authenticated, router]);

  const handleLogin = () => {
    if (authenticated) {
      router.push("/app");
    } else {
      login();
    }
  };

  useEffect(() => {
    fetchPrices();
  }, [fetchPrices]);


  const yield1d = Number(data?.stats?.yield?.["1d"] || 0);
  const merklYield = Number(data?.stats?.merklRewardYield || 0);
  const totalYield = Number((yield1d + merklYield).toFixed(2));
  
  const price = prices["coingecko:tether-gold"] || 0;
  const baseTvl = Number(data?.stats?.tvl?.formatted || 0);
  const tvl = baseTvl > 0 && price > 0 ? baseTvl * price : baseTvl;

  let tvlValue = tvl;
  let tvlSuffix = "";
  if (tvl >= 1e9) { tvlValue = tvl / 1e9; tvlSuffix = "b"; }
  else if (tvl >= 1e6) { tvlValue = tvl / 1e6; tvlSuffix = "m"; }
  else if (tvl >= 1e3) { tvlValue = tvl / 1e3; tvlSuffix = "k"; }
  const formattedTvl = Number(tvlValue.toFixed(2));

  return (
    <div className="relative flex min-h-screen flex-col items-center overflow-hidden bg-black">
      <div className="absolute top-1/4 -translate-y-[65%] w-full flex justify-center pointer-events-none select-none z-0">
        <h1 
          className="text-[25vw] md:text-[350px] font-bold mix-blend-screen opacity-70 bg-linear-to-b from-white via-white/40 to-black text-transparent bg-clip-text font-mono leading-none animate-in fade-in slide-in-from-bottom-4 duration-1000" 
          style={{ 
            filter: 'drop-shadow(0px 0px 60px rgba(255,255,255,0.15))'
          }}
        >
          ROVER
        </h1>
      </div>

      {/* Main content area */}
      <div className="relative mt-25 flex flex-1 flex-col items-center justify-between animate-in fade-in duration-1000 delay-300 fill-mode-both">
        {/* Dot-matrix arc */}
        <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 z-20">
          <TechOrb />
        </div>

        <div className="flex mt-65 w-275 justify-between">
          <div className="relative z-10 w-100 max-w-lg">
            <div className="flex flex-col w-full items-center gap-5 backdrop-blur-sm rounded-lg border border-white/10 bg-transparent px-5 py-4 text-left text-sm text-white/30 transition-colors hover:border-white/20">
              <div className="flex w-full justify-between text-left font-space text-[16px]">
                <div className="flex items-center gap-3">
                  <VaultIcon symbol="yoGOLD" className="w-10 h-10" />
                  <p className="text-white font-medium">yoGOLD</p>
                </div>
                <div className="flex gap-7">
                  {/* TVL Column */}
                  <div className="flex flex-col justify-between w-18">
                    <p className="text-white/50 text-sm uppercase font-bold mb-1">
                      TVL
                    </p>
                    <p className="text-white font-medium flex items-baseline">
                      {isLoading ? (
                        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                      ) : isError ? (
                        <>-</>
                      ) : (
                        <>
                          $
                          <CountUp
                              from={0}
                              to={formattedTvl}
                              separator=","
                              direction="up"
                              duration={1}
                              className="count-up-text inline-block tabular-nums"
                            />
                          {tvlSuffix && <span className="text-[12px] text-white/70 ml-px font-medium">{tvlSuffix}</span>}
                        </>
                      )}
                    </p>
                  </div>

                  {/* YIELD Column */}
                  <div className="flex flex-col justify-between w-22">
                    <p className="text-white/50 text-sm uppercase font-bold mb-1">
                      YIELD
                    </p>
                    <p className="text-yogold drop-shadow-[0_0_10px_rgba(255,191,0,0.8)] font-bold text-2xl leading-none">
                      {isLoading ? (
                        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                      ) : isError ? (
                        <>-</>
                      ) : (
                        <>
                          <CountUp
                            from={0}
                            to={totalYield}
                            separator=","
                            direction="up"
                            duration={1}
                            className="count-up-text inline-block tabular-nums"
                          />
                          %
                        </>
                      )}
                    </p>
                  </div>
                </div>
              </div>
              <div className="text-white/60">
                <p className="flex flex-col gap-0.5">
                  Deposit to any vault with a single prompt.{" "}
                  <span className="text-white font-semibold">
                    I'll take care of the rest.
                  </span>
                </p>
              </div>
            </div>
          </div>
          <div className="relative z-30 w-100 ml-25 mt-25 max-w-lg">
            <div className="flex flex-col w-full items-center gap-5 backdrop-blur-sm rounded-lg border border-white/10 bg-transparent px-5 py-4 text-left text-sm text-white/30 transition-colors hover:border-white/20">
              <div className="flex w-full justify-between text-left font-space text-[16px]">
                <div className="flex items-center">
                  <VaultIcon symbol="yoGOLD" className="w-10 h-10" />
                  <VaultIcon symbol="yoUSD" className="w-10 h-10 -ml-5" />
                  <VaultIcon symbol="yoETH" className="w-10 h-10 -ml-5" />
                  <VaultIcon symbol="yoBTC" className="w-10 h-10 -ml-5" />
                  <VaultIcon symbol="yoEUR" className="w-10 h-10 -ml-5" />
                </div>
                <div className="grid grid-cols-2 gap-x-6">
                  <p className="text-white/50 text-sm uppercase font-bold">
                    1D APY
                  </p>
                  <p className="text-white/50 text-sm uppercase font-bold">
                    7D APY
                  </p>
                  {/* Values */}
                  <p className="text-[#e61e50] drop-shadow-[0_0_10px_rgba(230,30,80,0.8)] font-bold text-xl mt-auto mb-0">
                    -
                    <CountUp
                      from={0}
                      to={1.82}
                      separator=","
                      direction="up"
                      duration={1}
                      className="count-up-text inline-block tabular-nums"
                    />
                    %
                  </p>
                  <p className="text-[#a6fa9a] drop-shadow-[0_0_10px_rgba(166,250,154,0.8)] font-bold text-xl mt-auto mb-0">
                    +
                    <CountUp
                      from={0}
                      to={14.61}
                      separator=","
                      direction="up"
                      duration={1}
                      className="count-up-text inline-block tabular-nums"
                    />
                    %
                  </p>
                </div>
              </div>
              <div className="text-white/60">
                <p className="flex flex-col gap-0.5">
                  <span className="text-white font-semibold">
                    Analyze, optimize, and rotate.
                  </span>{" "}
                  I'll find the smartest routes for your existing portfolio.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom glow ring */}
        <div className="pointer-events-none absolute bottom-[5%] left-1/2 h-25 w-175 -translate-x-1/2 rounded-full bg-white/15 blur-[80px]" />

        {/* Search input */}
        <div className="relative w-200 mt-auto mb-10 max-w-lg rounded-lg backdrop-blur-sm z-30 group/container">
          <div className="absolute -inset-0.5 animate-pulse rounded-lg bg-linear-to-r from-white/10 via-white/5 to-white/10 blur opacity-50" />
          <button
            onClick={handleLogin}
            className="group relative flex w-full items-center gap-3 rounded-lg border border-white/10 bg-black/50 px-4 py-3 text-left text-sm text-white/50 transition-all hover:border-white/30 cursor-pointer overflow-hidden"
          >
            {/* Daha belirgin hareketli parça (Shimmer okuyucu) */}
            <div className="absolute inset-0 -translate-x-full rounded-lg animate-[shimmer_2.5s_infinite] bg-linear-to-r from-transparent via-white/15 to-transparent skew-x-12" />
            
            {/* Pulsing indicator orb */}
            <span className="relative flex h-3 w-3 items-center justify-center">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/40 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-white/80 transition-colors group-hover:bg-white border border-white/20" />
            </span>
            
            <span className="relative z-10 transition-colors group-hover:text-white">
              Ask Rover anything...
            </span>
          </button>
        </div>

        {/* Suggested prompts */}
        <div className="flex flex-wrap justify-center mb-10 gap-2 px-4 z-30">
          {SUGGESTED.map((prompt) => (
            <div key={prompt} className="backdrop-blur-sm ">
              <button
                key={prompt}
                onClick={handleLogin}
                className="flex cursor-pointer items-center gap-2 rounded-none border border-white/10 bg-transparent px-3 py-1.5 text-[10px] uppercase tracking-wider text-white/40 transition-colors hover:border-white/20 hover:text-white/60"
              >
                <ArrowRight className="h-2.5 w-2.5" />
                {prompt}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom section */}
      <div className="relative flex items-center justify-between w-full max-w-lg px-5 pb-5 mt-auto z-30">
        
        {/* Footer text */}
        <div
          className="flex items-center gap-2 text-[9px] uppercase tracking-widest text-white/40 hover:text-[#ccff00] transition-colors cursor-pointer"
          onClick={() => window.open("https://www.yo.xyz", "_blank")}
        >
          Powered by <img className="w-5 opacity-70 hover:opacity-100 transition-all" src="/assets/yo.svg" alt="YO Protocol" /> 
        </div>

        {/* Social Links */}
        <div className="flex items-center gap-4">
          <a
            href="https://x.com/getrover"
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/5 border border-white/10 text-white/40 hover:bg-white/10 hover:text-white hover:border-white/20 hover:scale-105 transition-all duration-300"
            aria-label="X (Twitter)"
          >
            <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
              <path d="M14.234 10.162 22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299-.929-1.329L3.076 1.56h3.182l5.965 8.532.929 1.329 7.754 11.09h-3.182z"/>
            </svg>
          </a>
          
          <a
            href="https://github.com/roverbuilds"
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/5 border border-white/10 text-white/40 hover:bg-white/10 hover:text-white hover:border-white/20 hover:scale-105 transition-all duration-300"
            aria-label="GitHub"
          >
            <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
              <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/>
            </svg>
          </a>
        </div>
      </div>
    </div>
  );
}
