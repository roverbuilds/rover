"use client";

import { useEffect, useRef } from "react";

function ChannelSvg({ id, color }: { id: string; color: string }) {
  return (
    <svg
      className="h-full w-full"
      viewBox="0 0 1344 1671"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <pattern
          id={`d${id}`}
          width="5"
          height="5"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="2.5" cy="2.5" r="1.5" fill={color} />
        </pattern>
        <filter id={`f${id}`}>
          <feColorMatrix
            type="matrix"
            values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1 1 1 0 0"
          />
        </filter>
        <mask id={`m${id}`}>
          <image
            href="/rome-statue.png"
            width="100%"
            height="100%"
            preserveAspectRatio="xMidYMid meet"
            style={{ filter: `url(#f${id}) contrast(5) brightness(1.2)` }}
          />
        </mask>
      </defs>
      <rect
        width="100%"
        height="100%"
        fill={`url(#d${id})`}
        mask={`url(#m${id})`}
      />
    </svg>
  );
}

const GLOW_MASK =
  "radial-gradient(circle 280px at var(--cx) var(--cy), black, transparent)";

const GRID_COLS = Math.floor(1344 / 5);
const SPARKLE_MAX_ROW = Math.floor((1671 * 0.45) / 5);
const SPARKLE_COL_START = Math.floor(GRID_COLS * 0.22);
const SPARKLE_COL_RANGE = Math.floor(GRID_COLS * 0.56);
const MAX_SPARKLES = 150;

