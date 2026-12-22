"use client";

import { useEffect, useState, useCallback } from "react";
import { Plus, Target, Trash2, AlertTriangle, PiggyBank, ChevronLeft, ChevronRight, X, Copy, TrendingUp } from "lucide-react";
import { Money } from "@/components/money";
import { getCached, setCached } from "@/lib/swr-cache";
import { CategoryIcon } from "@/components/category-icon";
import { toMonthPeriod, formatDateID, formatMonthYearFromPeriodID, shiftMonthPeriod } from "@/lib/format";
import { useApp } from "@/components/providers";
import { DateField, MonthField } from "@/components/date-field";

type BudgetRow = {
  id: string;
  categoryId: string | null;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  amount: number;
  baseAmount?: number;
  rolloverAmount?: number;
  rollover?: boolean;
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
  overTarget?: boolean;
  projection?: {
    avgMonthlyContribution: number;
    estimatedDate: string | null;
    monthsRemaining: number | null;
    reached: boolean;
  };
  contributions?: {
    id: string;
    amount: number;
    walletName: string | null;
    note: string | null;
    contributedAt: string;
  }[];
};

type CategoryOpt = { id: string; name: string; parentName?: string | null };
type WalletOpt = { id: string; name: string; balance: number };

export default function BudgetsPage() {
  const { refreshKey, t } = useApp();
  const [period, setPeriod] = useState<string | null>(null);
  const [budgets, setBudgets] = useState<BudgetRow[]>([]);
  const [summary, setSummary] = useState<{ totalBudget: number; totalSpent: number } | null>(null);
  const [formError, setFormError] = useState("");
  const [goals, setGoals] = useState<GoalRow[]>([]);
  const [cats, setCats] = useState<CategoryOpt[]>([]);
  const [wallets, setWallets] = useState<WalletOpt[]>([]);
  const [periodInfo, setPeriodInfo] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  // Budget form
  const [bCatId, setBCatId] = useState<string>("__total__");
  const [bAmount, setBAmount] = useState("");
  const [bRollover, setBRollover] = useState(false);
  const [copying, setCopying] = useState(false);
  const [copyMessage, setCopyMessage] = useState("");
  const [savingBudget, setSavingBudget] = useState(false);

  // Goal form
  const [gName, setGName] = useState("");
  const [gTarget, setGTarget] = useState("");
  const [gDeadline, setGDeadline] = useState("");
  const [savingGoal, setSavingGoal] = useState(false);

  // Dialog kontribusi tabungan (pengganti prompt)
  const [contributeGoalRow, setContributeGoalRow] = useState<GoalRow | null>(null);
  const [contributeAmount, setContributeAmount] = useState("");
  const [contributeWalletId, setContributeWalletId] = useState("");
  const [contributeError, setContributeError] = useState("");
  const [savingContribute, setSavingContribute] = useState(false);

  const load = useCallback(async () => {
    const cacheKey = `budgets:${period || "current"}`;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const cached = getCached<any>(cacheKey);
    if (cached) {
      setWallets(cached.wallets ?? []);
      setBudgets(cached.budgets ?? []);
      setSummary(cached.summary ?? null);
      setGoals(cached.goals ?? []);
      setCats(cached.expenseCategories ?? []);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setLoadError("");
    try {
      const res = await fetch(period ? `/api/budgets?period=${period}` : "/api/budgets");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setCached(cacheKey, data);
      if (!period && data.period) setPeriod(data.period);
      if (data.periodStart && data.periodEnd) {
        const start = new Date(data.periodStart);
        const end = new Date(new Date(data.periodEnd).getTime() - 86400000);
        setPeriodInfo(
          `Periode ${formatDateID(start)} – ${formatDateID(end)} (awal bulan tgl ${data.monthStartDay}, ${data.timezone})`
        );
      }
      setWallets(data.wallets ?? []);
      setBudgets(data.budgets ?? []);
      setSummary(data.summary ?? null);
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
      if (!cached) {
        setLoadError("Gagal memuat anggaran dan kategori. Periksa koneksi lalu coba lagi.");
      }
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  // Checkbox rollover mengikuti anggaran terpilih yang sudah ada.
  useEffect(() => {
    const existing = budgets.find(
      (b) => (b.categoryId ?? "__total__") === bCatId
    );
    setBRollover(Boolean(existing?.rollover));
  }, [bCatId, budgets]);

  async function saveBudget(e: React.FormEvent) {
    e.preventDefault();
    const num = Number(bAmount);
    if (!num || num <= 0 || !period) return;
    setSavingBudget(true);
    setFormError("");
    try {
      const res = await fetch("/api/budgets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "upsert_budget",
          categoryId: bCatId === "__total__" ? null : bCatId || null,
          period,
          amount: num,
          rollover: bRollover,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setFormError(data.error || "Gagal menyimpan anggaran.");
        return;
      }
      setBAmount("");
      load();
    } catch {
      setFormError("Terjadi kesalahan jaringan saat menyimpan anggaran.");
    } finally {
      setSavingBudget(false);
    }
  }

  async function deleteBudget(id: string) {
    await fetch("/api/budgets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_budget", id }),
    });
    load();
  }

  async function copyPrevious() {
    if (!period) return;
    setCopying(true);
    setCopyMessage("");
    setFormError("");
    try {
      const res = await fetch("/api/budgets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "copy_previous_budgets", period }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || "Gagal menyalin anggaran periode sebelumnya.");
        return;
      }
      setCopyMessage(
        `${data.copied} anggaran disalin dari periode sebelumnya` +
          (data.skipped ? `, ${data.skipped} dilewati karena sudah ada.` : ".")
      );
      load();
    } catch {
      setFormError("Terjadi kesalahan jaringan saat menyalin anggaran.");
    } finally {
      setCopying(false);
    }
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
    if (!contributeWalletId) {
      setContributeError("Pilih dompet sumber kontribusi.");
      return;
    }
    setSavingContribute(true);
    setContributeError("");
    try {
      const res = await fetch("/api/budgets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "contribute_goal",
          goalId: contributeGoalRow.id,
          amount: num,
          walletId: contributeWalletId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setContributeError(data.error || "Gagal menyimpan kontribusi.");
        return;
      }
      setContributeGoalRow(null);
      setContributeAmount("");
      load();
    } catch {
      setContributeError("Terjadi kesalahan jaringan.");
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

  // Header tidak dobel hitung: anggaran total adalah payung anggaran
  // per kategori, jadi keduanya tidak dijumlahkan.
  const totalRow = budgets.find((b) => b.categoryId === null);
  const totalBudget =
    summary?.totalBudget ??
    (totalRow ? totalRow.amount : budgets.reduce((s, b) => s + b.amount, 0));
  const totalSpent =
    summary?.totalSpent ??
    (totalRow ? totalRow.spent : budgets.reduce((s, b) => s + b.spent, 0));

  return (
    <div className="space-y-0 md:space-y-6">
      <section className="rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-10 text-white md:rounded-sheet md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.02em] lg:text-3xl">
              {t("budgetsTitle")}
            </h1>
            <p className="mt-0.5 text-sm text-white/80">
              Pantau batas pengeluaran bulanan (peringatan otomatis di 80% & 100%)
            </p>
            {periodInfo && <p className="mt-0.5 text-caption text-white/70">{periodInfo}</p>}
          </div>
          <div className="glass flex h-10 items-center gap-1 rounded-full px-1.5 text-white">
            <button
              type="button"
              aria-label="Bulan sebelumnya"
              onClick={() => period && setPeriod(shiftMonthPeriod(period, -1))}
              className="grid size-8 place-items-center rounded-full hover:bg-white/20"
            >
              <ChevronLeft className="size-4" />
            </button>
            <span className="min-w-32 text-center text-sm font-medium" aria-live="polite">
              {period ? formatMonthYearFromPeriodID(period) : "Memuat…"}
            </span>
            <button
              type="button"
              aria-label="Bulan berikutnya"
              onClick={() => period && setPeriod(shiftMonthPeriod(period, 1))}
              className="grid size-8 place-items-center rounded-full hover:bg-white/20"
            >
              <ChevronRight className="size-4" />
            </button>
            <MonthField
              ariaLabel="Pilih bulan anggaran"
              value={(period ?? toMonthPeriod(new Date())).slice(0, 7)}
              onChange={(v) => v && setPeriod(`${v}-01`)}
              className="grid size-8 place-items-center rounded-full text-white/80 hover:bg-white/20"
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
        {totalRow && budgets.length > 1 && (
          <p className="mt-2 text-caption text-white/75">
            Total di atas mengikuti Anggaran Total Bulanan; anggaran per kategori
            adalah rincian di dalamnya dan tidak dijumlahkan lagi.
          </p>
        )}
      </section>

      <div className="relative -mt-6 grid grid-cols-1 gap-6 rounded-t-sheet bg-surface px-4 pt-6 pb-32 shadow-sheet md:mt-0 md:rounded-none md:bg-transparent md:p-0 md:shadow-none lg:grid-cols-12">
        {/* Left: Category Budgets */}
        <section className="space-y-5 md:rounded-card md:bg-surface md:p-6 md:shadow-card lg:col-span-7 dark:md:border dark:md:border-line">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Target className="size-5 text-accent" />
            Anggaran Per Kategori
          </h2>

          <form onSubmit={saveBudget} className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_1fr_auto]">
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
                      {c.parentName ? `${c.parentName} › ${c.name}` : c.name}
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

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm text-text-2">
              <input
                type="checkbox"
                checked={bRollover}
                onChange={(e) => setBRollover(e.target.checked)}
                className="size-4 accent-accent"
              />
              Rollover: sisa periode lalu dibawa ke periode ini
            </label>
            <button
              type="button"
              onClick={copyPrevious}
              disabled={copying || !period}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-surface-2 px-4 text-xs font-semibold text-text disabled:opacity-60"
            >
              <Copy className="size-3.5" />
              {copying ? "Menyalin..." : "Salin anggaran periode lalu"}
            </button>
          </div>
          {copyMessage && (
            <p className="rounded-tile bg-positive/10 px-4 py-3 text-sm text-positive" role="status">
              {copyMessage}
            </p>
          )}

          {formError && (
            <p className="rounded-tile bg-negative/10 px-4 py-3 text-sm text-negative" role="alert">
              {formError}
            </p>
          )}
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
                Belum ada anggaran untuk {period ? formatMonthYearFromPeriodID(period) : "Memuat…"}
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
                        {b.rolloverAmount ? (
                          <> · termasuk rollover <Money value={b.rolloverAmount} className="text-text" /></>
                        ) : b.rollover ? (
                          <> · rollover aktif</>
                        ) : null}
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
              <DateField
                ariaLabel="Tenggat target tabungan"
                value={gDeadline}
                onChange={setGDeadline}
                allowClear
                className="h-11 rounded-tile border border-line bg-surface-2 px-3 text-sm"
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
                        onClick={() => { setContributeGoalRow(g); setContributeAmount(""); setContributeWalletId(wallets[0]?.id ?? ""); setContributeError(""); }}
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
                  {g.overTarget && (
                    <p className="mt-1.5 text-caption font-medium text-positive">
                      Target terlampaui sebesar{" "}
                      <Money value={g.currentAmount - g.targetAmount} />.
                    </p>
                  )}
                  {g.projection && !g.projection.reached && (
                    <p className="mt-1.5 flex items-start gap-1.5 text-caption text-text-2">
                      <TrendingUp className="mt-0.5 size-3.5 shrink-0 text-accent" />
                      {g.projection.estimatedDate ? (
                        <span>
                          Rata-rata nabung{" "}
                          <Money value={g.projection.avgMonthlyContribution} className="text-text" />
                          /bulan · estimasi tercapai{" "}
                          <span className="font-medium text-text">
                            {formatDateID(g.projection.estimatedDate)}
                          </span>
                        </span>
                      ) : (
                        <span>Belum ada kontribusi; proyeksi muncul setelah kontribusi pertama.</span>
                      )}
                    </p>
                  )}
                  {(g.contributions ?? []).length > 0 && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-caption font-semibold text-text-2">
                        Riwayat kontribusi ({g.contributions!.length})
                      </summary>
                      <ul className="mt-1.5 space-y-1 text-caption text-text-2">
                        {g.contributions!.map((c) => (
                          <li key={c.id} className="flex justify-between gap-2">
                            <span>
                              {formatDateID(c.contributedAt)}
                              {c.walletName ? ` · ${c.walletName}` : ""}
                              {c.note ? ` · ${c.note}` : ""}
                            </span>
                            <Money value={c.amount} className="text-text" />
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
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
            <div>
              <label htmlFor="contribute-wallet" className="mb-1 block text-label text-text-2">
                Dompet sumber (saldo akan berkurang)
              </label>
              <select
                id="contribute-wallet"
                value={contributeWalletId}
                onChange={(e) => setContributeWalletId(e.target.value)}
                className="h-12 w-full rounded-tile border border-line bg-surface-2 px-3.5 text-base focus:border-accent focus:outline-none"
              >
                <option value="">Pilih dompet</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
              {Number(contributeAmount) > 0 &&
                contributeGoalRow.currentAmount + Number(contributeAmount) >
                  contributeGoalRow.targetAmount && (
                  <p className="mt-1.5 text-caption text-text-2">
                    Kontribusi ini melampaui target sebesar{" "}
                    <Money
                      value={
                        contributeGoalRow.currentAmount +
                        Number(contributeAmount) -
                        contributeGoalRow.targetAmount
                      }
                      className="text-text"
                    />
                    . Tetap boleh disimpan.
                  </p>
                )}
            </div>
            {contributeError && (
              <p className="text-caption font-medium text-negative" role="alert">
                {contributeError}
              </p>
            )}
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
