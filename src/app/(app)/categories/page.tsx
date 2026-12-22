"use client";

import { useEffect, useState, useCallback } from "react";
import { Plus, Archive, ArchiveRestore, Pencil, X, ChevronUp, ChevronDown } from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import { CATEGORY_PALETTE } from "@/lib/format";
import { useApp } from "@/components/providers";

type Cat = { id: string; type: "income" | "expense"; name: string; icon: string; color: string; parentId?: string | null; sortOrder?: number };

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
  const { t } = useApp();
  const [cats, setCats] = useState<Cat[]>([]);
  const [archivedCats, setArchivedCats] = useState<Cat[]>([]);
  const [pageError, setPageError] = useState("");
  const [loading, setLoading] = useState(true);
  const [type, setType] = useState<"expense" | "income">("expense");
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState("");
  const [icon, setIcon] = useState("Tag");
  const [color, setColor] = useState<string>(CATEGORY_PALETTE[0]);

  // Dialog edit kategori
  const [editCat, setEditCat] = useState<Cat | null>(null);
  const [editName, setEditName] = useState("");
  const [editParentId, setEditParentId] = useState("");
  const [editIcon, setEditIcon] = useState("Tag");
  const [editColor, setEditColor] = useState<string>(CATEGORY_PALETTE[0]);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/categories?archived=1");
      if (res.ok) {
        const data = await res.json();
        setCats(data.categories ?? []);
        setArchivedCats(data.archivedCategories ?? []);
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
    setPageError("");
    const res = await fetch("/api/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, name: name.trim(), icon, color, parentId: parentId || null }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setPageError(data.error || "Gagal menyimpan kategori.");
      return;
    }
    setName("");
    setParentId("");
    load();
  }

  function openEdit(c: Cat) {
    setEditCat(c);
    setEditName(c.name);
    setEditParentId(c.parentId ?? "");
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
          parentId: editParentId || null,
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
    if (!confirm("Arsipkan kategori ini? Subkategorinya menjadi kategori utama.")) return;
    const res = await fetch(`/api/categories?id=${id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setPageError(data.error || "Gagal mengarsipkan kategori.");
      return;
    }
    load();
  }

  async function restoreCat(id: string) {
    const res = await fetch("/api/categories", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, archived: false }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setPageError(data.error || "Gagal memulihkan kategori.");
      return;
    }
    load();
  }

  // Urutan tampil: induk diikuti subkategorinya, masing-masing urut sortOrder.
  const ordered = (() => {
    const typed = cats.filter((c) => c.type === type);
    const roots = typed.filter((c) => !c.parentId);
    const out: Cat[] = [];
    for (const root of roots) {
      out.push(root);
      out.push(...typed.filter((c) => c.parentId === root.id));
    }
    // Subkategori yatim (induk terarsip) tetap tampil.
    for (const c of typed) if (!out.includes(c)) out.push(c);
    return out;
  })();

  async function moveCat(cat: Cat, dir: -1 | 1) {
    const siblings = cats.filter(
      (c) => c.type === cat.type && (c.parentId ?? null) === (cat.parentId ?? null)
    );
    const idx = siblings.findIndex((c) => c.id === cat.id);
    const swap = idx + dir;
    if (idx < 0 || swap < 0 || swap >= siblings.length) return;
    const ids = siblings.map((c) => c.id);
    [ids[idx], ids[swap]] = [ids[swap], ids[idx]];
    const res = await fetch("/api/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reorder", ids }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setPageError(data.error || "Gagal mengubah urutan kategori.");
      return;
    }
    load();
  }

  const filtered = ordered;

  return (
    <div className="space-y-0 md:space-y-6">
      <section className="rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-10 text-white md:rounded-sheet md:p-8">
        <h1 className="text-2xl font-semibold lg:text-3xl">{t("categoriesTitle")}</h1>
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

      <div className="relative -mt-6 grid grid-cols-1 gap-6 rounded-t-sheet bg-surface px-4 pt-6 pb-32 shadow-sheet md:mt-0 md:rounded-none md:bg-transparent md:p-0 md:shadow-none lg:grid-cols-12">
        <section className="@container grid auto-rows-fr content-start grid-cols-2 gap-3 sm:grid-cols-3 lg:col-span-8 xl:grid-cols-4">
          {loading &&
            [1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                aria-hidden="true"
                className="h-full min-h-[132px] animate-pulse rounded-tile bg-surface-2"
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
              className={`flex h-full min-h-[132px] min-w-0 flex-col gap-2.5 rounded-tile bg-surface-2 p-4 md:bg-surface md:shadow-card dark:md:border dark:md:border-line dark:md:shadow-none ${c.parentId ? "ring-1 ring-accent/35" : ""}`}
            >
              <div className="flex items-start justify-between gap-2">
                <span
                  className="grid size-10 shrink-0 place-items-center rounded-full bg-surface md:bg-surface-2"
                  style={{ color: c.color }}
                >
                  <CategoryIcon name={c.icon} className="size-4.5 shrink-0" />
                </span>
                {c.parentId && (
                  <span className="rounded-full bg-accent/10 px-2 py-0.5 text-[10px] font-semibold text-accent">
                    Sub
                  </span>
                )}
              </div>
              <span className="line-clamp-2 min-w-0 break-words text-sm font-medium leading-snug" title={c.name}>{c.name}</span>
              <div className="mt-auto flex shrink-0 flex-wrap justify-end gap-0.5 pt-1">
                <button type="button" onClick={() => moveCat(c, -1)} aria-label={`Naikkan urutan ${c.name}`} title="Naikkan urutan" className="grid size-10 shrink-0 place-items-center rounded-full text-text-2 hover:bg-surface-2 hover:text-text sm:size-8">
                  <ChevronUp className="size-4 sm:size-3.5" />
                </button>
                <button type="button" onClick={() => moveCat(c, 1)} aria-label={`Turunkan urutan ${c.name}`} title="Turunkan urutan" className="grid size-10 shrink-0 place-items-center rounded-full text-text-2 hover:bg-surface-2 hover:text-text sm:size-8">
                  <ChevronDown className="size-4 sm:size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(c)}
                  aria-label={`Edit kategori ${c.name}`}
                  title="Edit kategori"
                  className="grid size-10 shrink-0 place-items-center rounded-full text-text-2 hover:bg-surface-2 hover:text-text sm:size-8"
                >
                  <Pencil className="size-4 sm:size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => removeCat(c.id)}
                  aria-label={`Arsipkan kategori ${c.name}`}
                  title="Arsipkan kategori"
                  className="grid size-10 shrink-0 place-items-center rounded-full text-text-2 hover:bg-negative/10 hover:text-negative sm:size-8"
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
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Kategori induk (opsional)</span>
              <select value={parentId} onChange={(e) => setParentId(e.target.value)} className="h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base">
                <option value="">Tanpa induk (kategori utama)</option>
                {cats.filter((c) => c.type === type && !c.parentId).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
            {pageError && <p className="text-caption font-medium text-negative" role="alert">{pageError}</p>}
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

      {archivedCats.length > 0 && (
        <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card dark:md:border dark:md:border-line">
          <h2 className="mb-3 text-lg font-semibold">Kategori Terarsip</h2>
          <ul className="divide-y divide-line">
            {archivedCats.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-3">
                <span className="flex min-w-0 items-center gap-3 text-sm">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-2" style={{ color: c.color }}>
                    <CategoryIcon name={c.icon} className="size-4" />
                  </span>
                  {c.name}
                  <span className="text-caption text-text-2">{c.type === "expense" ? "Pengeluaran" : "Pemasukan"}</span>
                </span>
                <button type="button" onClick={() => restoreCat(c.id)} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-4 text-xs font-semibold text-text">
                  <ArchiveRestore className="size-3.5" /> Pulihkan
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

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
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Kategori induk</span>
              <select value={editParentId} onChange={(e) => setEditParentId(e.target.value)} className="h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base">
                <option value="">Tanpa induk (kategori utama)</option>
                {cats.filter((c) => c.type === editCat.type && !c.parentId && c.id !== editCat.id).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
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
