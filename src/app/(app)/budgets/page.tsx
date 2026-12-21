"use client";

import { useEffect, useState, useCallback } from "react";
import { Plus, Target, Trash2, AlertTriangle, PiggyBank, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Money } from "@/components/money";
import { CategoryIcon } from "@/components/category-icon";
import { toMonthPeriod, formatDateID, formatMonthYearFromPeriodID, shiftMonthPeriod } from "@/lib/format";
import { useApp } from "@/components/providers";

type BudgetRow = {
  id: string;
  categoryId: string | null;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  amount: number;
  spent: number;
  remaining: number;
  pct: number;
};

type GoalRow = {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  pct: number;
  deadline: string | null;
  color: string;
};

type CategoryOpt = { id: string; name: string };

export default function BudgetsPage() {
  const { refreshKey } = useApp();
  const [period, setPeriod] = useState(() => toMonthPeriod(new Date()));
  const [budgets, setBudgets] = useState<BudgetRow[]>([]);
  const [goals, setGoals] = useState<GoalRow[]>([]);
  const [cats, setCats] = useState<CategoryOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  // Budget form
  const [bCatId, setBCatId] = useState<string>("__total__");
  const [bAmount, setBAmount] = useState("");
  const [savingBudget, setSavingBudget] = useState(false);

  // Goal form
  const [gName, setGName] = useState("");
  const [gTarget, setGTarget] = useState("");
  const [gDeadline, setGDeadline] = useState("");
  const [savingGoal, setSavingGoal] = useState(false);

  // Dialog kontribusi tabungan (pengganti prompt)
  const [contributeGoalRow, setContributeGoalRow] = useState<GoalRow | null>(null);
  const [contributeAmount, setContributeAmount] = useState("");
  const [savingContribute, setSavingContribute] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch(`/api/budgets?period=${period}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setBudgets(data.budgets ?? []);
      setGoals(data.goals ?? []);
      setCats(data.expenseCategories ?? []);
      // Pilihan user tidak ditimpa; hanya perbaiki bila kategori terpilih
      // sudah tidak ada lagi (default tetap "__total__").
      setBCatId((prev) =>
        prev === "__total__" ||
        (data.expenseCategories ?? []).some((c: CategoryOpt) => c.id === prev)
          ? prev
          : "__total__"
      );
    } catch {
      setLoadError("Gagal memuat anggaran dan kategori. Periksa koneksi lalu coba lagi.");
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  async function saveBudget(e: React.FormEvent) {
    e.preventDefault();
    const num = Number(bAmount);
    if (!num || num <= 0) return;
    setSavingBudget(true);
    await fetch("/api/budgets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "upsert_budget",
        categoryId: bCatId === "__total__" ? null : bCatId || null,
        period,
        amount: num,
      }),
    });
    setBAmount("");
    setSavingBudget(false);
    load();
  }

  async function deleteBudget(id: string) {
    await fetch("/api/budgets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_budget", id }),
    });
    load();
  }

  async function saveGoal(e: React.FormEvent) {
    e.preventDefault();
    const num = Number(gTarget);
    if (!gName.trim() || !num || num <= 0) return;
    setSavingGoal(true);
    await fetch("/api/budgets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_goal",
        name: gName.trim(),
        targetAmount: num,
        deadline: gDeadline || null,
      }),
    });
    setGName("");
    setGTarget("");
    setGDeadline("");
    setSavingGoal(false);
    load();
  }

  async function submitContribute(e: React.FormEvent) {
    e.preventDefault();
    const num = Number(contributeAmount);
    if (!contributeGoalRow || !num || num <= 0) return;
    setSavingContribute(true);
    try {
      await fetch("/api/budgets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "contribute_goal",
          goalId: contributeGoalRow.id,
          amount: num,
        }),
      });
      setContributeGoalRow(null);
      setContributeAmount("");
      load();
    } finally {
      setSavingContribute(false);
    }
  }

  async function deleteGoal(id: string) {
    await fetch("/api/budgets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_goal", id }),
    });
    load();
  }

  const totalBudget = budgets.reduce((s, b) => s + b.amount, 0);
  const totalSpent = budgets.reduce((s, b) => s + b.spent, 0);

  return (
    <div className="space-y-0 md:space-y-6">
      <section className="rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-10 text-white md:rounded-sheet md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.02em] lg:text-3xl">
              Anggaran & Target Tabungan
            </h1>
            <p className="mt-0.5 text-sm text-white/80">
              Pantau batas pengeluaran bulanan (peringatan otomatis di 80% & 100%)
            </p>
          </div>
          <div className="glass flex h-10 items-center gap-1 rounded-full px-1.5 text-white">
            <button
              type="button"
              aria-label="Bulan sebelumnya"
              onClick={() => setPeriod((p) => shiftMonthPeriod(p, -1))}
              className="grid size-8 place-items-center rounded-full hover:bg-white/20"
            >
              <ChevronLeft className="size-4" />
            </button>
            <span className="min-w-32 text-center text-sm font-medium" aria-live="polite">
              {formatMonthYearFromPeriodID(period)}
            </span>
            <button
              type="button"
              aria-label="Bulan berikutnya"
              onClick={() => setPeriod((p) => shiftMonthPeriod(p, 1))}
              className="grid size-8 place-items-center rounded-full hover:bg-white/20"
            >
              <ChevronRight className="size-4" />
            </button>
            <input
              type="month"
              aria-label="Pilih bulan anggaran"
              value={period.slice(0, 7)}
              onChange={(e) => e.target.value && setPeriod(`${e.target.value}-01`)}
              className="h-8 w-9 cursor-pointer rounded-full bg-transparent text-transparent focus:outline-none [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-70 [&::-webkit-calendar-picker-indicator]:invert"
            />
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:max-w-lg">
          <div className="glass rounded-tile p-4">
            <p className="text-caption text-white/75">Total Anggaran</p>
            <Money value={totalBudget} className="mt-1 block text-xl" />
          </div>
          <div className="glass rounded-tile p-4">
            <p className="text-caption text-white/75">Terpakai</p>
            <Money value={totalSpent} className="mt-1 block text-xl" />
          </div>
        </div>
      </section>

      <div className="relative -mt-6 grid gap-6 rounded-t-sheet bg-surface px-4 pt-6 pb-32 shadow-sheet md:mt-0 md:rounded-none md:bg-transparent md:p-0 md:shadow-none lg:grid-cols-12">
        {/* Left: Category Budgets */}
        <section className="space-y-5 md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-7 dark:md:border dark:md:border-line">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Target className="size-5 text-accent" />
            Anggaran Per Kategori
          </h2>

          <form onSubmit={saveBudget} className="grid gap-2.5 sm:grid-cols-[1fr_1fr_auto]">
            <select
              value={bCatId}
              disabled={loading || !!loadError}
              aria-label="Kategori anggaran"
              onChange={(e) => setBCatId(e.target.value)}
              className="h-11 rounded-tile border border-line bg-surface-2 px-3 text-sm focus:border-accent focus:outline-none disabled:opacity-60"
            >
              {loading ? (
                <option value="__total__">Memuat kategori…</option>
              ) : (
                <>
                  <option value="__total__">Anggaran Total Bulanan</option>
                  {cats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </>
              )}
            </select>
            <input
              type="number"
              placeholder="Batas nominal (Rp)"
              value={bAmount}
              onChange={(e) => setBAmount(e.target.value)}
              className="h-11 rounded-tile border border-line bg-surface-2 px-3.5 text-sm tabular focus:border-accent focus:outline-none"
            />
            <button
              type="submit"
              disabled={savingBudget || loading || !!loadError}
              className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-ink px-5 text-xs font-semibold text-on-ink dark:bg-white dark:text-ink"
            >
              <Plus className="size-4" />
              Simpan
            </button>
          </form>

          {loadError ? (
            <div className="rounded-tile bg-negative/10 p-6 text-center text-sm text-negative" role="alert">
              <p>{loadError}</p>
              <button
                type="button"
                onClick={load}
                className="mt-3 h-9 rounded-full bg-ink px-4 text-xs font-semibold text-on-ink dark:bg-white dark:text-ink"
              >
                Coba lagi
              </button>
            </div>
          ) : loading ? (
            <div className="h-32 animate-pulse rounded-tile bg-surface-2" aria-label="Memuat anggaran" />
          ) : budgets.length === 0 ? (
            <div className="rounded-tile bg-surface-2 p-8 text-center text-sm text-text-2">
              <p className="font-semibold text-text">
                Belum ada anggaran untuk {formatMonthYearFromPeriodID(period)}
              </p>
              <p className="mt-1">
                Pilih kategori (atau Anggaran Total Bulanan), isi batas nominal, lalu
                tekan Simpan untuk mulai memantau pengeluaran bulan ini.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {budgets.map((b) => {
                const isOver = b.pct >= 100;
                const isWarn = b.pct >= 80 && !isOver;
                const barClass = isOver
                  ? "bg-negative"
                  : isWarn
                  ? "bg-warning"
                  : "bg-accent";
                return (
                  <div
                    key={b.id}
                    className="rounded-tile bg-surface-2 p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="grid size-9 place-items-center rounded-full bg-surface"
                          style={{ color: b.categoryColor }}
                        >
                          <CategoryIcon name={b.categoryIcon} className="size-4" />
                        </span>
                        <div>
                          <p className="text-sm font-semibold">{b.categoryName}</p>
                          <p className="text-caption text-text-2">
                            {isOver ? (
                              <span className="inline-flex items-center gap-1 font-medium text-negative">
                                <AlertTriangle className="size-3" /> Melewati batas{" "}
                                <Money value={Math.abs(b.remaining)} />
                              </span>
                            ) : (
                              <>
                                Sisa <Money value={b.remaining} className="text-text" />
                              </>
                            )}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-caption font-semibold ${
                            isOver
                              ? "bg-negative/10 text-negative"
                              : isWarn
                              ? "bg-warning/15 text-warning"
                              : "bg-surface text-text-2"
                          }`}
                        >
                          {Math.round(b.pct)}%
                        </span>
                        <button
                          type="button"
                          aria-label={`Hapus anggaran ${b.categoryName}`}
                          onClick={() => deleteBudget(b.id)}
                          className="grid size-8 place-items-center rounded-full text-text-2 hover:text-negative"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-surface">
                      <div
                        className={`h-full rounded-full transition-all ${barClass}`}
                        style={{ width: `${Math.min(100, b.pct)}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex justify-between text-caption text-text-2">
                      <span>
                        Terpakai: <Money value={b.spent} className="text-text" />
                      </span>
                      <span>
                        Batas: <Money value={b.amount} className="text-text" />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Savings Goals */}
        <section className="space-y-5 md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-5 dark:md:border dark:md:border-line">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <PiggyBank className="size-5 text-accent" />
            Target Tabungan
          </h2>

          <form onSubmit={saveGoal} className="space-y-2.5">
            <input
              type="text"
              placeholder="Nama target (mis. Dana Darurat, Liburan)"
              value={gName}
              onChange={(e) => setGName(e.target.value)}
              className="h-11 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-sm focus:border-accent focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="number"
                placeholder="Nominal target (Rp)"
                value={gTarget}
                onChange={(e) => setGTarget(e.target.value)}
                className="h-11 rounded-tile border border-line bg-surface-2 px-3.5 text-sm tabular focus:border-accent focus:outline-none"
              />
              <input
                type="date"
                aria-label="Tenggat target tabungan"
                value={gDeadline}
                onChange={(e) => setGDeadline(e.target.value)}
                className="h-11 rounded-tile border border-line bg-surface-2 px-3 text-sm focus:border-accent focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={savingGoal}
              className="h-11 w-full rounded-full bg-ink text-xs font-semibold text-on-ink dark:bg-white dark:text-ink"
            >
              + Tambah Target Tabungan
            </button>
          </form>

          <div className="space-y-3">
            {goals.length === 0 ? (
              <p className="rounded-tile bg-surface-2 p-6 text-center text-sm text-text-2">
                Belum ada target tabungan.
              </p>
            ) : (
              goals.map((g) => (
                <div key={g.id} className="rounded-tile bg-surface-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">{g.name}</p>
                      {g.deadline && (
                        <p className="text-caption text-text-2">
                          Tenggat: {formatDateID(g.deadline)}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => { setContributeGoalRow(g); setContributeAmount(""); }}
                        className="rounded-full bg-ink px-3 py-1 text-[11px] font-semibold text-on-ink dark:bg-white dark:text-ink"
                      >
                        + Nabung
                      </button>
                      <button
                        type="button"
                        aria-label={`Hapus target tabungan ${g.name}`}
                        onClick={() => deleteGoal(g.id)}
                        className="grid size-7 place-items-center rounded-full text-text-2 hover:text-negative"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface">
                    <div
                      className="h-full rounded-full bg-positive"
                      style={{ width: `${Math.min(100, g.pct)}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex justify-between text-caption text-text-2">
                    <Money value={g.currentAmount} className="text-text" />
                    <span>
                      {Math.round(g.pct)}% dari <Money value={g.targetAmount} />
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {contributeGoalRow && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
          onClick={() => setContributeGoalRow(null)}
        >
          <form
            onSubmit={submitContribute}
            className="w-full max-w-md space-y-4 rounded-t-sheet bg-surface p-6 sm:rounded-sheet dark:border dark:border-line"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`Tambah tabungan ${contributeGoalRow.name}`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">Tambah Tabungan</h3>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setContributeGoalRow(null)}
                className="grid size-9 place-items-center rounded-full bg-surface-2 text-text-2 hover:text-text"
              >
                <X className="size-4" />
              </button>
            </div>
            <p className="text-sm text-text-2">
              {contributeGoalRow.name}: terkumpul{" "}
              <Money value={contributeGoalRow.currentAmount} className="text-text" /> dari{" "}
              <Money value={contributeGoalRow.targetAmount} className="text-text" />
            </p>
            <div>
              <label htmlFor="contribute-amount" className="mb-1 block text-label text-text-2">
                Nominal kontribusi (Rp)
              </label>
              <input
                id="contribute-amount"
                type="number"
                inputMode="numeric"
                autoFocus
                min={1}
                placeholder="mis. 500000"
                value={contributeAmount}
                onChange={(e) => setContributeAmount(e.target.value)}
                className="h-12 w-full rounded-tile border border-line bg-surface-2 px-4 text-base tabular focus:border-accent focus:outline-none"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setContributeGoalRow(null)}
                className="h-12 flex-1 rounded-full bg-surface-2 text-sm font-semibold text-text-2"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingContribute || !Number(contributeAmount)}
                className="h-12 flex-1 rounded-full bg-ink text-sm font-semibold text-on-ink disabled:opacity-60 dark:bg-white dark:text-ink"
              >
                {savingContribute ? "Menyimpan..." : "Simpan Kontribusi"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
