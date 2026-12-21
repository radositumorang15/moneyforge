"use client";

import { Plus, Trash2 } from "lucide-react";
import { formatMoneyText } from "@/lib/format";

export type SplitDraft = { categoryId: string; amount: string };
export type SplitCategoryOption = { id: string; name: string; parentId?: string | null };

/**
 * Editor split transaksi (FR-T6): pecah nominal ke beberapa kategori.
 * Jumlah split harus sama dengan nominal transaksi.
 */
export function SplitEditor({
  splits,
  onChange,
  categories,
  totalAmount,
}: {
  splits: SplitDraft[];
  onChange: (splits: SplitDraft[]) => void;
  categories: SplitCategoryOption[];
  totalAmount: number;
}) {
  const splitTotal = splits.reduce((s, sp) => s + (Number(sp.amount) || 0), 0);
  const diff = totalAmount - splitTotal;
  const balanced = Math.abs(diff) <= 0.01;

  const update = (idx: number, patch: Partial<SplitDraft>) => {
    onChange(splits.map((sp, i) => (i === idx ? { ...sp, ...patch } : sp)));
  };

  return (
    <div className="space-y-2 rounded-tile bg-surface-2 p-3">
      {splits.map((sp, idx) => (
        <div key={idx} className="flex items-center gap-2">
          <select
            value={sp.categoryId}
            onChange={(e) => update(idx, { categoryId: e.target.value })}
            aria-label={`Kategori split ${idx + 1}`}
            className="h-11 min-w-0 flex-1 rounded-tile border border-line bg-surface px-3 text-sm"
          >
            <option value="">Pilih kategori…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.parentId
                  ? `${categories.find((p) => p.id === c.parentId)?.name ?? ""} › ${c.name}`
                  : c.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            placeholder="Nominal"
            value={sp.amount}
            onChange={(e) => update(idx, { amount: e.target.value })}
            aria-label={`Nominal split ${idx + 1}`}
            className="h-11 w-32 rounded-tile border border-line bg-surface px-3 text-sm tabular"
          />
          <button
            type="button"
            aria-label={`Hapus split ${idx + 1}`}
            onClick={() => onChange(splits.filter((_, i) => i !== idx))}
            className="grid size-10 shrink-0 place-items-center rounded-full text-negative hover:bg-negative/10"
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() =>
            onChange([
              ...splits,
              {
                categoryId: categories.find(
                  (c) => !splits.some((sp) => sp.categoryId === c.id)
                )?.id ?? "",
                amount: diff > 0 ? String(Math.round(diff)) : "",
              },
            ])
          }
          className="flex items-center gap-1 rounded-full bg-surface px-3 py-1.5 text-caption font-medium"
        >
          <Plus className="size-3.5" /> Tambah kategori
        </button>
        <p className={`text-caption tabular ${balanced ? "text-positive" : "text-negative"}`} role="status">
          Total split {formatMoneyText(splitTotal)} dari {formatMoneyText(totalAmount)}
          {!balanced && ` (selisih ${formatMoneyText(Math.abs(diff))})`}
        </p>
      </div>
    </div>
  );
}
