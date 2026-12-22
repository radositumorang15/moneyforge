"use client";

import { useState } from "react";
import { ArrowUpRight, ArrowDownRight } from "lucide-react";
import { formatPercentID } from "@/lib/format";
import { Money } from "./money";

export type HeroChartPoint = {
  key: string;
  label: string;
  fullLabel: string;
  income: number;
  expense: number;
};

export function HeroChart({
  data,
  mode,
  currency = "IDR",
}: {
  data: HeroChartPoint[];
  mode: "expense" | "income";
  currency?: string;
}) {
  const defaultIdx = Math.max(0, data.length - 1);
  const [activeIdx, setActiveIdx] = useState<number>(defaultIdx);

  if (!data || data.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center text-sm text-white/70">
        Belum ada data grafik
      </div>
    );
  }

  const values = data.map((d) => (mode === "expense" ? d.expense : d.income));
  const maxVal = Math.max(...values, 1);
  const minVal = 0;

  const width = 600;
  const height = 180;
  const padX = 24;
  const padTop = 36;
  const padBottom = 14;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const coords = values.map((v, i) => {
    const x =
      data.length === 1 ? width / 2 : padX + (i / (data.length - 1)) * plotW;
    const ratio = (v - minVal) / (maxVal - minVal || 1);
    const y = padTop + plotH - ratio * plotH;
    return { x, y, v };
  });

  // Smooth path
  const linePath = coords
    .map((p, i) => {
      if (i === 0) return `M ${p.x} ${p.y}`;
      const prev = coords[i - 1];
      const cx1 = prev.x + (p.x - prev.x) * 0.45;
      const cx2 = p.x - (p.x - prev.x) * 0.45;
      return `C ${cx1} ${prev.y}, ${cx2} ${p.y}, ${p.x} ${p.y}`;
    })
    .join(" ");

  const areaPath = `${linePath} L ${coords[coords.length - 1].x} ${height} L ${
    coords[0].x
  } ${height} Z`;

  const safeIdx = Math.min(activeIdx, data.length - 1);
  const activePt = coords[safeIdx];
  const activeData = data[safeIdx];
  const prevVal = safeIdx > 0 ? values[safeIdx - 1] : 0;
  const deltaPct =
    prevVal > 0 ? ((activePt.v - prevVal) / prevVal) * 100 : activePt.v > 0 ? 100 : 0;

  const tooltipLeftPct = Math.min(82, Math.max(18, (activePt.x / width) * 100));

  return (
    <div
      className="relative mt-4 select-none"
      role="img"
      aria-label={`Grafik ${mode === "expense" ? "pengeluaran" : "pemasukan"} 6 bulan terakhir`}
    >
      {/* Floating black tooltip (matching DESIGN.md & screenshot) */}
      <div
        className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 transition-all duration-300 ease-soft"
        style={{ left: `${tooltipLeftPct}%` }}
      >
        <div className="relative rounded-2xl bg-ink px-4 py-2.5 text-white shadow-tooltip ring-1 ring-white/15">
          <div className="flex items-center gap-2 whitespace-nowrap">
            <Money
              value={activePt.v}
              currency={currency}
              className="text-base font-semibold sm:text-lg"
              prefixClassName="text-white/60"
            />
            <span className="inline-flex items-center gap-0.5 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-ink">
              {deltaPct >= 0 ? (
                <ArrowUpRight className="size-3" />
              ) : (
                <ArrowDownRight className="size-3" />
              )}
              {formatPercentID(deltaPct)}
            </span>
          </div>
          <p className="mt-0.5 text-caption text-white/70">
            untuk {activeData.fullLabel}
          </p>
          {/* Downward pointer arrow */}
          <span className="absolute -bottom-1.5 left-1/2 size-3 -translate-x-1/2 rotate-45 bg-ink" />
        </div>
      </div>

      {/* SVG Area + Line */}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="mt-10 h-40 w-full overflow-visible short:h-[140px] sm:h-48 lg:h-56"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="heroAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        <path d={areaPath} fill="url(#heroAreaGrad)" />
        <path
          key={mode}
          d={linePath}
          pathLength={1}
          fill="none"
          stroke="rgba(255,255,255,0.88)"
          strokeWidth="2.5"
          strokeLinecap="round"
          className="animate-line-draw"
        />

        {/* Active vertical guide */}
        <line
          x1={activePt.x}
          y1={activePt.y}
          x2={activePt.x}
          y2={height}
          stroke="rgba(255,255,255,0.28)"
          strokeDasharray="3 4"
          strokeWidth="1.5"
        />

        {/* Interactive hit targets */}
        {coords.map((pt, idx) => (
          <g key={data[idx].key}>
            <rect
              x={pt.x - plotW / (data.length * 2)}
              y={0}
              width={plotW / data.length}
              height={height}
              fill="transparent"
              className="cursor-pointer"
              onMouseEnter={() => setActiveIdx(idx)}
              onClick={() => setActiveIdx(idx)}
            />
            {idx === safeIdx && (
              <>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="7"
                  fill="#FFFFFF"
                  stroke="#0A0A0A"
                  strokeWidth="2.5"
                />
              </>
            )}
          </g>
        ))}
      </svg>

      {/* Month labels */}
      <div className="mt-2 grid grid-cols-6 text-center">
        {data.map((m, idx) => (
          <button
            key={m.key}
            type="button"
            onClick={() => setActiveIdx(idx)}
            onMouseEnter={() => setActiveIdx(idx)}
            className={`text-caption transition ${
              idx === safeIdx
                ? "font-semibold text-white"
                : "text-white/70 hover:text-white"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>
    </div>
  );
}
