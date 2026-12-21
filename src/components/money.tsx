"use client";

import { formatCurrencyParts } from "@/lib/format";
import { useApp } from "./providers";

export function Money({
  value,
  currency,
  className = "",
  prefixClassName = "opacity-55",
  decimalClassName = "opacity-55",
  showPlus = false,
  forceShow = false,
}: {
  value: number;
  currency?: string;
  className?: string;
  prefixClassName?: string;
  decimalClassName?: string;
  showPlus?: boolean;
  forceShow?: boolean;
}) {
  const { privacyMode, user } = useApp();
  const cur = currency || user?.currency || "IDR";

  if (privacyMode && !forceShow) {
    return (
      <span
        className={`tabular font-semibold tracking-[-0.02em] ${className}`}
        aria-label="Nominal disembunyikan"
      >
        ••••••
      </span>
    );
  }

  const p = formatCurrencyParts(value, cur);
  const sign = value > 0 && showPlus ? "+" : p.sign;

  return (
    <span className={`tabular font-semibold tracking-[-0.03em] ${className}`}>
      {sign}
      <span className={prefixClassName}>{p.prefix}</span>
      {p.main}
      {p.decimal && <span className={decimalClassName}>{p.decimal}</span>}
    </span>
  );
}
