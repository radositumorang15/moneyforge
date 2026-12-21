"use client";

import { useEffect, useState, useCallback } from "react";
import { Plus, Trash2 } from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import { CATEGORY_PALETTE } from "@/lib/format";

type Cat = { id: string; type: "income" | "expense"; name: string; icon: string; color: string };

const ICON_OPTIONS = [
  "UtensilsCrossed",
  "ShoppingBag",
  "Car",
  "Receipt",
  "Coffee",
  "HeartPulse",
  "Gamepad2",
  "GraduationCap",
  "Dumbbell",
  "Briefcase",
  "Laptop",
  "Gift",
  "TrendingUp",
  "Tag",
];

export default function CategoriesPage() {
  const [cats, setCats] = useState<Cat[]>([]);
  const [type, setType] = useState<"expense" | "income">("expense");
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("Tag");
  const [color, setColor] = useState<string>(CATEGORY_PALETTE[0]);

  const load = useCallback(async () => {
    const res = await fetch("/api/categories");
    if (res.ok) {
      const data = await res.json();
      setCats(data.categories ?? []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function addCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await fetch("/api/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, name: name.trim(), icon, color }),
    });
    setName("");
    load();
  }

  async function removeCat(id: string) {
    if (!confirm("Arsipkan kategori ini?")) return;
    await fetch(`/api/categories?id=${id}`, { method: "DELETE" });
    load();
  }

  const filtered = cats.filter((c) => c.type === type);

  return (
    <div className="space-y-0 md:space-y-6">
      <section className="rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-10 text-white md:rounded-sheet md:p-8">
        <h1 className="text-2xl font-semibold lg:text-3xl">Kategori</h1>
        <p className="mt-0.5 text-sm text-white/80">
          Kelola kategori pemasukan dan pengeluaran pribadimu
        </p>
        <div className="glass mt-4 inline-flex rounded-full p-1">
          {(["expense", "income"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setType(t)}
              className={`h-9 rounded-full px-5 text-xs font-semibold transition ${
                type === t ? "bg-white text-ink" : "text-white/80"
              }`}
            >
              {t === "expense" ? "Pengeluaran" : "Pemasukan"}
            </button>
          ))}
        </div>
      </section>

      <div className="relative -mt-6 grid gap-6 rounded-t-sheet bg-surface px-4 pt-6 pb-32 shadow-sheet md:mt-0 md:rounded-none md:bg-transparent md:p-0 md:shadow-none lg:grid-cols-12">
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:col-span-8">
          {filtered.map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between rounded-tile bg-surface-2 p-4 md:bg-surface md:shadow-card dark:md:border dark:md:border-line"
            >
              <div className="flex items-center gap-3">
                <span
                  className="grid size-10 place-items-center rounded-full bg-surface md:bg-surface-2"
                  style={{ color: c.color }}
                >
                  <CategoryIcon name={c.icon} className="size-4.5" />
                </span>
                <span className="text-sm font-medium">{c.name}</span>
              </div>
              <button
                type="button"
                onClick={() => removeCat(c.id)}
                className="grid size-8 place-items-center rounded-full text-text-2 hover:text-negative"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          ))}
        </section>

        <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-4 dark:md:border dark:md:border-line">
          <h2 className="mb-4 text-lg font-semibold">Tambah Kategori</h2>
          <form onSubmit={addCategory} className="space-y-4">
            <input
              required
              placeholder="Nama kategori baru"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base"
            />
            <div>
              <p className="mb-1.5 text-label text-text-2">Warna</p>
              <div className="flex flex-wrap gap-2">
                {CATEGORY_PALETTE.map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => setColor(col)}
                    className={`size-8 rounded-full ${
                      color === col ? "ring-2 ring-ink ring-offset-2 dark:ring-white" : ""
                    }`}
                    style={{ backgroundColor: col }}
                  />
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-label text-text-2">Ikon</p>
              <div className="grid grid-cols-7 gap-1.5">
                {ICON_OPTIONS.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => setIcon(ic)}
                    className={`grid size-9 place-items-center rounded-xl ${
                      icon === ic ? "bg-ink text-on-ink dark:bg-white dark:text-ink" : "bg-surface-2 text-text-2"
                    }`}
                  >
                    <CategoryIcon name={ic} className="size-4" />
                  </button>
                ))}
              </div>
            </div>
            <button
              type="submit"
              className="flex h-12 w-full items-center justify-center gap-1.5 rounded-full bg-ink text-sm font-semibold text-on-ink dark:bg-white dark:text-ink"
            >
              <Plus className="size-4" />
              Simpan Kategori
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
