// Migrasi otomatis saat build/deploy (Netlify): jalankan migrasi
// idempoten src/db/migrate.ts memakai DATABASE_URL dari environment
// build. Bila DATABASE_URL tidak ada, migrasi dilewati dengan
// peringatan jelas dan build tetap jalan (deploy tidak digagalkan).
// Bila DATABASE_URL ada tetapi migrasi gagal, build digagalkan agar
// kode baru tidak melayani request dengan skema lama.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

function databaseUrlFromEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!existsSync(envPath)) return "";
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*DATABASE_URL\s*=\s*(.*)$/);
    if (match) return match[1].trim().replace(/^["']|["']$/g, "");
  }
  return "";
}

const databaseUrl = (process.env.DATABASE_URL || databaseUrlFromEnvLocal()).trim();

if (!databaseUrl) {
  console.warn(
    "[migrasi] PERINGATAN: DATABASE_URL tidak ada di lingkungan build, " +
      "migrasi database DILEWATI. Build tetap dilanjutkan; atur DATABASE_URL " +
      "di environment Netlify agar deploy berikutnya bermigrasi otomatis."
  );
  process.exit(0);
}

console.log("[migrasi] DATABASE_URL terdeteksi, menjalankan migrasi idempoten...");
const result = spawnSync("npx", ["tsx", "src/db/migrate.ts"], {
  stdio: "inherit",
  env: { ...process.env, DATABASE_URL: databaseUrl },
});

if (result.error) {
  console.error(`[migrasi] Gagal menjalankan migrasi: ${result.error.message}`);
  process.exit(1);
}
if (result.status !== 0) {
  console.error(
    `[migrasi] Migrasi gagal (exit ${result.status ?? "tidak diketahui"}), build dihentikan.`
  );
  process.exit(result.status ?? 1);
}
console.log("[migrasi] Migrasi selesai, melanjutkan build.");
