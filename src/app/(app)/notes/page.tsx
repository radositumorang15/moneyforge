"use client";

import { useEffect, useState, useCallback } from "react";
import { BookOpen, Plus, Trash2, Pin, PinOff, Pencil, Search, X, Link2 } from "lucide-react";
import { DateField } from "@/components/date-field";
import { Money } from "@/components/money";
import { formatDateID } from "@/lib/format";
import { useApp } from "@/components/providers";

type NoteRow = {
  id: string;
  title: string;
  body: string;
  noteDate: string;
  pinned?: boolean;
  tags?: string[];
  transactionId?: string | null;
  linkedTransaction?: {
    id: string;
    type: string | null;
    amount: number | null;
    merchant: string | null;
    categoryName: string | null;
    walletName: string | null;
    occurredAt: string | null;
  } | null;
};

type TxnOption = {
  id: string;
  type: string;
  amount: number;
  merchant: string | null;
  categoryName: string;
  walletName: string;
  occurredAt: string;
};

function txnLabel(t: TxnOption): string {
  const sign = t.type === "expense" ? "-" : t.type === "income" ? "+" : "";
  return `${formatDateID(t.occurredAt)} · ${t.merchant || t.categoryName} · ${sign}Rp ${Math.round(t.amount).toLocaleString("id-ID")} · ${t.walletName}`;
}

function parseTags(raw: string): string[] {
  return raw
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 10);
}

