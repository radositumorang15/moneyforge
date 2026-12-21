"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { MAX_TAGS, MAX_TAG_LENGTH, normalizeTags } from "@/lib/planning-math";

/**
 * Input tag berbentuk chip: ketik lalu Enter/koma untuk menambah,
 * klik x untuk menghapus. Batas sama dengan validasi server
 * (maks 10 tag, maks 30 karakter, unik tidak peka huruf).
 */
export function TagInput({
  tags,
  onChange,
  placeholder = "Tambah tag lalu tekan Enter (mis. liburan)",
  className = "",
}: {
  tags: string[];
  onChange: (tags: string[]) => void;
  placeholder?: string;
  className?: string;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  function commit(raw: string) {
    const value = raw.trim().replace(/,$/, "").trim();
    if (!value) return;
    if (value.length > MAX_TAG_LENGTH) {
      setError(`Tag maksimal ${MAX_TAG_LENGTH} karakter.`);
      return;
    }
    const next = normalizeTags([...tags, value]);
    if (next === null) {
      setError(`Maksimal ${MAX_TAGS} tag.`);
      return;
    }
    setError("");
    onChange(next);
    setDraft("");
  }

  return (
    <div>
      <div
        className={`flex min-h-12 flex-wrap items-center gap-1.5 rounded-tile border border-line bg-surface px-3 py-2 focus-within:border-accent ${className}`}
      >
        {tags.map((tag) => (
          <span
            key={tag.toLowerCase()}
            className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2.5 py-1 text-caption font-semibold text-accent"
          >
            #{tag}
            <button
              type="button"
              aria-label={`Hapus tag ${tag}`}
              onClick={() => onChange(tags.filter((t) => t !== tag))}
              className="grid size-4 place-items-center rounded-full hover:bg-accent/20"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
        <input
          type="text"
          value={draft}
          disabled={tags.length >= MAX_TAGS}
          placeholder={tags.length >= MAX_TAGS ? "Batas tag tercapai" : placeholder}
          aria-label="Tambah tag"
          onChange={(e) => {
            const v = e.target.value;
            if (v.endsWith(",")) commit(v);
            else setDraft(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit(draft);
            } else if (e.key === "Backspace" && !draft && tags.length > 0) {
              onChange(tags.slice(0, -1));
            }
          }}
          onBlur={() => commit(draft)}
          className="min-w-36 flex-1 bg-transparent text-base outline-none placeholder:text-text-2"
        />
      </div>
      {error && (
        <p className="mt-1 text-caption font-medium text-negative" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