export function TechOrb() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Mouse tracking
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleMouseMove = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      container.style.setProperty("--cx", `${e.clientX - rect.left}px`);
      container.style.setProperty("--cy", `${e.clientY - rect.top}px`);
    };

    window.addEventListener("mousemove", handleMouseMove);
    return () => window.removeEventListener("mousemove", handleMouseMove);
  }, []);

  // Canvas sparkle animation
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    interface Sparkle {
      cx: number;
      cy: number;
      start: number;
      duration: number;
      active: boolean;
    }

    const pool: Sparkle[] = Array.from({ length: MAX_SPARKLES }, () => ({
      cx: 0,
      cy: 0,
      start: 0,
      duration: 0,
      active: false,
    }));

    let lastSpawn = 0;
    let nextDelay = 50;

    const animate = (time: number) => {
      // Staggered spawn
      if (time - lastSpawn > nextDelay) {
        const free = pool.find((s) => !s.active);
        if (free) {
          lastSpawn = time;
          nextDelay = 100 + Math.random() * 300; // 100–400ms

          const col =
            SPARKLE_COL_START + Math.floor(Math.random() * SPARKLE_COL_RANGE);
          const row = Math.floor(Math.random() * SPARKLE_MAX_ROW);
          free.cx = col * 5 + 2.5;
          free.cy = row * 5 + 2.5;
          free.start = time;
          free.duration = 3000 + Math.random() * 2000; // 3–5s
          free.active = true;
        }
      }

      ctx.clearRect(0, 0, 1344, 1671);

      for (const s of pool) {
        if (!s.active) continue;
        const p = (time - s.start) / s.duration;

        if (p >= 1) {
          s.active = false;
          continue;
        }

        if (p < 0.35) {
          // Phase 1: sparkle flash (black → bright glow → black)
          const brightness = Math.sin((p / 0.35) * Math.PI);

          // Black circle covering base dot
          ctx.globalAlpha = 1;
          ctx.fillStyle = "black";
          ctx.beginPath();
          ctx.arc(s.cx, s.cy, 3, 0, Math.PI * 2);
          ctx.fill();

          // Bright glow on top
          if (brightness > 0.05) {
            const grad = ctx.createRadialGradient(
              s.cx,
              s.cy,
              0,
              s.cx,
              s.cy,
              10
            );
            grad.addColorStop(
              0,
              `rgba(255,255,255,${(brightness * 0.9).toFixed(3)})`
            );
            grad.addColorStop(
              0.4,
              `rgba(255,255,255,${(brightness * 0.3).toFixed(3)})`
            );
            grad.addColorStop(1, "rgba(255,255,255,0)");
            ctx.fillStyle = grad;
            ctx.fillRect(s.cx - 10, s.cy - 10, 20, 20);
          }
        } else if (p < 0.55) {
          // Phase 2: hold at black
          ctx.globalAlpha = 1;
          ctx.fillStyle = "black";
          ctx.beginPath();
          ctx.arc(s.cx, s.cy, 3, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Phase 3: fade out → base dot smoothly returns
          const fadeP = (p - 0.55) / 0.45;
          ctx.globalAlpha = 1 - fadeP;
          ctx.fillStyle = "black";
          ctx.beginPath();
          ctx.arc(s.cx, s.cy, 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }

      rafId = requestAnimationFrame(animate);
    };

    let rafId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative h-417.75 w-336 overflow-hidden"
      style={
        {
          "--cx": "-9999px",
          "--cy": "-9999px",
          maskImage: "linear-gradient(to top, transparent 55%, black 80%)",
          WebkitMaskImage:
            "linear-gradient(to top, transparent 55%, black 80%)",
        } as React.CSSProperties
      }
    >
      {/* Base: dim white dots */}
      <svg
        className="absolute inset-0 h-full w-full"
        viewBox="0 0 1344 1671"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern
            id="dotDim"
            width="5"
            height="5"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="2.5" cy="2.5" r="1.5" fill="rgba(255,255,255,0.4)" />
          </pattern>

          {/* 1. Original soft filter for dots and shadows */}
          <filter id="bmf0">
            <feColorMatrix
              type="matrix"
              values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1 1 1 0 0"
            />
          </filter>

          {/* 2. Hard black silhouette filter — blocks any content behind the statue */}
          <filter id="solidBgFilter">
            <feColorMatrix
              type="matrix"
              values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1 1 1 0 0"
            />
            <feComponentTransfer>
              {/* slope="100" forces even faint grey pixels to full opacity */}
              <feFuncA type="linear" slope="100" />
            </feComponentTransfer>
          </filter>

          {/* 3. Soft-border filter — semi-transparent black shadow that bleeds outward */}
          <filter
            id="softBorderFilter"
            x="-20%"
            y="-20%"
            width="140%"
            height="140%"
          >
            {/* Make the shape fully opaque */}
            <feColorMatrix
              type="matrix"
              values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1 1 1 0 0"
            />
            <feComponentTransfer>
              <feFuncA type="linear" slope="100" />
            </feComponentTransfer>
            {/* stdDeviation: controls how far the shadow spreads beyond the statue edge */}
            <feGaussianBlur stdDeviation="25" />
            {/* slope: shadow opacity level (0.6 = 60%) */}
            <feComponentTransfer>
              <feFuncA type="linear" slope="0.6" />
            </feComponentTransfer>
          </filter>

          {/* Mask for the dot layer */}
          <mask id="sm0">
            <image
              href="/rome-statue.png"
              width="100%"
              height="100%"
              preserveAspectRatio="xMidYMid meet"
              style={{ filter: "url(#bmf0) contrast(5) brightness(1.2)" }}
            />
          </mask>

          {/* Mask for the solid black blocking layer */}
          <mask id="solidMask">
            <image
              href="/rome-statue.png"
              width="100%"
              height="100%"
              preserveAspectRatio="xMidYMid meet"
              style={{ filter: "url(#solidBgFilter)" }}
            />
          </mask>

          <mask id="softBorderMask">
            <image
              href="/rome-statue.png"
              width="100%"
              height="100%"
              preserveAspectRatio="xMidYMid meet"
              style={{ filter: "url(#softBorderFilter)" }}
            />
          </mask>
        </defs>
        {/* Layer 0: Soft outward-bleeding shadow at the very back — gently clips background content */}
        <g mask="url(#softBorderMask)">
          <rect width="100%" height="100%" fill="black" />
        </g>

        {/* Layer 1: Fully opaque black silhouette — hard blocks anything behind the statue */}
        <g mask="url(#solidMask)">
          <rect width="100%" height="100%" fill="black" />
        </g>

        {/* Layer 2: Dots and sparkles rendered on top of the black silhouette */}
        <g mask="url(#sm0)">
          <rect width="100%" height="100%" fill="url(#dotDim)" />
          {/* Canvas sparkle layer inside the masked group */}
          <foreignObject x="0" y="0" width="1344" height="1671">
            <canvas
              ref={canvasRef}
              width={1344}
              height={1671}
              style={{ width: "100%", height: "100%", display: "block" }}
            />
          </foreignObject>
        </g>
      </svg>

      {/* Red channel — shifted left */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          mixBlendMode: "screen",
          maskImage: GLOW_MASK,
          WebkitMaskImage: GLOW_MASK,
        }}
      >
        <div
          className="h-full w-full"
          style={{ transform: "translateX(-10px)", opacity: 0.4 }}
        >
          <ChannelSvg id="r" color="#ff0000" />
        </div>
      </div>

      {/* Green channel — center */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          mixBlendMode: "screen",
          maskImage: GLOW_MASK,
          WebkitMaskImage: GLOW_MASK,
          opacity: 0.4,
        }}
      >
        <ChannelSvg id="g" color="#00ff00" />
      </div>

      {/* Blue channel — shifted right */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          mixBlendMode: "screen",
          maskImage: GLOW_MASK,
          WebkitMaskImage: GLOW_MASK,
        }}
      >
        <div
          className="h-full w-full"
          style={{ transform: "translateX(10px)", opacity: 0.4 }}
        >
          <ChannelSvg id="b" color="#0066ff" />
        </div>
      </div>
    </div>
  );
}
