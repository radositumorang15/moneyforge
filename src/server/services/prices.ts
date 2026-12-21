/**
 * Penyedia harga otomatis (FR-I6/FR-I12) dengan antarmuka yang dapat
 * diganti. Implementasi bawaan memakai sumber publik tanpa kunci API:
 * - Kripto: CoinGecko public API (harga dalam mata uang aset).
 * - Kurs: Frankfurter (data ECB), cadangan open.er-api.com.
 * Saham IDX/reksa dana/emas/SBN tidak punya API publik gratis yang
 * stabil (sesuai risiko di PRD): aset tersebut tetap harga manual dan
 * ditandai usang bila lama tidak diperbarui.
 * Kegagalan per aset dikembalikan sebagai error, tidak menggagalkan job.
 */

export interface PriceProvider {
  readonly name: string;
  /** Harga kripto per simbol (mis. BTC) dalam `vsCurrency`. */
  fetchCryptoPrices(
    symbols: string[],
    vsCurrency: string
  ): Promise<Map<string, number>>;
  /** Kurs 1 unit `base` dalam `quote`, mis. USD->IDR. */
  fetchFxRate(base: string, quote: string): Promise<number>;
}

const COINGECKO_IDS: Record<string, string> = {
  BTC: "bitcoin",
  ETH: "ethereum",
  USDT: "tether",
  USDC: "usd-coin",
  BNB: "binancecoin",
  SOL: "solana",
  XRP: "ripple",
  ADA: "cardano",
  DOGE: "dogecoin",
  TRX: "tron",
  TON: "the-open-network",
  LINK: "chainlink",
  MATIC: "matic-network",
  POL: "polygon-ecosystem-token",
  DOT: "polkadot",
  LTC: "litecoin",
  BCH: "bitcoin-cash",
  NEAR: "near",
  UNI: "uniswap",
  ATOM: "cosmos",
  XLM: "stellar",
  ETC: "ethereum-classic",
  FIL: "filecoin",
  APT: "aptos",
  ARB: "arbitrum",
  OP: "optimism",
  INJ: "injective-protocol",
  SUI: "sui",
  PEPE: "pepe",
  SHIB: "shiba-inu",
  AVAX: "avalanche-2",
};

async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} dari penyedia harga`);
  return res.json();
}

export class PublicPriceProvider implements PriceProvider {
  readonly name = "coingecko+frankfurter";

  async fetchCryptoPrices(
    symbols: string[],
    vsCurrency: string
  ): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    const wanted = [...new Set(symbols.map((s) => s.trim().toUpperCase()))].filter(Boolean);
    if (wanted.length === 0) return out;
    const idBySymbol = new Map<string, string>();
    for (const sym of wanted) {
      const id = COINGECKO_IDS[sym] ?? sym.toLowerCase();
      idBySymbol.set(sym, id);
    }
    const ids = [...new Set(idBySymbol.values())].join(",");
    const vs = vsCurrency.trim().toLowerCase();
    const data = (await fetchJson(
      `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(ids)}&vs_currencies=${encodeURIComponent(vs)}`
    )) as Record<string, Record<string, number>>;
    for (const [sym, id] of idBySymbol) {
      const price = data?.[id]?.[vs];
      if (typeof price === "number" && price > 0) out.set(sym, price);
    }
    return out;
  }

  async fetchFxRate(base: string, quote: string): Promise<number> {
    const b = base.trim().toUpperCase();
    const q = quote.trim().toUpperCase();
    if (b === q) return 1;
    try {
      const data = (await fetchJson(
        `https://api.frankfurter.app/latest?from=${encodeURIComponent(b)}&to=${encodeURIComponent(q)}`
      )) as { rates?: Record<string, number> };
      const rate = data?.rates?.[q];
      if (typeof rate === "number" && rate > 0) return rate;
      throw new Error("Kurs tidak ditemukan di Frankfurter");
    } catch {
      const data = (await fetchJson(
        `https://open.er-api.com/v6/latest/${encodeURIComponent(b)}`
      )) as { rates?: Record<string, number> };
      const rate = data?.rates?.[q];
      if (typeof rate === "number" && rate > 0) return rate;
      throw new Error(`Kurs ${b}->${q} tidak tersedia dari penyedia publik`);
    }
  }
}

/** Penyedia aktif; ganti di sini bila kelak memakai API berbayar/berkunci. */
export const priceProvider: PriceProvider = new PublicPriceProvider();

/** priceSource yang dianggap otomatis oleh cron. */
export const AUTO_PRICE_SOURCES = ["auto", "coingecko"] as const;

export function isAutoPriceSource(source: string | null | undefined): boolean {
  return (AUTO_PRICE_SOURCES as readonly string[]).includes(
    (source ?? "").trim().toLowerCase()
  );
}
