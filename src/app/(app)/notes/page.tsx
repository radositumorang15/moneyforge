"use client";

import { useEffect, useState, useCallback } from "react";
import { BookOpen, Plus, Trash2 } from "lucide-react";
import { formatDateID } from "@/lib/format";

type NoteRow = {
  id: string;
  title: string;
  body: string;
  noteDate: string;
};

export default function NotesPage() {
  const [notes, setNotes] = useState<NoteRow[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/planning?kind=notes");
    if (res.ok) setNotes((await res.json()).notes ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function addNote(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    await fetch("/api/planning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_note",
        title: title.trim(),
        body: body.trim(),
      }),
    });
    setTitle("");
    setBody("");
    load();
  }

  async function deleteNote(id: string) {
    await fetch("/api/planning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_note", id }),
    });
    load();
  }

  return (
    <div className="space-y-0 md:space-y-6">
      <section className="rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-10 text-white md:rounded-sheet md:p-8">
        <h1 className="text-2xl font-semibold lg:text-3xl">Catatan Keuangan</h1>
        <p className="mt-0.5 text-sm text-white/80">
          Jurnal bulanan, rencana belanja, dan evaluasi finansial pribadi
        </p>
      </section>

      <div className="relative -mt-6 grid gap-6 rounded-t-sheet bg-surface px-4 pt-6 pb-32 shadow-sheet md:mt-0 md:rounded-none md:bg-transparent md:p-0 md:shadow-none lg:grid-cols-12">
        <section className="space-y-3 lg:col-span-8">
          {notes.length === 0 ? (
            <div className="rounded-card bg-surface-2 p-10 text-center text-sm text-text-2 md:bg-surface md:shadow-card">
              Belum ada catatan keuangan. Tulis rencana bulananmu di samping.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {notes.map((n) => (
                <article
                  key={n.id}
                  className="rounded-card bg-surface-2 p-5 md:bg-surface md:shadow-card dark:md:border dark:md:border-line"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-caption text-text-2">{formatDateID(n.noteDate)}</p>
                      <h3 className="mt-0.5 font-semibold">{n.title}</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteNote(n.id)}
                      className="grid size-8 place-items-center rounded-full text-text-2 hover:text-negative"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-text-2">{n.body}</p>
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
            <button
              type="submit"
              className="flex h-12 w-full items-center justify-center gap-1.5 rounded-full bg-ink text-sm font-semibold text-on-ink dark:bg-white dark:text-ink"
            >
              <Plus className="size-4" /> Simpan Catatan
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
