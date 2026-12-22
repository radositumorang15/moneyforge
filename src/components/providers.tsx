"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
} from "react";
import {
  normalizeDateFormat,
  setActiveDatePreference,
  type DateFormatPref,
} from "@/lib/format";
import { invalidateCache } from "@/lib/swr-cache";
import { normalizeLanguage, translate, type I18nKey, type Language } from "@/lib/i18n";
import { loadPinConfig } from "@/lib/pin";
import {
  listQueuedTransactions,
  syncQueuedTransactions,
  type QueuedTransaction,
} from "@/lib/offline-queue";

export type ClientUser = {
  id: string;
  email: string;
  name: string;
  currency: string;
  timezone: string;
  monthStartDay: number;
  theme: string;
  privacyMode: boolean;
  onboardingCompleted: boolean;
  emailVerified?: boolean;
  emailVerifiedAt?: string | null;
  hasPassword?: boolean;
  dateFormat?: DateFormatPref;
  language?: Language;
  notificationPrefs?: {
    budgetAlerts: boolean;
    billReminders: boolean;
    weeklySummary: boolean;
    monthlySummary: boolean;
    stalePriceAlerts: boolean;
    dcaReminders: boolean;
  };
};

type AppContextValue = {
  user: ClientUser | null;
  setUser: React.Dispatch<React.SetStateAction<ClientUser | null>>;
  privacyMode: boolean;
  togglePrivacy: () => void;
  theme: "light" | "dark" | "system";
  setTheme: (t: "light" | "dark" | "system") => void;
  language: Language;
  setLanguage: (l: Language) => void;
  dateFormat: DateFormatPref;
  setDateFormat: (f: DateFormatPref) => void;
  t: (key: I18nKey) => string;
  /** Kunci PIN lokal aktif & sedang terkunci. */
  pinEnabled: boolean;
  pinLocked: boolean;
  refreshPinState: () => void;
  unlockPin: () => void;
  lockPinNow: () => void;
  /** Antrean transaksi offline yang menunggu sinkron. */
  pendingOffline: QueuedTransaction[];
  refreshPendingOffline: () => Promise<void>;
  syncOfflineNow: () => Promise<void>;
  quickAddOpen: boolean;
  quickAddDefaultType: "expense" | "income" | "transfer";
  openQuickAdd: (defaultType?: "expense" | "income" | "transfer") => void;
  closeQuickAdd: () => void;
  refreshKey: number;
  triggerRefresh: () => void;
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<ClientUser | null>(null);
  const [privacyMode, setPrivacyMode] = useState(false);
  const [theme, setThemeState] = useState<"light" | "dark" | "system">("system");
  const [language, setLanguageState] = useState<Language>("id");
  const [dateFormat, setDateFormatState] = useState<DateFormatPref>("dd MMM yyyy");
  const [pinEnabled, setPinEnabled] = useState(false);
  const [pinLocked, setPinLocked] = useState(false);
  const [pendingOffline, setPendingOffline] = useState<QueuedTransaction[]>([]);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddDefaultType, setQuickAddDefaultType] = useState<
    "expense" | "income" | "transfer"
  >("expense");
  const [refreshKey, setRefreshKey] = useState(0);
  const lastActivityRef = useRef(Date.now());
  const pinIdleMinutesRef = useRef(5);

  const applyTheme = useCallback((t: "light" | "dark" | "system") => {
    const root = document.documentElement;
    if (t === "dark") {
      root.classList.add("dark");
    } else if (t === "light") {
      root.classList.remove("dark");
    } else {
      const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      root.classList.toggle("dark", prefersDark);
    }
  }, []);

  const refreshPendingOffline = useCallback(async () => {
    setPendingOffline(await listQueuedTransactions());
  }, []);

  const triggerRefresh = useCallback(() => {
    invalidateCache();
    setRefreshKey((k) => k + 1);
  }, []);

  const syncOfflineNow = useCallback(async () => {
    const result = await syncQueuedTransactions();
    await refreshPendingOffline();
    if (result.sent > 0) triggerRefresh();
  }, [refreshPendingOffline, triggerRefresh]);

  useEffect(() => {
    const saved = localStorage.getItem("duitku_theme") as
      | "light"
      | "dark"
      | "system"
      | null;
    const initial = saved ?? "light";
    setThemeState(initial);
    applyTheme(initial);

    const savedPrivacy = localStorage.getItem("duitku_privacy");
    if (savedPrivacy === "1") setPrivacyMode(true);

    const savedLanguage = normalizeLanguage(localStorage.getItem("duitku_language"));
    const savedDateFormat = normalizeDateFormat(localStorage.getItem("duitku_date_format"));
    setLanguageState(savedLanguage);
    setDateFormatState(savedDateFormat);
    setActiveDatePreference({ format: savedDateFormat, language: savedLanguage });

    // PIN: kunci saat aplikasi dibuka (muat halaman) bila diaktifkan.
    const pin = loadPinConfig();
    if (pin) {
      setPinEnabled(true);
      setPinLocked(true);
      pinIdleMinutesRef.current = pin.idleMinutes;
    }

    // PWA: daftarkan service worker yang sama dengan Web Push.
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    void refreshPendingOffline();
    if (navigator.onLine) void syncOfflineNow();
    const onOnline = () => void syncOfflineNow();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [applyTheme, refreshPendingOffline, syncOfflineNow]);

  // Kunci PIN saat idle: aktivitas pengguna memperbarui penanda waktu.
  useEffect(() => {
    if (!pinEnabled) return;
    const markActivity = () => {
      lastActivityRef.current = Date.now();
    };
    const events = ["pointerdown", "keydown", "touchstart"] as const;
    for (const e of events) window.addEventListener(e, markActivity, { passive: true });
    const timer = window.setInterval(() => {
      const idleMs = pinIdleMinutesRef.current * 60 * 1000;
      if (!pinLocked && Date.now() - lastActivityRef.current > idleMs) {
        setPinLocked(true);
      }
    }, 15_000);
    return () => {
      for (const e of events) window.removeEventListener(e, markActivity);
      window.clearInterval(timer);
    };
  }, [pinEnabled, pinLocked]);

  // Preferensi dari DB (antar perangkat) menimpa salinan lokal saat
  // pengguna termuat: mode privasi, bahasa, format tanggal, tema.
  useEffect(() => {
    if (!user) return;
    setPrivacyMode(user.privacyMode);
    localStorage.setItem("duitku_privacy", user.privacyMode ? "1" : "0");
    const lang = normalizeLanguage(user.language);
    const fmt = normalizeDateFormat(user.dateFormat);
    setLanguageState(lang);
    setDateFormatState(fmt);
    localStorage.setItem("duitku_language", lang);
    localStorage.setItem("duitku_date_format", fmt);
    setActiveDatePreference({ format: fmt, language: lang });
    document.documentElement.lang = lang;
  }, [user]);

  const setTheme = useCallback(
    (t: "light" | "dark" | "system") => {
      setThemeState(t);
      localStorage.setItem("duitku_theme", t);
      applyTheme(t);
    },
    [applyTheme]
  );

  const setLanguage = useCallback((l: Language) => {
    setLanguageState(l);
    localStorage.setItem("duitku_language", l);
    document.documentElement.lang = l;
    setDateFormatState((fmt) => {
      setActiveDatePreference({ format: fmt, language: l });
      return fmt;
    });
  }, []);

  const setDateFormat = useCallback(
    (f: DateFormatPref) => {
      setDateFormatState(f);
      localStorage.setItem("duitku_date_format", f);
      setActiveDatePreference({ format: f, language });
      triggerRefresh();
    },
    [language, triggerRefresh]
  );

  const t = useCallback((key: I18nKey) => translate(language, key), [language]);

  const togglePrivacy = useCallback(() => {
    setPrivacyMode((prev) => {
      const next = !prev;
      localStorage.setItem("duitku_privacy", next ? "1" : "0");
      // Sinkron ke DB agar berlaku antar perangkat (best-effort; salinan
      // lokal tetap dipakai bila jaringan gagal).
      fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ privacyMode: next }),
      }).catch(() => {});
      setUser((u) => (u ? { ...u, privacyMode: next } : u));
      return next;
    });
  }, []);

  const refreshPinState = useCallback(() => {
    const pin = loadPinConfig();
    setPinEnabled(Boolean(pin));
    if (pin) pinIdleMinutesRef.current = pin.idleMinutes;
    if (!pin) setPinLocked(false);
  }, []);

  const unlockPin = useCallback(() => {
    lastActivityRef.current = Date.now();
    setPinLocked(false);
  }, []);

  const lockPinNow = useCallback(() => {
    if (loadPinConfig()) setPinLocked(true);
  }, []);

  const openQuickAdd = useCallback(
    (defaultType: "expense" | "income" | "transfer" = "expense") => {
      setQuickAddDefaultType(defaultType);
      setQuickAddOpen(true);
    },
    []
  );

  const closeQuickAdd = useCallback(() => setQuickAddOpen(false), []);

  return (
    <AppContext.Provider
      value={{
        user,
        setUser,
        privacyMode,
        togglePrivacy,
        theme,
        setTheme,
        language,
        setLanguage,
        dateFormat,
        setDateFormat,
        t,
        pinEnabled,
        pinLocked,
        refreshPinState,
        unlockPin,
        lockPinNow,
        pendingOffline,
        refreshPendingOffline,
        syncOfflineNow,
        quickAddOpen,
        quickAddDefaultType,
        openQuickAdd,
        closeQuickAdd,
        refreshKey,
        triggerRefresh,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
