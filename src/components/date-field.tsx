"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import { formatDateID, formatMonthYearID } from "@/lib/format";

const WEEKDAYS_ID = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

function parseISODate(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function CalendarPopover({
  value,
  min,
  max,
  onPick,
  onClear,
  allowClear,
}: {
  value: string;
  min?: string;
  max?: string;
  onPick: (iso: string) => void;
  onClear?: () => void;
  allowClear?: boolean;
}) {
  const selected = parseISODate(value);
  const [cursor, setCursor] = useState<Date>(() => selected ?? new Date());
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstDay = new Date(year, month, 1);
  // Senin = 0
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayISO = toISODate(new Date());

  const cells: (Date | null)[] = [
    ...Array.from({ length: startOffset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(year, month, i + 1)),
  ];

  return (
    <div className="absolute left-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-tile border border-line bg-surface p-3 shadow-float">
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          aria-label="Bulan sebelumnya"
          onClick={() => setCursor(new Date(year, month - 1, 1))}
          className="grid size-8 place-items-center rounded-full hover:bg-surface-2"
        >
          <ChevronLeft className="size-4" />
        </button>
        <span className="text-sm font-semibold">{formatMonthYearID(year, month)}</span>
        <button
          type="button"
          aria-label="Bulan berikutnya"
          onClick={() => setCursor(new Date(year, month + 1, 1))}
          className="grid size-8 place-items-center rounded-full hover:bg-surface-2"
        >
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-[11px] font-medium text-text-2">
        {WEEKDAYS_ID.map((d) => (
          <span key={d} className="py-1">
            {d}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-0.5">
        {cells.map((d, i) => {
          if (!d) return <span key={`empty-${i}`} />;
          const iso = toISODate(d);
          const disabled = (min && iso < min) || (max && iso > max);
          const isSelected = iso === value;
          return (
            <button
              key={iso}
              type="button"
              disabled={!!disabled}
              onClick={() => onPick(iso)}
              aria-label={formatDateID(iso)}
              aria-pressed={isSelected}
              className={`grid h-9 place-items-center rounded-full text-sm transition ${
                isSelected
                  ? "bg-ink font-semibold text-on-ink dark:bg-white dark:text-ink"
                  : disabled
                    ? "cursor-not-allowed text-text-2/40"
                    : "hover:bg-surface-2"
              } ${iso === todayISO && !isSelected ? "ring-1 ring-line" : ""}`}
            >
              {d.getDate()}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-line pt-2">
        <button
          type="button"
          onClick={() => onPick(todayISO)}
          className="rounded-full px-2 py-1 text-xs font-medium text-text-2 hover:bg-surface-2 hover:text-text"
        >
          Hari ini
        </button>
        {allowClear && value ? (
          <button
            type="button"
            onClick={onClear}
            className="rounded-full px-2 py-1 text-xs font-medium text-text-2 hover:bg-surface-2 hover:text-text"
          >
            Hapus tanggal
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function DateField({
  value,
  onChange,
  className = "",
  ariaLabel,
  id,
  min,
  max,
  allowClear = false,
  placeholder = "Pilih tanggal",
}: {
  value: string;
  onChange: (iso: string) => void;
  className?: string;
  ariaLabel?: string;
  id?: string;
  min?: string;
  max?: string;
  allowClear?: boolean;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        id={id}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`flex w-full items-center justify-between gap-2 text-left ${className}`}
      >
        <span className={value ? "" : "text-text-2"}>
          {value ? formatDateID(value) : placeholder}
        </span>
        <CalendarDays className="size-4 shrink-0 text-text-2" />
      </button>
      {open ? (
        <CalendarPopover
          value={value}
          min={min}
          max={max}
          allowClear={allowClear}
          onClear={() => {
            onChange("");
            setOpen(false);
          }}
          onPick={(iso) => {
            onChange(iso);
            setOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

export function DateTimeField({
  value,
  onChange,
  className = "",
  ariaLabel,
}: {
  /** Nilai internal "yyyy-mm-ddTHH:mm" */
  value: string;
  onChange: (value: string) => void;
  className?: string;
  ariaLabel?: string;
}) {
  const [datePart, timePart] = value ? value.split("T") : ["", ""];
  const time = (timePart ?? "").slice(0, 5);
  return (
    <div className="flex gap-2">
      <div className="min-w-0 flex-1">
        <DateField
          value={datePart ?? ""}
          ariaLabel={ariaLabel ? `${ariaLabel} (tanggal)` : "Tanggal"}
          onChange={(iso) => onChange(iso ? `${iso}T${time || "00:00"}` : "")}
          className={className}
        />
      </div>
      <input
        type="time"
        aria-label={ariaLabel ? `${ariaLabel} (jam)` : "Jam"}
        value={time}
        onChange={(e) => {
          const t = e.target.value;
          const d = datePart || toISODate(new Date());
          onChange(t ? `${d}T${t}` : `${d}T00:00`);
        }}
        className={`${className} w-28 shrink-0`}
      />
    </div>
  );
}

export function MonthField({
  value,
  onChange,
  ariaLabel,
  className = "",
}: {
  /** Nilai internal "yyyy-mm" */
  value: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const [y, m] = value.split("-").map(Number);
  const [cursorYear, setCursorYear] = useState<number>(() => y || new Date().getFullYear());

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const monthNames = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
  ];

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={ariaLabel ?? "Pilih bulan"}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setCursorYear(y || new Date().getFullYear());
          setOpen((v) => !v);
        }}
        className={className}
      >
        <CalendarDays className="size-4" />
      </button>
      {open ? (
        <div className="absolute right-0 top-full z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-tile border border-line bg-surface p-3 text-text shadow-float">
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              aria-label="Tahun sebelumnya"
              onClick={() => setCursorYear((v) => v - 1)}
              className="grid size-8 place-items-center rounded-full hover:bg-surface-2"
            >
              <ChevronLeft className="size-4" />
            </button>
            <span className="text-sm font-semibold">{cursorYear}</span>
            <button
              type="button"
              aria-label="Tahun berikutnya"
              onClick={() => setCursorYear((v) => v + 1)}
              className="grid size-8 place-items-center rounded-full hover:bg-surface-2"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {monthNames.map((name, i) => {
              const isSelected = cursorYear === y && i + 1 === m;
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    onChange(`${cursorYear}-${String(i + 1).padStart(2, "0")}`);
                    setOpen(false);
                  }}
                  className={`rounded-full px-2 py-2 text-sm transition ${
                    isSelected
                      ? "bg-ink font-semibold text-on-ink dark:bg-white dark:text-ink"
                      : "hover:bg-surface-2"
                  }`}
                >
                  {name}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="mt-2 flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-text-2 hover:bg-surface-2 hover:text-text"
          >
            <X className="size-3.5" /> Tutup
          </button>
        </div>
      ) : null}
    </div>
  );
}
