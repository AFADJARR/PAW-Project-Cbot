// config/telegram.js
// Konfigurasi Telegram Bot. Token dan Chat ID HANYA dibaca dari environment variable (.env) di server
// dan tidak pernah dikirim ke browser maupun ditulis ke log. Dibaca saat dipakai (getter) agar mudah diuji.
const angka = (nilai, bawaan) => (Number(nilai) > 0 ? Number(nilai) : bawaan);

module.exports = {
  apiBase: "https://api.telegram.org",
  get token() {
    return String(process.env.TELEGRAM_BOT_TOKEN || "").trim();
  },
  // Chat ID admin: tujuan notifikasi sekaligus satu-satunya chat yang boleh memakai perintah admin
  get chatId() {
    return String(process.env.TELEGRAM_CHAT_ID || "").trim();
  },
  get pollTimeoutSec() {
    return angka(process.env.TELEGRAM_POLL_TIMEOUT, 25); // lamanya Telegram menahan permintaan (long polling)
  },
  get requestTimeoutMs() {
    return angka(process.env.TELEGRAM_REQUEST_TIMEOUT_MS, 8000); // batas waktu kirim pesan biasa
  },
  get retryMs() {
    return angka(process.env.TELEGRAM_RETRY_MS, 3000); // jeda sebelum mencoba lagi bila polling gagal
  },
};
