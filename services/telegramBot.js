// services/telegramBot.js
// Bot perintah untuk admin memakai Long Polling: aplikasi berulang kali meminta update ke Telegram (getUpdates).
// Telegram menahan permintaan sampai ada pesan baru atau habis waktu (timeout), lalu loop meminta lagi.
// Tidak perlu webhook/HTTPS publik, jadi cocok untuk dijalankan di komputer lokal.
const cfg = require("../config/telegram");
const telegram = require("./telegramService");
const produkModel = require("../models/produkModel");
const pesananModel = require("../models/pesananModel");
const { kodePesanan } = require("../utils/validators");
const fmt = require("../utils/telegramFormat");

// Hanya chat admin (TELEGRAM_CHAT_ID) yang boleh memakai perintah yang mengambil data aplikasi.
function adminTerizinkan(chatId) {
  return cfg.chatId !== "" && String(chatId) === cfg.chatId;
}

// Tabel perintah: nama -> { admin: apakah khusus admin, jalankan: (argumen, chatId) => teks balasan }
const PERINTAH = {
  start: {
    admin: false,
    jalankan: (_arg, chatId) =>
      adminTerizinkan(chatId) ? fmt.sambutanAdmin() : fmt.sambutanUmum(chatId),
  },
  help: {
    admin: false,
    jalankan: (_arg, chatId) =>
      adminTerizinkan(chatId) ? fmt.sambutanAdmin() : fmt.sambutanUmum(chatId),
  },
  stok: {
    admin: true,
    jalankan: async () => fmt.daftarStok(await produkModel.getAll()),
  },
  pesanan: {
    admin: true,
    jalankan: async () => fmt.daftarPesanan(await pesananModel.list({}, 5)),
  },
  status: {
    admin: true,
    jalankan: async (arg) => {
      const kode = kodePesanan(arg);
      if (!kode)
        return "Format: /status PLT-XXXXXX (contoh: /status PLT-ABC234)";
      const pesanan = await pesananModel.findByKode(kode);
      return pesanan
        ? fmt.detailPesanan(pesanan)
        : `Pesanan ${kode} tidak ditemukan.`;
    },
  },
};

// Proses satu update dari Telegram. Tidak pernah melempar error.
async function handleUpdate(update) {
  const pesan = update && update.message;
  if (!pesan || typeof pesan.text !== "string" || !pesan.chat) return;

  const chatId = pesan.chat.id;
  const cocok = pesan.text.trim().match(/^\/(\w+)(?:@\w+)?(?:\s+([\s\S]*))?$/);
  if (!cocok) return; // pesan biasa (bukan perintah) diabaikan

  const nama = cocok[1].toLowerCase();
  const argumen = (cocok[2] || "").trim();
  const perintah = Object.prototype.hasOwnProperty.call(PERINTAH, nama)
    ? PERINTAH[nama]
    : null;

  if (!perintah) {
    await telegram.kirimPesan(
      "Perintah tidak dikenali. Ketik /help untuk melihat daftar perintah.",
      chatId,
    );
    return;
  }
  if (perintah.admin && !adminTerizinkan(chatId)) {
    console.warn(
      `[telegram] perintah /${nama} ditolak: chat ${chatId} bukan admin`,
    );
    await telegram.kirimPesan("Maaf, perintah ini hanya untuk admin.", chatId);
    return;
  }
  try {
    await telegram.kirimPesan(await perintah.jalankan(argumen, chatId), chatId);
  } catch (err) {
    console.error(`[telegram] perintah /${nama} gagal: ${err.message}`);
    await telegram.kirimPesan(
      "Terjadi kesalahan saat mengambil data. Coba lagi nanti.",
      chatId,
    );
  }
}

// ---------- Long polling ----------
let berjalan = false; // hanya satu loop polling per proses (per bot token)
let berhenti = false;
let pengendali = null;

const tunggu = (ms) => new Promise((selesai) => setTimeout(selesai, ms));

async function loop() {
  let offset = 0;
  let sinkron = false;
  while (!berhenti) {
    try {
      if (!sinkron) {
        // Lewati pesan lama yang menumpuk saat bot mati supaya perintah lama tidak dijalankan ulang.
        const lama = await telegram.panggil(
          "getUpdates",
          { offset: -1, timeout: 0 },
          { signal: pengendali.signal },
        );
        if (lama.length) offset = lama[lama.length - 1].update_id + 1;
        sinkron = true;
        console.log("[telegram] long polling aktif, menunggu perintah admin.");
        if (berhenti) break;
      }
      const detik = cfg.pollTimeoutSec;
      const daftar = await telegram.panggil(
        "getUpdates",
        { offset, timeout: detik, allowed_updates: ["message"] },
        { timeoutMs: (detik + 10) * 1000, signal: pengendali.signal },
      );
      for (const update of daftar) {
        offset = update.update_id + 1;
        await handleUpdate(update);
      }
    } catch (err) {
      if (berhenti) break;
      if (err.code === 401 || err.code === 404) {
        console.error(
          "[telegram] token bot tidak valid, long polling dihentikan. Periksa TELEGRAM_BOT_TOKEN di .env.",
        );
        break;
      }
      if (err.code === 409) {
        console.error(
          "[telegram] ada proses polling lain yang aktif untuk token ini (Conflict). Pastikan hanya satu yang berjalan.",
        );
      } else {
        console.error(
          `[telegram] polling gagal: ${err.message}. Mencoba lagi...`,
        );
      }
      await tunggu(cfg.retryMs);
    }
  }
  berjalan = false;
}

// Mulai long polling. Mengembalikan promise yang selesai saat polling berhenti, atau null bila tidak dimulai.
function mulaiPolling() {
  if (!telegram.aktif()) {
    console.log(
      "[telegram] TELEGRAM_BOT_TOKEN/TELEGRAM_CHAT_ID belum diisi di .env, integrasi Telegram nonaktif.",
    );
    return null;
  }
  if (berjalan) {
    console.warn(
      "[telegram] long polling sudah berjalan di proses ini, permintaan kedua diabaikan.",
    );
    return null;
  }
  berjalan = true;
  berhenti = false;
  pengendali = new AbortController();
  return loop();
}

function hentikanPolling() {
  berhenti = true;
  if (pengendali) pengendali.abort();
}

function sedangBerjalan() {
  return berjalan;
}

module.exports = {
  handleUpdate,
  mulaiPolling,
  hentikanPolling,
  sedangBerjalan,
  adminTerizinkan,
};
