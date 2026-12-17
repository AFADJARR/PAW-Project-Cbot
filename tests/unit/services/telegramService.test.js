// Unit test: services/telegramService.js. fetch DIGANTI tiruan: tidak ada koneksi ke Telegram,
// token asli, atau pesan sungguhan yang terkirim.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const telegram = require("../../../services/telegramService");
const pesananModel = require("../../../models/pesananModel");
const { pesanan } = require("../../fixtures/users");

const TOKEN = "123456:TOKEN-RAHASIA-UJI";
const balasOk = (result = true) => ({
  ok: true,
  status: 200,
  json: async () => ({ ok: true, result }),
});
const balasGagal = (status, description) => ({
  ok: false,
  status,
  json: async () => ({ ok: false, error_code: status, description }),
});

let fetchPalsu;
beforeEach(() => {
  process.env.TELEGRAM_BOT_TOKEN = TOKEN;
  process.env.TELEGRAM_CHAT_ID = "555";
  fetchPalsu = vi.fn().mockResolvedValue(balasOk());
  vi.stubGlobal("fetch", fetchPalsu);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  process.env.TELEGRAM_BOT_TOKEN = "";
  process.env.TELEGRAM_CHAT_ID = "";
  delete process.env.TELEGRAM_REQUEST_TIMEOUT_MS;
});

describe("aktif()", () => {
  it("aktif hanya bila token dan chat ID sama-sama terisi", () => {
    expect(telegram.aktif()).toBe(true);
    process.env.TELEGRAM_CHAT_ID = "";
    expect(telegram.aktif()).toBe(false);
    process.env.TELEGRAM_CHAT_ID = "555";
    process.env.TELEGRAM_BOT_TOKEN = "";
    expect(telegram.aktif()).toBe(false);
  });
});

