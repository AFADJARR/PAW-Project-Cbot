// Unit test: services/telegramBot.js (perintah admin + long polling). Telegram, database, dan jaringan semuanya tiruan.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const bot = require("../../../services/telegramBot");
const telegram = require("../../../services/telegramService");
const produkModel = require("../../../models/produkModel");
const pesananModel = require("../../../models/pesananModel");
const { produk, pesanan } = require("../../fixtures/users");

const ADMIN = 555;
const ORANG_LAIN = 999;
const pesanDari = (chatId, text) => ({
  update_id: 1,
  message: { text, chat: { id: chatId } },
});

let kirim;
beforeEach(() => {
  process.env.TELEGRAM_BOT_TOKEN = "123456:TOKEN-UJI";
  process.env.TELEGRAM_CHAT_ID = String(ADMIN);
  process.env.TELEGRAM_RETRY_MS = "5";
  kirim = vi.spyOn(telegram, "kirimPesan").mockResolvedValue(true);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(async () => {
  bot.hentikanPolling();
  // tunggu loop benar-benar berhenti agar tidak mengganggu tes berikutnya
  await vi.waitFor(() => expect(bot.sedangBerjalan()).toBe(false));
  vi.unstubAllGlobals();
  process.env.TELEGRAM_BOT_TOKEN = "";
  process.env.TELEGRAM_CHAT_ID = "";
  delete process.env.TELEGRAM_RETRY_MS;
});

const balasanTerakhir = () => kirim.mock.calls.at(-1);

describe("handleUpdate(): perintah umum", () => {
  it("/start dari admin menampilkan daftar perintah", async () => {
    await bot.handleUpdate(pesanDari(ADMIN, "/start"));
    expect(balasanTerakhir()[0]).toContain("Halo, admin Cbot Plat!");
    expect(balasanTerakhir()[1]).toBe(ADMIN);
  });

  it("/start dari orang lain tidak membuka perintah admin, hanya menampilkan Chat ID-nya", async () => {
    await bot.handleUpdate(pesanDari(ORANG_LAIN, "/start"));
    expect(balasanTerakhir()[0]).toContain(`Chat ID Anda: ${ORANG_LAIN}`);
    expect(balasanTerakhir()[0]).not.toContain("/stok");
  });

  it("perintah tidak dikenal dijawab, pesan biasa dan update tanpa pesan diabaikan", async () => {
    await bot.handleUpdate(pesanDari(ADMIN, "/hapussemua"));
    expect(balasanTerakhir()[0]).toMatch(/tidak dikenali/);
    kirim.mockClear();
    await bot.handleUpdate(pesanDari(ADMIN, "halo bot"));
    await bot.handleUpdate({ update_id: 2 });
    await bot.handleUpdate({ update_id: 3, message: { chat: { id: ADMIN } } }); // tanpa text (mis. foto)
    expect(kirim).not.toHaveBeenCalled();
  });

  it("nama perintah bawaan objek (constructor, __proto__) tidak dianggap perintah", async () => {
    await bot.handleUpdate(pesanDari(ADMIN, "/constructor"));
    await bot.handleUpdate(pesanDari(ADMIN, "/__proto__"));
    expect(kirim.mock.calls.every((c) => /tidak dikenali/.test(c[0]))).toBe(
      true,
    );
  });
});

describe("handleUpdate(): /stok (mengambil data dari database)", () => {
  it("admin menerima daftar stok dari model produk", async () => {
    const ambil = vi.spyOn(produkModel, "getAll").mockResolvedValue(produk);
    await bot.handleUpdate(pesanDari(ADMIN, "/stok"));
    expect(ambil).toHaveBeenCalledTimes(1);
    expect(balasanTerakhir()[0]).toContain("STOK PRODUK");
    expect(balasanTerakhir()[0]).toContain("Rp150.000");
  });

  it("bukan admin ditolak dan database tidak disentuh", async () => {
    const ambil = vi.spyOn(produkModel, "getAll");
    await bot.handleUpdate(pesanDari(ORANG_LAIN, "/stok"));
    expect(ambil).not.toHaveBeenCalled();
    expect(balasanTerakhir()[0]).toMatch(/hanya untuk admin/);
  });

  it("bila TELEGRAM_CHAT_ID kosong, tidak ada yang dianggap admin", async () => {
    process.env.TELEGRAM_CHAT_ID = "";
    expect(bot.adminTerizinkan("")).toBe(false);
    expect(bot.adminTerizinkan(ADMIN)).toBe(false);
  });

  it("error database dijawab pesan umum tanpa membocorkan detail error", async () => {
    vi.spyOn(produkModel, "getAll").mockRejectedValue(
      new Error("ECONNREFUSED 127.0.0.1:3306"),
    );
    await bot.handleUpdate(pesanDari(ADMIN, "/stok"));
    expect(balasanTerakhir()[0]).toMatch(/kesalahan/);
    expect(balasanTerakhir()[0]).not.toContain("ECONNREFUSED");
  });
});

describe("handleUpdate(): /pesanan dan /status", () => {
  it("/pesanan menampilkan 5 pesanan terbaru", async () => {
    const daftar = vi.spyOn(pesananModel, "list").mockResolvedValue([pesanan]);
    await bot.handleUpdate(pesanDari(ADMIN, "/pesanan"));
    expect(daftar).toHaveBeenCalledWith({}, 5);
    expect(balasanTerakhir()[0]).toContain("PLT-ABC234");
  });

  it("/status dengan kode valid menampilkan detail pesanan", async () => {
    const cari = vi
      .spyOn(pesananModel, "findByKode")
      .mockResolvedValue(pesanan);
    await bot.handleUpdate(pesanDari(ADMIN, "/status plt-abc234"));
    expect(cari).toHaveBeenCalledWith("PLT-ABC234");
    expect(balasanTerakhir()[0]).toContain("DETAIL PESANAN");
  });

  it("/status@namabot juga dikenali (format di grup)", async () => {
    vi.spyOn(pesananModel, "findByKode").mockResolvedValue(pesanan);
    await bot.handleUpdate(pesanDari(ADMIN, "/status@cbotplat_bot PLT-ABC234"));
    expect(balasanTerakhir()[0]).toContain("DETAIL PESANAN");
  });

  it("/status tanpa kode atau berformat salah tidak menyentuh database, termasuk payload SQL injection", async () => {
    const cari = vi.spyOn(pesananModel, "findByKode");
    await bot.handleUpdate(pesanDari(ADMIN, "/status"));
    expect(balasanTerakhir()[0]).toMatch(/Format: \/status/);
    await bot.handleUpdate(pesanDari(ADMIN, "/status ' OR '1'='1"));
    expect(balasanTerakhir()[0]).toMatch(/Format: \/status/);
    expect(cari).not.toHaveBeenCalled();
  });

  it("/status kode yang tidak ada", async () => {
    vi.spyOn(pesananModel, "findByKode").mockResolvedValue(null);
    await bot.handleUpdate(pesanDari(ADMIN, "/status PLT-ZZZ999"));
    expect(balasanTerakhir()[0]).toContain("tidak ditemukan");
  });

  it("/status oleh bukan admin ditolak", async () => {
    const cari = vi.spyOn(pesananModel, "findByKode");
    await bot.handleUpdate(pesanDari(ORANG_LAIN, "/status PLT-ABC234"));
    expect(cari).not.toHaveBeenCalled();
    expect(balasanTerakhir()[0]).toMatch(/hanya untuk admin/);
  });
});

describe("long polling", () => {
  const balas = (result) => ({
    ok: true,
    status: 200,
    json: async () => ({ ok: true, result }),
  });
  const galat = (status, description) => ({
    ok: false,
    status,
    json: async () => ({ ok: false, error_code: status, description }),
  });
  const isi = (panggilan) => JSON.parse(panggilan[1].body);
  const metode = (panggilan) => panggilan[0].split("/").pop();

  it("integrasi nonaktif -> polling tidak dimulai", () => {
    process.env.TELEGRAM_BOT_TOKEN = "";
    expect(bot.mulaiPolling()).toBeNull();
    expect(bot.sedangBerjalan()).toBe(false);
  });

  it("melewati antrean lama, lalu meneruskan update baru ke handler dan menaikkan offset", async () => {
    const fetchPalsu = vi
      .fn()
      .mockResolvedValueOnce(balas([{ update_id: 40 }])) // antrean lama, dilewati
      .mockResolvedValueOnce(
        balas([
          { update_id: 41, message: { text: "/stok", chat: { id: ADMIN } } },
        ]),
      );
    vi.stubGlobal("fetch", fetchPalsu);
    vi.spyOn(produkModel, "getAll").mockResolvedValue(produk);
    kirim.mockImplementation(async () => {
      bot.hentikanPolling(); // hentikan setelah balasan pertama terkirim
      return true;
    });

    await bot.mulaiPolling();

    expect(metode(fetchPalsu.mock.calls[0])).toBe("getUpdates");
    expect(isi(fetchPalsu.mock.calls[0])).toMatchObject({
      offset: -1,
      timeout: 0,
    });
    expect(isi(fetchPalsu.mock.calls[1])).toMatchObject({
      offset: 41,
      timeout: 25,
    }); // 40 + 1
    expect(balasanTerakhir()[0]).toContain("STOK PRODUK");
    expect(bot.sedangBerjalan()).toBe(false);
  });

  it("hanya satu loop polling per proses: permintaan kedua diabaikan", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url, opsi) =>
          new Promise((_ok, tolak) =>
            opsi.signal.addEventListener("abort", () =>
              tolak(
                Object.assign(new Error("aborted"), { name: "AbortError" }),
              ),
            ),
          ),
      ),
    );
    const pertama = bot.mulaiPolling();
    expect(pertama).not.toBeNull();
    expect(bot.mulaiPolling()).toBeNull();
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining("sudah berjalan"),
    );
    bot.hentikanPolling();
    await pertama;
    expect(bot.sedangBerjalan()).toBe(false);
  });

  it("konflik 409 (ada polling lain) dicatat lalu dicoba lagi", async () => {
    const fetchPalsu = vi
      .fn()
      .mockResolvedValueOnce(
        galat(409, "Conflict: terminated by other getUpdates request"),
      )
      .mockResolvedValueOnce(balas([]))
      .mockImplementationOnce(async () => {
        bot.hentikanPolling();
        return balas([]);
      });
    vi.stubGlobal("fetch", fetchPalsu);
    await bot.mulaiPolling();
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("proses polling lain"),
    );
    expect(fetchPalsu.mock.calls.length).toBeGreaterThanOrEqual(3);
  });

  it("token tidak valid (401) menghentikan polling tanpa mengulang terus-menerus", async () => {
    const fetchPalsu = vi.fn().mockResolvedValue(galat(401, "Unauthorized"));
    vi.stubGlobal("fetch", fetchPalsu);
    await bot.mulaiPolling();
    expect(fetchPalsu).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("token bot tidak valid"),
    );
    expect(bot.sedangBerjalan()).toBe(false);
  });

  it("jaringan putus: dicatat dan dicoba lagi, aplikasi tidak berhenti", async () => {
    const fetchPalsu = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockImplementationOnce(async () => {
        bot.hentikanPolling();
        return balas([]);
      });
    vi.stubGlobal("fetch", fetchPalsu);
    await bot.mulaiPolling();
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("polling gagal"),
    );
    expect(fetchPalsu).toHaveBeenCalledTimes(2);
  });
});
