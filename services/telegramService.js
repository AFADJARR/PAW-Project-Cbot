// services/telegramService.js
// Semua komunikasi dengan Telegram Bot API (kirim pesan) ada di sini, controller tidak memanggil Telegram langsung.
// Prinsip utama: kegagalan Telegram TIDAK BOLEH menggagalkan proses bisnis. Semua fungsi notifikasi
// menelan error (hanya dicatat di log tanpa token) dan mengembalikan true/false.
const cfg = require("../config/telegram");
const pesananModel = require("../models/pesananModel");
const fmt = require("../utils/telegramFormat");

class TelegramError extends Error {
  constructor(message, code = 0) {
    super(message);
    this.name = "TelegramError";
    this.code = code; // kode HTTP/Telegram (401, 409, 429, ...) atau 0 bila gagal terhubung
  }
}

// Integrasi aktif hanya bila token dan chat ID admin sama-sama diisi di .env
function aktif() {
  return Boolean(cfg.token && cfg.chatId);
}

// Hapus token dari teks apa pun sebelum dicatat ke log
function bersihkan(teks) {
  const token = cfg.token;
  const s = String(teks || "");
  return token ? s.split(token).join("[token]") : s;
}

// Satu pemanggilan metode Bot API. Mengembalikan `result`, atau melempar TelegramError.
async function panggil(
  metode,
  body = {},
  { timeoutMs = cfg.requestTimeoutMs, signal } = {},
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (signal) {
    if (signal.aborted) controller.abort();
    else
      signal.addEventListener("abort", () => controller.abort(), {
        once: true,
      });
  }
  try {
    const res = await fetch(`${cfg.apiBase}/bot${cfg.token}/${metode}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    let json = null;
    try {
      json = await res.json();
    } catch (_) {
      json = null;
    }
    if (!res.ok || !json || json.ok !== true) {
      throw new TelegramError(
        bersihkan((json && json.description) || `HTTP ${res.status}`),
        (json && json.error_code) || res.status,
      );
    }
    return json.result;
  } catch (err) {
    if (err instanceof TelegramError) throw err;
    const dibatalkan = err && err.name === "AbortError";
    const sebab =
      err && err.cause && err.cause.code ? ` (${err.cause.code})` : "";
    throw new TelegramError(
      dibatalkan
        ? "permintaan ke Telegram dibatalkan atau melewati batas waktu"
        : `tidak dapat terhubung ke Telegram${sebab}`,
      0,
    );
  } finally {
    clearTimeout(timer);
  }
}

// Kirim pesan teks. Tidak pernah melempar error: mengembalikan true bila terkirim.
async function kirimPesan(teks, chatId = cfg.chatId) {
  if (!cfg.token || !chatId) return false;
  try {
    await panggil("sendMessage", {
      chat_id: chatId,
      text: String(teks).slice(0, 4000),
      disable_web_page_preview: true,
    });
    return true;
  } catch (err) {
    console.error(`[telegram] gagal mengirim pesan: ${bersihkan(err.message)}`);
    return false;
  }
}

// Ambil pesanan dari database lalu kirim teks yang disusun `susun`. Tidak pernah melempar error.
async function kirimNotifPesanan(kode, susun, label) {
  if (!aktif()) return false;
  try {
    const pesanan = await pesananModel.findByKode(kode);
    if (!pesanan) return false;
    return await kirimPesan(susun(pesanan));
  } catch (err) {
    console.error(
      `[telegram] notifikasi ${label} gagal: ${bersihkan(err.message)}`,
    );
    return false;
  }
}

// Dipanggil SETELAH pesanan berhasil disimpan ke database.
function notifPesananBaru(kode) {
  return kirimNotifPesanan(kode, fmt.pesananBaru, "pesanan baru");
}

// Dipanggil SETELAH bukti pembayaran berhasil disimpan.
function notifBuktiBaru(kode) {
  return kirimNotifPesanan(kode, fmt.buktiBaru, "bukti pembayaran");
}

module.exports = {
  TelegramError,
  aktif,
  panggil,
  kirimPesan,
  notifPesananBaru,
  notifBuktiBaru,
};
