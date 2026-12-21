"use client";

import { useEffect, useState, useCallback } from "react";
import { Plus, Archive, Pencil, X } from "lucide-react";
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
  const [loading, setLoading] = useState(true);
  const [type, setType] = useState<"expense" | "income">("expense");
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("Tag");
  const [color, setColor] = useState<string>(CATEGORY_PALETTE[0]);

  // Dialog edit kategori
  const [editCat, setEditCat] = useState<Cat | null>(null);
  const [editName, setEditName] = useState("");
  const [editIcon, setEditIcon] = useState("Tag");
  const [editColor, setEditColor] = useState<string>(CATEGORY_PALETTE[0]);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/categories");
      if (res.ok) {
        const data = await res.json();
        setCats(data.categories ?? []);
      }
    } finally {
      setLoading(false);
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

  function openEdit(c: Cat) {
    setEditCat(c);
    setEditName(c.name);
    setEditIcon(c.icon);
    setEditColor(c.color);
    setEditError("");
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editCat || !editName.trim()) return;
    setSavingEdit(true);
    setEditError("");
    try {
      const res = await fetch("/api/categories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editCat.id,
          name: editName.trim(),
          icon: editIcon,
          color: editColor,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setEditError(data.error || "Gagal menyimpan perubahan kategori.");
        return;
      }
      setEditCat(null);
      load();
    } catch {
      setEditError("Terjadi kesalahan jaringan.");
    } finally {
      setSavingEdit(false);
    }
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
        <section className="grid content-start grid-cols-2 gap-3 sm:grid-cols-3 lg:col-span-8">
          {loading &&
            [1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                aria-hidden="true"
                className="h-[72px] animate-pulse rounded-tile bg-surface-2"
              />
            ))}
          {loading && <span className="sr-only">Memuat kategori…</span>}
          {!loading && filtered.length === 0 && (
            <p className="col-span-full rounded-tile bg-surface-2 p-8 text-center text-sm text-text-2">
              Belum ada kategori {type === "expense" ? "pengeluaran" : "pemasukan"}.
              Tambahkan lewat formulir di samping.
            </p>
          )}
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
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() => openEdit(c)}
                  aria-label={`Edit kategori ${c.name}`}
                  title="Edit kategori"
                  className="grid size-8 place-items-center rounded-full text-text-2 hover:bg-surface-2 hover:text-text"
                >
                  <Pencil className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => removeCat(c.id)}
                  aria-label={`Arsipkan kategori ${c.name}`}
                  title="Arsipkan kategori"
                  className="grid size-8 place-items-center rounded-full text-text-2 hover:text-negative"
                >
                  <Archive className="size-3.5" />
                </button>
              </div>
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
                    aria-label={`Pilih warna ${col}`}
                    aria-pressed={color === col}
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
                    aria-label={`Pilih ikon ${ic}`}
                    aria-pressed={icon === ic}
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

      {editCat && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
          onClick={() => setEditCat(null)}
        >
          <form
            onSubmit={submitEdit}
            className="w-full max-w-md space-y-4 rounded-t-sheet bg-surface p-6 sm:rounded-sheet dark:border dark:border-line"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`Edit kategori ${editCat.name}`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">Edit Kategori</h3>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setEditCat(null)}
                className="grid size-9 place-items-center rounded-full bg-surface-2 text-text-2 hover:text-text"
              >
                <X className="size-4" />
              </button>
            </div>
            <div>
              <label htmlFor="edit-cat-name" className="mb-1 block text-label text-text-2">
                Nama kategori
              </label>
              <input
                id="edit-cat-name"
                required
                autoFocus
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <p className="mb-1.5 text-label text-text-2">Warna</p>
              <div className="flex flex-wrap gap-2">
                {CATEGORY_PALETTE.map((col) => (
                  <button
                    key={col}
                    type="button"
                    aria-label={`Pilih warna ${col}`}
                    aria-pressed={editColor === col}
                    onClick={() => setEditColor(col)}
                    className={`size-8 rounded-full ${
                      editColor === col ? "ring-2 ring-ink ring-offset-2 dark:ring-white" : ""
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
                    aria-label={`Pilih ikon ${ic}`}
                    aria-pressed={editIcon === ic}
                    onClick={() => setEditIcon(ic)}
                    className={`grid size-9 place-items-center rounded-xl ${
                      editIcon === ic
                        ? "bg-ink text-on-ink dark:bg-white dark:text-ink"
                        : "bg-surface-2 text-text-2"
                    }`}
                  >
                    <CategoryIcon name={ic} className="size-4" />
                  </button>
                ))}
              </div>
            </div>
            {editError && (
              <p className="text-caption font-medium text-negative" role="alert">
                {editError}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEditCat(null)}
                className="h-12 flex-1 rounded-full bg-surface-2 text-sm font-semibold text-text-2"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingEdit || !editName.trim()}
                className="h-12 flex-1 rounded-full bg-ink text-sm font-semibold text-on-ink disabled:opacity-60 dark:bg-white dark:text-ink"
              >
                {savingEdit ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
