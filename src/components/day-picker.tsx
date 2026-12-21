"use client";

import { useState } from "react";
import { Calendar, ChevronDown } from "lucide-react";

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

export function DayPicker({
  value,
  onChange,
  variant = "surface",
  label,
}: {
  value: number;
  onChange: (day: number) => void;
  variant?: "hero" | "surface";
  label?: string;
}) {
  const [open, setOpen] = useState(false);

  const isHero = variant === "hero";

  return (
    <div className="relative">
      {label && (
        <label
          className={`mb-1.5 block text-label font-medium ${
            isHero ? "text-white/85" : "text-text-2"
          }`}
        >
          {label}
        </label>
      )}

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex h-12 w-full items-center justify-between rounded-tile px-4 text-left text-base font-medium transition ${
          isHero
            ? "bg-white/15 text-white ring-1 ring-white/25 hover:bg-white/20"
            : "border border-line bg-surface text-text hover:border-accent"
        }`}
      >
        <span className="flex items-center gap-2.5">
          <Calendar className={`size-4.5 ${isHero ? "text-white/80" : "text-accent"}`} />
          <span className="tabular">Tanggal {value} setiap bulan</span>
        </span>
        <ChevronDown
          className={`size-4 transition-transform ${open ? "rotate-180" : ""} ${
            isHero ? "text-white/75" : "text-text-2"
          }`}
        />
      </button>

      {open && (
        <div
          className={`mt-2 rounded-card p-4 ${
            isHero
              ? "bg-ink/90 text-white shadow-float ring-1 ring-white/15 backdrop-blur-xl"
              : "border border-line bg-surface text-text shadow-card"
          }`}
        >
          <div className="mb-2.5 flex items-center justify-between">
            <span className={`text-xs font-semibold ${isHero ? "text-white/80" : "text-text-2"}`}>
              Pilih Tanggal (1 – 31)
            </span>
            <span className={`text-[11px] ${isHero ? "text-white/60" : "text-text-2"}`}>
              Awal periode bulanan
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {DAYS.map((d) => {
              const selected = d === value;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    onChange(d);
                    setOpen(false);
                  }}
                  className={`grid h-9 w-full place-items-center rounded-xl text-sm font-medium tabular transition ${
                    selected
                      ? isHero
                        ? "bg-white font-semibold text-ink shadow-xs"
                        : "bg-ink font-semibold text-on-ink dark:bg-white dark:text-ink"
                      : isHero
                      ? "text-white/85 hover:bg-white/15"
                      : "text-text hover:bg-surface-2"
                  }`}
                >
                  {d}
                </button>
              );
            })}
          </div>

          {value >= 29 && (
            <p className={`mt-2.5 text-[11px] ${isHero ? "text-white/70" : "text-text-2"}`}>
              Untuk bulan yang jumlah harinya lebih sedikit (mis. Februari), periode otomatis dimulai pada hari terakhir bulan tersebut.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
