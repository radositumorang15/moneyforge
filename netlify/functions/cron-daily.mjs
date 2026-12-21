/**
 * Netlify Scheduled Function: memanggil endpoint cron MoneyForge
 * (/api/cron) sekali sehari pukul 01.00 UTC (08.00 WIB).
 *
 * Membutuhkan env di Netlify:
 * - CRON_SECRET: secret yang sama dengan yang dibaca /api/cron.
 * - URL / DEPLOY_PRIME_URL disediakan otomatis oleh Netlify;
 *   APP_URL dapat diatur manual untuk menimpa alamat tujuan.
 *
 * Semua job di /api/cron idempoten, jadi pemanggilan ganda aman.
 * Alternatif tanpa Netlify: jadwalkan cron eksternal (mis. cron-job.org
 * atau GitHub Actions) yang POST ke https://<domain>/api/cron dengan
 * header Authorization: Bearer <CRON_SECRET>. Lihat README.
 */
export default async () => {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("cron-daily: CRON_SECRET belum diatur, job dilewati.");
    return new Response("CRON_SECRET belum diatur", { status: 503 });
  }
  const base =
    process.env.APP_URL || process.env.URL || process.env.DEPLOY_PRIME_URL;
  if (!base) {
    console.error("cron-daily: URL situs tidak diketahui (APP_URL/URL kosong).");
    return new Response("URL situs tidak diketahui", { status: 503 });
  }
  const res = await fetch(`${base.replace(/\/$/, "")}/api/cron`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
  });
  const text = await res.text();
  console.log(`cron-daily: /api/cron -> HTTP ${res.status} ${text.slice(0, 500)}`);
  return new Response(text, { status: res.status });
};

export const config = {
  schedule: "0 1 * * *",
};
