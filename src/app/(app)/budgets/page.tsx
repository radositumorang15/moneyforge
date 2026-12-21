"use client";

import { useEffect, useState, useCallback } from "react";
import { Plus, Target, Trash2, AlertTriangle, PiggyBank } from "lucide-react";
import { Money } from "@/components/money";
import { CategoryIcon } from "@/components/category-icon";
import { toMonthPeriod, formatDateID } from "@/lib/format";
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

  // Budget form
  const [bCatId, setBCatId] = useState<string>("");
  const [bAmount, setBAmount] = useState("");
  const [savingBudget, setSavingBudget] = useState(false);

  // Goal form
  const [gName, setGName] = useState("");
  const [gTarget, setGTarget] = useState("");
  const [gDeadline, setGDeadline] = useState("");
  const [savingGoal, setSavingGoal] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/budgets?period=${period}`);
      if (res.ok) {
        const data = await res.json();
        setBudgets(data.budgets ?? []);
        setGoals(data.goals ?? []);
        setCats(data.expenseCategories ?? []);
        if (!bCatId && data.expenseCategories?.length > 0) {
          setBCatId(data.expenseCategories[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [period, bCatId]);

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

  async function contributeGoal(goalId: string) {
    const val = prompt("Masukkan nominal kontribusi tabungan (Rp):");
    const num = Number(val);
    if (!num || num <= 0) return;
    await fetch("/api/budgets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "contribute_goal", goalId, amount: num }),
    });
    load();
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
          <input
            type="month"
            value={period.slice(0, 7)}
            onChange={(e) => setPeriod(`${e.target.value}-01`)}
            className="glass h-10 rounded-full px-4 text-sm font-medium text-white focus:outline-none"
          />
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
              onChange={(e) => setBCatId(e.target.value)}
              className="h-11 rounded-tile border border-line bg-surface-2 px-3 text-sm focus:border-accent focus:outline-none"
            >
              <option value="__total__">Anggaran Total Bulanan</option>
              {cats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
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
              disabled={savingBudget}
              className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-ink px-5 text-xs font-semibold text-on-ink dark:bg-white dark:text-ink"
            >
              <Plus className="size-4" />
              Simpan
            </button>
          </form>

          {loading ? (
            <div className="h-32 animate-pulse rounded-tile bg-surface-2" />
          ) : budgets.length === 0 ? (
            <div className="rounded-tile bg-surface-2 p-8 text-center text-sm text-text-2">
              Belum ada anggaran untuk bulan ini. Tambahkan batas kategori di atas.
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
                        onClick={() => contributeGoal(g.id)}
                        className="rounded-full bg-ink px-3 py-1 text-[11px] font-semibold text-on-ink dark:bg-white dark:text-ink"
                      >
                        + Nabung
                      </button>
                      <button
                        type="button"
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
    </div>
  );
}
