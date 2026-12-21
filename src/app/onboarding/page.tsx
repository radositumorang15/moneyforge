"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Check, CreditCard, Flame, Landmark, MoreHorizontal, Smartphone, Wallet } from "lucide-react";
import { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES, formatMoneyText } from "@/lib/format";
import { DayPicker } from "@/components/day-picker";

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [currency, setCurrency] = useState<"IDR" | "USD" | "SGD" | "MYR">("IDR");
  const [monthStartDay, setMonthStartDay] = useState(1);
  const [walletName, setWalletName] = useState("BCA Utama");
  const [walletType, setWalletType] = useState<"bank" | "ewallet" | "cash" | "credit_card" | "other">("bank");
  const [openingBalance, setOpeningBalance] = useState("0");
  const [expenseCats, setExpenseCats] = useState<string[]>(
    DEFAULT_EXPENSE_CATEGORIES.map((c) => c.name)
  );
  const [incomeCats, setIncomeCats] = useState<string[]>(
    DEFAULT_INCOME_CATEGORIES.map((c) => c.name)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function finish() {
    setError("");
    setSaving(true);
    try {
      const res = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currency,
          monthStartDay,
          walletName: walletName.trim() || "Dompet Utama",
          walletType,
          openingBalance: Number(openingBalance) || 0,
          expenseCategories: expenseCats,
          incomeCategories: incomeCats,
        }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(
          data?.error ||
            `Gagal menyelesaikan pengaturan awal (server ${res.status}). Coba lagi.`
        );
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Terjadi kesalahan jaringan");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col justify-between bg-hero px-5 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(env(safe-area-inset-bottom)+1.5rem)] text-white">
      {/* Header */}
      <div className="mx-auto flex w-full max-w-lg items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="grid size-9 place-items-center rounded-xl bg-white/15 backdrop-blur-md">
            <Flame className="size-4.5" />
          </span>
          <span className="font-semibold">Duitku</span>
        </div>
        <div className="flex gap-1.5">
          {[1, 2, 3].map((s) => (
            <span
              key={s}
              className={`h-1.5 rounded-full transition-all ${
                s === step ? "w-8 bg-white" : s < step ? "w-4 bg-white/70" : "w-4 bg-white/25"
              }`}
            />
          ))}
        </div>
      </div>

      {/* Main Card */}
      <div className="mx-auto my-8 w-full max-w-lg overflow-y-auto">
        {step === 1 && (
          <div className="space-y-6">
            <div>
              <p className="text-caption font-medium text-white/80">Langkah 1 dari 3</p>
              <h1 className="mt-2 text-[36px] font-medium leading-[1.1] tracking-[-0.03em] sm:text-5xl">
                Pilih Mata Uang & Awal Bulan
              </h1>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {(
                [
                  { code: "IDR", label: "Rupiah (Rp)", desc: "Indonesia" },
                  { code: "USD", label: "US Dollar ($)", desc: "Global" },
                  { code: "SGD", label: "Singapore (S$)", desc: "Singapura" },
                  { code: "MYR", label: "Ringgit (RM)", desc: "Malaysia" },
                ] as const
              ).map((c) => (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => setCurrency(c.code)}
                  className={`rounded-card p-4 text-left transition ${
                    currency === c.code
                      ? "bg-white text-ink shadow-float"
                      : "glass text-white hover:bg-white/20"
                  }`}
                >
                  <p className="text-base font-semibold">{c.code}</p>
                  <p className={`text-caption ${currency === c.code ? "text-neutral-500" : "text-white/75"}`}>
                    {c.label}
                  </p>
                </button>
              ))}
            </div>

            <div className="glass rounded-card p-4">
              <DayPicker
                value={monthStartDay}
                onChange={setMonthStartDay}
                variant="hero"
                label="Tanggal awal periode bulanan (tanggal gajian)"
              />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div>
              <p className="text-caption font-medium text-white/80">Langkah 2 dari 3</p>
              <h1 className="mt-2 text-[36px] font-medium leading-[1.1] tracking-[-0.03em] sm:text-5xl">
                Buat Dompet Pertamamu
              </h1>
            </div>

            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
              {(
                [
                  { id: "bank", label: "Bank", icon: Landmark },
                  { id: "ewallet", label: "E-Wallet", icon: Smartphone },
                  { id: "cash", label: "Tunai", icon: Wallet },
                  { id: "credit_card", label: "Kartu Kredit", icon: CreditCard },
                  { id: "other", label: "Lainnya", icon: MoreHorizontal },
                ] as const
              ).map((w) => {
                const Icon = w.icon;
                const active = walletType === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      setWalletType(w.id);
                      if (w.id === "ewallet") setWalletName("GoPay");
                      if (w.id === "cash") setWalletName("Dompet Tunai");
                      if (w.id === "bank") setWalletName("BCA Utama");
                      if (w.id === "credit_card") setWalletName("Kartu Kredit");
                      if (w.id === "other") setWalletName("Dompet Lainnya");
                    }}
                    className={`flex flex-col items-center gap-2 rounded-card p-4 transition ${
                      active ? "bg-white text-ink shadow-float" : "glass text-white"
                    }`}
                  >
                    <Icon className="size-5" />
                    <span className="text-sm font-semibold">{w.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="glass space-y-4 rounded-card p-5">
              <div>
                <label className="block text-label text-white/85">Nama Dompet</label>
                <input
                  type="text"
                  value={walletName}
                  onChange={(e) => setWalletName(e.target.value)}
                  placeholder="mis. BCA, Mandiri, GoPay, OVO"
                  className="mt-1.5 h-12 w-full rounded-tile bg-white/15 px-4 text-base text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/50"
                />
              </div>
              <div>
                <label className="block text-label text-white/85">
                  Saldo Awal ({currency})
                </label>
                <input
                  type="number"
                  min={0}
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                  className="mt-1.5 h-12 w-full rounded-tile bg-white/15 px-4 text-lg font-semibold tabular text-white focus:outline-none focus:ring-2 focus:ring-white/50"
                />
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <div>
              <p className="text-caption font-medium text-white/80">Langkah 3 dari 3</p>
              <h1 className="mt-2 text-[36px] font-medium leading-[1.1] tracking-[-0.03em] sm:text-5xl">
                Pilih Kategori Bawaan
              </h1>
              <p className="mt-2 text-sm text-white/85">
                Centang kategori yang ingin disiapkan. Kategori bisa ditambah,
                diubah, atau diarsipkan kapan saja di menu Kategori.
              </p>
            </div>

            <div className="glass space-y-4 rounded-card p-5">
              <div>
                <p className="mb-2 text-sm font-semibold">
                  Pengeluaran ({expenseCats.length}/{DEFAULT_EXPENSE_CATEGORIES.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {DEFAULT_EXPENSE_CATEGORIES.map((c) => {
                    const active = expenseCats.includes(c.name);
                    return (
                      <button
                        key={c.name}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setExpenseCats(
                            active
                              ? expenseCats.filter((n) => n !== c.name)
                              : [...expenseCats, c.name]
                          )
                        }
                        className={`rounded-full px-3 py-1.5 text-caption font-medium transition ${
                          active ? "bg-white text-ink" : "bg-white/15 text-white/70"
                        }`}
                      >
                        {active ? "✓ " : ""}{c.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <p className="mb-2 text-sm font-semibold">
                  Pemasukan ({incomeCats.length}/{DEFAULT_INCOME_CATEGORIES.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {DEFAULT_INCOME_CATEGORIES.map((c) => {
                    const active = incomeCats.includes(c.name);
                    return (
                      <button
                        key={c.name}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setIncomeCats(
                            active
                              ? incomeCats.filter((n) => n !== c.name)
                              : [...incomeCats, c.name]
                          )
                        }
                        className={`rounded-full px-3 py-1.5 text-caption font-medium transition ${
                          active ? "bg-white text-ink" : "bg-white/15 text-white/70"
                        }`}
                      >
                        {active ? "✓ " : ""}{c.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              {(expenseCats.length === 0 || incomeCats.length === 0) && (
                <p className="text-caption text-white/85" role="alert">
                  Kamu belum memilih kategori{" "}
                  {expenseCats.length === 0 && incomeCats.length === 0
                    ? "pengeluaran dan pemasukan"
                    : expenseCats.length === 0
                      ? "pengeluaran"
                      : "pemasukan"}
                  . Transaksi membutuhkan kategori — kamu bisa membuatnya
                  sendiri nanti di menu Kategori.
                </p>
              )}
            </div>

            <div className="glass space-y-3 rounded-card p-5 text-sm">
              <div className="flex justify-between">
                <span className="text-white/75">Mata Uang</span>
                <span className="font-semibold">{currency}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/75">Awal Periode</span>
                <span className="font-semibold">Tanggal {monthStartDay}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/75">Dompet Pertama</span>
                <span className="font-semibold">{walletName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/75">Saldo Awal</span>
                <span className="font-semibold tabular">
                  {formatMoneyText(Number(openingBalance || 0), currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/75">Kategori Dipilih</span>
                <span className="font-semibold">
                  {expenseCats.length + incomeCats.length} kategori
                </span>
              </div>
            </div>

            {error && (
              <p className="rounded-tile bg-black/30 px-4 py-2 text-sm text-white">
                {error}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Bottom Action Pill (exact match to screenshot onboarding button!) */}
      <div className="mx-auto flex w-full max-w-lg items-center gap-2.5">
        {step > 1 && (
          <button
            type="button"
            onClick={() => setStep(step - 1)}
            className="glass h-13 rounded-full px-5 text-sm font-medium text-white"
          >
            Kembali
          </button>
        )}
        <button
          type="button"
          disabled={saving}
          onClick={() => (step < 3 ? setStep(step + 1) : finish())}
          className="flex h-13 flex-1 items-center justify-center rounded-full bg-white px-6 text-sm font-semibold text-ink shadow-float transition active:scale-[0.98] disabled:opacity-70"
        >
          {step < 3 ? "Lanjutkan" : saving ? "Menyiapkan..." : "Mulai Pakai Duitku"}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => (step < 3 ? setStep(step + 1) : finish())}
          aria-label="Lanjut"
          className="grid size-13 shrink-0 place-items-center rounded-full bg-white text-ink shadow-float transition active:scale-[0.98]"
        >
          {step < 3 ? <ArrowRight className="size-5" /> : <Check className="size-5" />}
        </button>
      </div>
    </div>
  );
}
