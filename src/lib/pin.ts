/**
 * Kunci PIN aplikasi (FR-A4), lokal per perangkat.
 * PIN tidak pernah disimpan mentah: disimpan hash PBKDF2-SHA256
 * (WebCrypto) + salt acak di localStorage perangkat ini saja.
 * Lupa PIN = keluar dan masuk ulang dengan kata sandi/Google
 * (PIN dihapus saat keluar lewat jalur lupa PIN).
 */

const PIN_STORAGE_KEY = "duitku_pin_lock";
const PBKDF2_ITERATIONS = 120_000;

export type PinConfig = {
  salt: string; // base64
  hash: string; // base64
  iterations: number;
  idleMinutes: number;
  failedAttempts: number;
  lockedUntil: number; // epoch ms
};

function toBase64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function fromBase64(s: string): Uint8Array {
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function derivePinHash(
  pin: string,
  salt: Uint8Array,
  iterations: number
): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pin),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: salt as BufferSource,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    256
  );
  return toBase64(bits);
}

export function isValidPinFormat(pin: string): boolean {
  return /^\d{4,8}$/.test(pin);
}

export function loadPinConfig(): PinConfig | null {
  try {
    const raw = localStorage.getItem(PIN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PinConfig>;
    if (!parsed.salt || !parsed.hash) return null;
    return {
      salt: parsed.salt,
      hash: parsed.hash,
      iterations: parsed.iterations ?? PBKDF2_ITERATIONS,
      idleMinutes: parsed.idleMinutes ?? 5,
      failedAttempts: parsed.failedAttempts ?? 0,
      lockedUntil: parsed.lockedUntil ?? 0,
    };
  } catch {
    return null;
  }
}

function savePinConfig(config: PinConfig): void {
  localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(config));
}

export async function setPin(pin: string, idleMinutes: number): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivePinHash(pin, salt, PBKDF2_ITERATIONS);
  savePinConfig({
    salt: toBase64(salt),
    hash,
    iterations: PBKDF2_ITERATIONS,
    idleMinutes,
    failedAttempts: 0,
    lockedUntil: 0,
  });
}

export function updatePinIdleMinutes(idleMinutes: number): void {
  const config = loadPinConfig();
  if (!config) return;
  savePinConfig({ ...config, idleMinutes });
}

export function clearPin(): void {
  localStorage.removeItem(PIN_STORAGE_KEY);
}

export type PinVerifyResult =
  | { ok: true }
  | { ok: false; lockedForSec: number; message: string };

/** Verifikasi PIN; 5x salah berturut-turut mengunci percobaan 30 detik. */
export async function verifyPin(pin: string): Promise<PinVerifyResult> {
  const config = loadPinConfig();
  if (!config) return { ok: true };
  const now = Date.now();
  if (config.lockedUntil > now) {
    const lockedForSec = Math.ceil((config.lockedUntil - now) / 1000);
    return {
      ok: false,
      lockedForSec,
      message: `Terlalu banyak percobaan. Coba lagi dalam ${lockedForSec} detik.`,
    };
  }
  const candidate = await derivePinHash(
    pin,
    fromBase64(config.salt),
    config.iterations
  );
  // Perbandingan waktu-konstan sederhana untuk string base64 sama panjang.
  let diff = candidate.length ^ config.hash.length;
  for (let i = 0; i < Math.min(candidate.length, config.hash.length); i++) {
    diff |= candidate.charCodeAt(i) ^ config.hash.charCodeAt(i);
  }
  if (diff === 0) {
    savePinConfig({ ...config, failedAttempts: 0, lockedUntil: 0 });
    return { ok: true };
  }
  const failedAttempts = config.failedAttempts + 1;
  const lockedUntil = failedAttempts >= 5 ? now + 30_000 : 0;
  savePinConfig({
    ...config,
    failedAttempts: lockedUntil ? 0 : failedAttempts,
    lockedUntil,
  });
  return {
    ok: false,
    lockedForSec: lockedUntil ? 30 : 0,
    message: lockedUntil
      ? "PIN salah 5 kali. Percobaan dikunci 30 detik."
      : "PIN salah. Coba lagi.",
  };
}
