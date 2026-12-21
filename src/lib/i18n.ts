/**
 * Kamus ID/EN untuk kerangka UI utama (FR-S1): navigasi, judul halaman
 * utama, dan tombol umum. Cakupan jujur: isi detail tiap halaman
 * (formulir, penjelasan, pesan error API) masih Bahasa Indonesia —
 * menerjemahkan seluruh aplikasi di luar cakupan batch ini.
 */

export type Language = "id" | "en";

export function normalizeLanguage(value: unknown): Language {
  return value === "en" ? "en" : "id";
}

const DICTIONARY = {
  id: {
    navHome: "Beranda",
    navTransactions: "Transaksi",
    navReports: "Laporan",
    navBudgets: "Anggaran",
    navInvestments: "Investasi",
    navWallets: "Dompet",
    navBills: "Tagihan",
    navDebts: "Utang & Piutang",
    navNotes: "Catatan",
    navCategories: "Kategori",
    navSettings: "Pengaturan",
    manage: "Kelola",
    tagline: "Keuangan Pribadi",
    addTransaction: "Tambah transaksi",
    privacy: "Privasi",
    privacyActive: "Privasi Aktif",
    showAmounts: "Tampilkan nominal",
    hideAmounts: "Sembunyikan nominal",
    logout: "Keluar",
    logoutAccount: "Keluar dari akun",
    mainMenu: "Menu utama",
    manageMenu: "Menu kelola",
    save: "Simpan",
    cancel: "Batal",
    delete: "Hapus",
    edit: "Ubah",
    close: "Tutup",
    settingsTitle: "Pengaturan",
    billsTitle: "Tagihan Berulang",
    categoriesTitle: "Kategori",
    debtsTitle: "Utang & Piutang",
    notesTitle: "Catatan Keuangan",
    language: "Bahasa",
    dateFormat: "Format Tanggal",
    budgetsTitle: "Anggaran & Target Tabungan",
    reportsTitle: "Laporan Keuangan",
    transactionsTitle: "Transaksi",
    walletsTitle: "Dompet",
    investmentsTitle: "Investasi",
  },
  en: {
    navHome: "Home",
    navTransactions: "Transactions",
    navReports: "Reports",
    navBudgets: "Budgets",
    navInvestments: "Investments",
    navWallets: "Wallets",
    navBills: "Bills",
    navDebts: "Debts & Receivables",
    navNotes: "Notes",
    navCategories: "Categories",
    navSettings: "Settings",
    manage: "Manage",
    tagline: "Personal Finance",
    addTransaction: "Add transaction",
    privacy: "Privacy",
    privacyActive: "Privacy On",
    showAmounts: "Show amounts",
    hideAmounts: "Hide amounts",
    logout: "Log out",
    logoutAccount: "Log out of account",
    mainMenu: "Main menu",
    manageMenu: "Manage menu",
    save: "Save",
    cancel: "Cancel",
    delete: "Delete",
    edit: "Edit",
    close: "Close",
    settingsTitle: "Settings",
    billsTitle: "Recurring Bills",
    categoriesTitle: "Categories",
    debtsTitle: "Debts & Receivables",
    notesTitle: "Financial Notes",
    language: "Language",
    dateFormat: "Date Format",
    budgetsTitle: "Budgets & Savings Goals",
    reportsTitle: "Financial Reports",
    transactionsTitle: "Transactions",
    walletsTitle: "Wallets",
    investmentsTitle: "Investments",
  },
} as const;

export type I18nKey = keyof (typeof DICTIONARY)["id"];

export function translate(language: Language, key: I18nKey): string {
  return DICTIONARY[language][key] ?? DICTIONARY.id[key];
}