describe("kirimPesan()", () => {
  it("memanggil sendMessage dengan chat_id dan teks yang benar", async () => {
    await expect(telegram.kirimPesan("halo admin")).resolves.toBe(true);
    const [url, opsi] = fetchPalsu.mock.calls[0];
    expect(url).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`);
    expect(JSON.parse(opsi.body)).toMatchObject({
      chat_id: "555",
      text: "halo admin",
    });
  });

  it("tidak memakai parse_mode, jadi teks pelanggan tidak ditafsirkan sebagai Markdown/HTML", async () => {
    await telegram.kirimPesan("<b>x</b> *y*");
    expect(JSON.parse(fetchPalsu.mock.calls[0][1].body)).not.toHaveProperty(
      "parse_mode",
    );
  });

  it("memotong pesan panjang agar tidak melewati batas Telegram", async () => {
    await telegram.kirimPesan("a".repeat(5000));
    expect(JSON.parse(fetchPalsu.mock.calls[0][1].body).text).toHaveLength(
      4000,
    );
  });

  it("respons error dari Telegram -> false, tidak melempar error", async () => {
    fetchPalsu.mockResolvedValue(
      balasGagal(400, "Bad Request: chat not found"),
    );
    await expect(telegram.kirimPesan("x")).resolves.toBe(false);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("chat not found"),
    );
  });

  it("jaringan putus -> false, tidak melempar error", async () => {
    fetchPalsu.mockRejectedValue(new TypeError("fetch failed"));
    await expect(telegram.kirimPesan("x")).resolves.toBe(false);
  });

  it("melewati batas waktu -> false", async () => {
    process.env.TELEGRAM_REQUEST_TIMEOUT_MS = "20";
    fetchPalsu.mockImplementation(
      (_url, opsi) =>
        new Promise((_ok, tolak) =>
          opsi.signal.addEventListener("abort", () =>
            tolak(Object.assign(new Error("aborted"), { name: "AbortError" })),
          ),
        ),
    );
    await expect(telegram.kirimPesan("x")).resolves.toBe(false);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringMatching(/batas waktu/),
    );
  });

  it("token tidak pernah muncul di log, bahkan bila Telegram mengembalikannya di pesan error", async () => {
    fetchPalsu.mockResolvedValue(balasGagal(401, `Unauthorized ${TOKEN}`));
    await telegram.kirimPesan("x");
    const log = console.error.mock.calls.flat().join(" ");
    expect(log).not.toContain(TOKEN);
    expect(log).toContain("[token]");
  });

  it("integrasi nonaktif -> false dan tidak ada permintaan jaringan", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "";
    await expect(telegram.kirimPesan("x")).resolves.toBe(false);
    expect(fetchPalsu).not.toHaveBeenCalled();
  });
});

describe("panggil()", () => {
  it("mengembalikan isi result, dan melempar TelegramError berkode untuk respons gagal", async () => {
    fetchPalsu.mockResolvedValueOnce(balasOk([{ update_id: 1 }]));
    await expect(telegram.panggil("getUpdates")).resolves.toEqual([
      { update_id: 1 },
    ]);

    fetchPalsu.mockResolvedValueOnce(
      balasGagal(409, "Conflict: terminated by other getUpdates request"),
    );
    await expect(telegram.panggil("getUpdates")).rejects.toMatchObject({
      name: "TelegramError",
      code: 409,
    });
  });
});

describe("notifPesananBaru()", () => {
  it("mengambil pesanan dari database lalu mengirim notifikasi berisi datanya", async () => {
    const cari = vi
      .spyOn(pesananModel, "findByKode")
      .mockResolvedValue(pesanan);
    await expect(telegram.notifPesananBaru("PLT-ABC234")).resolves.toBe(true);
    expect(cari).toHaveBeenCalledWith("PLT-ABC234");
    const teks = JSON.parse(fetchPalsu.mock.calls[0][1].body).text;
    expect(teks).toContain("PESANAN BARU");
    expect(teks).toContain("PLT-ABC234");
    expect(teks).toContain("Rp300.000");
  });

  it("Telegram gagal -> false tanpa melempar error (proses bisnis tidak terganggu)", async () => {
    vi.spyOn(pesananModel, "findByKode").mockResolvedValue(pesanan);
    fetchPalsu.mockRejectedValue(new TypeError("fetch failed"));
    await expect(telegram.notifPesananBaru("PLT-ABC234")).resolves.toBe(false);
  });

  it("database error -> false tanpa melempar error", async () => {
    vi.spyOn(pesananModel, "findByKode").mockRejectedValue(
      new Error("db mati"),
    );
    await expect(telegram.notifPesananBaru("PLT-ABC234")).resolves.toBe(false);
    expect(fetchPalsu).not.toHaveBeenCalled();
  });

  it("pesanan tidak ditemukan -> tidak ada pesan terkirim", async () => {
    vi.spyOn(pesananModel, "findByKode").mockResolvedValue(null);
    await expect(telegram.notifPesananBaru("PLT-ZZZ999")).resolves.toBe(false);
    expect(fetchPalsu).not.toHaveBeenCalled();
  });

  it("integrasi nonaktif -> tidak menyentuh database maupun jaringan", async () => {
    process.env.TELEGRAM_CHAT_ID = "";
    const cari = vi.spyOn(pesananModel, "findByKode");
    await expect(telegram.notifPesananBaru("PLT-ABC234")).resolves.toBe(false);
    expect(cari).not.toHaveBeenCalled();
    expect(fetchPalsu).not.toHaveBeenCalled();
  });
});

describe("notifBuktiBaru()", () => {
  it("mengirim pemberitahuan bukti pembayaran baru", async () => {
    vi.spyOn(pesananModel, "findByKode").mockResolvedValue({
      ...pesanan,
      statusBayar: "Menunggu Verifikasi",
    });
    await expect(telegram.notifBuktiBaru("PLT-ABC234")).resolves.toBe(true);
    expect(JSON.parse(fetchPalsu.mock.calls[0][1].body).text).toContain(
      "BUKTI PEMBAYARAN BARU",
    );
  });
});