export default function NotesPage() {
  const { t } = useApp();
  const [notes, setNotes] = useState<NoteRow[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [pinnedNew, setPinnedNew] = useState(false);
  const [noteDate, setNoteDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [transactionId, setTransactionId] = useState("");
  const [txnOptions, setTxnOptions] = useState<TxnOption[]>([]);
  const [pageError, setPageError] = useState("");
  const [search, setSearch] = useState("");

  // Dialog edit catatan
  const [editNote, setEditNote] = useState<NoteRow | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editTags, setEditTags] = useState("");
  const [editPinned, setEditPinned] = useState(false);
  const [editNoteDate, setEditNoteDate] = useState("");
  const [editTransactionId, setEditTransactionId] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const load = useCallback(async () => {
    const [res, tRes] = await Promise.all([
      fetch("/api/planning?kind=notes"),
      fetch("/api/transactions?limit=50"),
    ]);
    if (res.ok) setNotes((await res.json()).notes ?? []);
    if (tRes.ok) setTxnOptions((await tRes.json()).transactions ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function addNote(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setPageError("");
    const res = await fetch("/api/planning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_note",
        title: title.trim(),
        body: body.trim(),
        pinned: pinnedNew,
        tags: parseTags(tagsInput),
        noteDate,
        transactionId: transactionId || null,
      }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setPageError(data.error || "Gagal menyimpan catatan.");
      return;
    }
    setTitle("");
    setBody("");
    setTagsInput("");
    setPinnedNew(false);
    setTransactionId("");
    load();
  }

  async function updateNote(note: NoteRow, patch: Partial<NoteRow>) {
    const res = await fetch("/api/planning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_note",
        id: note.id,
        title: patch.title ?? note.title,
        body: patch.body ?? note.body,
        pinned: patch.pinned ?? note.pinned ?? false,
        tags: patch.tags ?? note.tags ?? [],
        noteDate: patch.noteDate ?? note.noteDate,
        transactionId:
          patch.transactionId !== undefined ? patch.transactionId : note.transactionId ?? null,
      }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setPageError(data.error || "Gagal memperbarui catatan.");
      return;
    }
    load();
  }

  function openEdit(n: NoteRow) {
    setEditNote(n);
    setEditTitle(n.title);
    setEditBody(n.body);
    setEditTags((n.tags ?? []).join(", "));
    setEditPinned(Boolean(n.pinned));
    setEditNoteDate(n.noteDate);
    setEditTransactionId(n.transactionId ?? "");
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editNote || !editTitle.trim() || !editBody.trim()) return;
    setSavingEdit(true);
    try {
      await updateNote(editNote, {
        title: editTitle.trim(),
        body: editBody.trim(),
        pinned: editPinned,
        tags: parseTags(editTags),
        noteDate: editNoteDate,
        transactionId: editTransactionId || null,
      });
      setEditNote(null);
    } finally {
      setSavingEdit(false);
    }
  }

  async function deleteNote(id: string) {
    await fetch("/api/planning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_note", id }),
    });
    load();
  }

  const q = search.trim().toLowerCase();
  const visibleNotes = notes
    .filter(
      (n) =>
        !q ||
        n.title.toLowerCase().includes(q) ||
        n.body.toLowerCase().includes(q) ||
        (n.tags ?? []).some((t) => t.toLowerCase().includes(q))
    )
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));

  return (
    <div className="space-y-0 md:space-y-6">
      <section className="rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-10 text-white md:rounded-sheet md:p-8">
        <h1 className="text-2xl font-semibold lg:text-3xl">{t("notesTitle")}</h1>
        <p className="mt-0.5 text-sm text-white/80">
          Jurnal bulanan, rencana belanja, dan evaluasi finansial pribadi
        </p>
      </section>

      <div className="relative -mt-6 grid grid-cols-1 gap-6 rounded-t-sheet bg-surface px-4 pt-6 pb-32 shadow-sheet md:mt-0 md:rounded-none md:bg-transparent md:p-0 md:shadow-none lg:grid-cols-12">
        <section className="space-y-3 lg:col-span-8">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-text-2" />
            <input
              type="search"
              aria-label="Cari catatan"
              placeholder="Cari judul, isi, atau label catatan..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-11 w-full rounded-full border border-line bg-surface-2 pl-10 pr-4 text-sm focus:border-accent focus:bg-surface focus:outline-none"
            />
          </div>
          {visibleNotes.length === 0 ? (
            <div className="rounded-card bg-surface-2 p-10 text-center text-sm text-text-2 md:bg-surface md:shadow-card">
              {notes.length === 0
                ? "Belum ada catatan keuangan. Tulis rencana bulananmu di samping."
                : `Tidak ada catatan yang cocok dengan "${search}". Coba kata kunci lain.`}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {visibleNotes.map((n) => (
                <article
                  key={n.id}
                  className="min-w-0 rounded-card bg-surface-2 p-5 md:bg-surface md:shadow-card dark:md:border dark:md:border-line dark:md:shadow-none"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-caption text-text-2">{formatDateID(n.noteDate)}</p>
                      <h3 className="mt-0.5 break-words font-semibold">{n.title}</h3>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        onClick={() => updateNote(n, { pinned: !n.pinned })}
                        aria-label={n.pinned ? `Lepas sematan catatan ${n.title}` : `Sematkan catatan ${n.title}`}
                        aria-pressed={Boolean(n.pinned)}
                        title={n.pinned ? "Lepas sematan" : "Sematkan di atas"}
                        className={`grid size-10 place-items-center rounded-full hover:bg-surface-2 sm:size-8 ${
                          n.pinned ? "text-accent" : "text-text-2 hover:text-text"
                        }`}
                      >
                        {n.pinned ? <PinOff className="size-4 sm:size-3.5" /> : <Pin className="size-4 sm:size-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(n)}
                        aria-label={`Edit catatan ${n.title}`}
                        title="Edit catatan"
                        className="grid size-10 place-items-center rounded-full text-text-2 hover:bg-surface-2 hover:text-text sm:size-8"
                      >
                        <Pencil className="size-4 sm:size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteNote(n.id)}
                        aria-label={`Hapus catatan ${n.title}`}
                        title="Hapus catatan"
                        className="grid size-10 place-items-center rounded-full text-text-2 hover:bg-negative/10 hover:text-negative sm:size-8"
                      >
                        <Trash2 className="size-4 sm:size-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-text-2">{n.body}</p>
                  {n.linkedTransaction && (
                    <p className="mt-2.5 flex items-center gap-1.5 rounded-tile bg-surface-2 px-3 py-2 text-caption text-text-2 md:bg-surface-2">
                      <Link2 className="size-3.5 shrink-0 text-accent" />
                      <span>
                        Terhubung: {n.linkedTransaction.merchant || n.linkedTransaction.categoryName || "Transaksi"}
                        {n.linkedTransaction.amount != null && (
                          <> · <Money value={n.linkedTransaction.type === "expense" ? -n.linkedTransaction.amount : n.linkedTransaction.amount} className="text-text" /></>
                        )}
                        {n.linkedTransaction.walletName ? ` · ${n.linkedTransaction.walletName}` : ""}
                        {n.linkedTransaction.occurredAt ? ` · ${formatDateID(n.linkedTransaction.occurredAt)}` : ""}
                      </span>
                    </p>
                  )}
                  {(n.pinned || (n.tags ?? []).length > 0) && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {n.pinned && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2.5 py-0.5 text-caption font-semibold text-accent">
                          <Pin className="size-3" /> Disematkan
                        </span>
                      )}
                      {(n.tags ?? []).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setSearch(t)}
                          className="rounded-full bg-surface-2 px-2.5 py-0.5 text-caption font-medium text-text-2 hover:text-text md:bg-surface-2"
                        >
                          #{t}
                        </button>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-4 dark:md:border dark:md:border-line">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold">
            <BookOpen className="size-5 text-accent" /> Tulis Catatan
          </h2>
          <form onSubmit={addNote} className="space-y-3.5">
            <input
              required
              placeholder="Judul catatan"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base"
            />
            <textarea
              required
              rows={5}
              placeholder="Tulis rencana belanja, evaluasi bulan ini, dll..."
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full rounded-tile border border-line bg-surface-2 p-4 text-base focus:border-accent focus:outline-none"
            />
            <input
              type="text"
              aria-label="Label catatan, pisahkan dengan koma"
              placeholder="Label, pisahkan koma (mis. anggaran, liburan)"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base focus:border-accent focus:outline-none"
            />
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Tanggal catatan</span>
              <DateField value={noteDate} onChange={setNoteDate} ariaLabel="Tanggal catatan" className="h-12 rounded-tile border border-line bg-surface-2 px-4 text-base" />
            </label>
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Hubungkan ke transaksi (opsional)</span>
              <select value={transactionId} onChange={(e) => setTransactionId(e.target.value)} className="h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base">
                <option value="">Tanpa tautan transaksi</option>
                {txnOptions.map((t) => (
                  <option key={t.id} value={t.id}>{txnLabel(t)}</option>
                ))}
              </select>
            </label>
            {pageError && <p className="text-caption font-medium text-negative" role="alert">{pageError}</p>}
            <label className="flex items-center gap-2 text-sm text-text-2">
              <input
                type="checkbox"
                checked={pinnedNew}
                onChange={(e) => setPinnedNew(e.target.checked)}
                className="size-4 accent-accent"
              />
              Sematkan di atas
            </label>
            <button
              type="submit"
              className="flex h-12 w-full items-center justify-center gap-1.5 rounded-full bg-ink text-sm font-semibold text-on-ink dark:bg-white dark:text-ink"
            >
              <Plus className="size-4" /> Simpan Catatan
            </button>
          </form>
        </section>
      </div>

      {editNote && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
          onClick={() => setEditNote(null)}
        >
          <form
            onSubmit={submitEdit}
            className="w-full max-w-md space-y-3.5 rounded-t-sheet bg-surface p-6 sm:rounded-sheet dark:border dark:border-line"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`Edit catatan ${editNote.title}`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">Edit Catatan</h3>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setEditNote(null)}
                className="grid size-9 place-items-center rounded-full bg-surface-2 text-text-2 hover:text-text"
              >
                <X className="size-4" />
              </button>
            </div>
            <input
              required
              aria-label="Judul catatan"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base focus:border-accent focus:outline-none"
            />
            <textarea
              required
              rows={5}
              aria-label="Isi catatan"
              value={editBody}
              onChange={(e) => setEditBody(e.target.value)}
              className="w-full rounded-tile border border-line bg-surface-2 p-4 text-base focus:border-accent focus:outline-none"
            />
            <input
              type="text"
              aria-label="Label catatan, pisahkan dengan koma"
              placeholder="Label, pisahkan koma (mis. anggaran, liburan)"
              value={editTags}
              onChange={(e) => setEditTags(e.target.value)}
              className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base focus:border-accent focus:outline-none"
            />
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Tanggal catatan</span>
              <DateField value={editNoteDate} onChange={setEditNoteDate} ariaLabel="Tanggal catatan" className="h-12 rounded-tile border border-line bg-surface-2 px-4 text-base" />
            </label>
            <label className="block">
              <span className="mb-1 block text-label text-text-2">Hubungkan ke transaksi (opsional)</span>
              <select value={editTransactionId} onChange={(e) => setEditTransactionId(e.target.value)} className="h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base">
                <option value="">Tanpa tautan transaksi</option>
                {txnOptions.map((t) => (
                  <option key={t.id} value={t.id}>{txnLabel(t)}</option>
                ))}
                {editTransactionId && !txnOptions.some((t) => t.id === editTransactionId) && (
                  <option value={editTransactionId}>Transaksi tertaut saat ini</option>
                )}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm text-text-2">
              <input
                type="checkbox"
                checked={editPinned}
                onChange={(e) => setEditPinned(e.target.checked)}
                className="size-4 accent-accent"
              />
              Sematkan di atas
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEditNote(null)}
                className="h-12 flex-1 rounded-full bg-surface-2 text-sm font-semibold text-text-2"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingEdit}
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
