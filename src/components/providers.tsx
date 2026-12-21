"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";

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
};

type AppContextValue = {
  user: ClientUser | null;
  setUser: React.Dispatch<React.SetStateAction<ClientUser | null>>;
  privacyMode: boolean;
  togglePrivacy: () => void;
  theme: "light" | "dark" | "system";
  setTheme: (t: "light" | "dark" | "system") => void;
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
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddDefaultType, setQuickAddDefaultType] = useState<
    "expense" | "income" | "transfer"
  >("expense");
  const [refreshKey, setRefreshKey] = useState(0);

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
  }, [applyTheme]);

  const setTheme = useCallback(
    (t: "light" | "dark" | "system") => {
      setThemeState(t);
      localStorage.setItem("duitku_theme", t);
      applyTheme(t);
    },
    [applyTheme]
  );

  const togglePrivacy = useCallback(() => {
    setPrivacyMode((prev) => {
      const next = !prev;
      localStorage.setItem("duitku_privacy", next ? "1" : "0");
      return next;
    });
  }, []);

  const openQuickAdd = useCallback(
    (defaultType: "expense" | "income" | "transfer" = "expense") => {
      setQuickAddDefaultType(defaultType);
      setQuickAddOpen(true);
    },
    []
  );

  const closeQuickAdd = useCallback(() => setQuickAddOpen(false), []);
  const triggerRefresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  return (
    <AppContext.Provider
      value={{
        user,
        setUser,
        privacyMode,
        togglePrivacy,
        theme,
        setTheme,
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
