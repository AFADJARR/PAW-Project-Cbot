// Unit test: pemasangan notifikasi Telegram pada proses bisnis (pesanan baru dan bukti pembayaran).
// Yang diuji: notifikasi dikirim SETELAH data tersimpan, dan kegagalan Telegram tidak menggagalkan pesanan.
import { describe, it, expect, vi } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const produkModel = require("../../../models/produkModel");
const pesananModel = require("../../../models/pesananModel");
const telegramService = require("../../../services/telegramService");
const bukti = require("../../../utils/bukti");
const pesananController = require("../../../controllers/pesananController");
const {
  produkTersedia,
  pesanan,
  formPesananValid,
  PNG,
} = require("../../fixtures/users");

function resPalsu() {
  const res = {};
  for (const m of ["status", "json", "render", "redirect"])
    res[m] = vi.fn(() => res);
  return res;
}

describe("pesananController.simpan() + Telegram", () => {
  it("pesanan tersimpan -> notifikasi dikirim sesudah create() dengan kode pesanan yang sama", async () => {
    vi.spyOn(produkModel, "getTersedia").mockResolvedValue(produkTersedia);
    const create = vi
      .spyOn(pesananModel, "create")
      .mockResolvedValue("PLT-ABC234");
    const notif = vi
      .spyOn(telegramService, "notifPesananBaru")
      .mockResolvedValue(true);
    const res = resPalsu();
    await pesananController.simpan(
      { body: formPesananValid, flash: vi.fn() },
      res,
      vi.fn(),
    );
    expect(notif).toHaveBeenCalledWith("PLT-ABC234");
    expect(create.mock.invocationCallOrder[0]).toBeLessThan(
      notif.mock.invocationCallOrder[0],
    );
  });

  it("Telegram gagal (false) -> pelanggan tetap diarahkan ke halaman status", async () => {
    vi.spyOn(produkModel, "getTersedia").mockResolvedValue(produkTersedia);
    vi.spyOn(pesananModel, "create").mockResolvedValue("PLT-ABC234");
    vi.spyOn(telegramService, "notifPesananBaru").mockResolvedValue(false);
    const res = resPalsu();
    const next = vi.fn();
    await pesananController.simpan(
      { body: formPesananValid, flash: vi.fn() },
      res,
      next,
    );
    expect(res.redirect).toHaveBeenCalledWith("/status?kode=PLT-ABC234");
    expect(next).not.toHaveBeenCalled();
  });

  it("data tidak valid -> tidak ada notifikasi", async () => {
    vi.spyOn(produkModel, "getTersedia").mockResolvedValue(produkTersedia);
    const notif = vi
      .spyOn(telegramService, "notifPesananBaru")
      .mockResolvedValue(true);
    await pesananController.simpan(
      { body: { ...formPesananValid, nama: "" } },
      resPalsu(),
      vi.fn(),
    );
    expect(notif).not.toHaveBeenCalled();
  });

  it("penyimpanan ke database gagal -> tidak ada notifikasi, error diteruskan", async () => {
    vi.spyOn(produkModel, "getTersedia").mockResolvedValue(produkTersedia);
    const err = new Error("db mati");
    vi.spyOn(pesananModel, "create").mockRejectedValue(err);
    const notif = vi
      .spyOn(telegramService, "notifPesananBaru")
      .mockResolvedValue(true);
    const next = vi.fn();
    await pesananController.simpan(
      { body: formPesananValid, flash: vi.fn() },
      resPalsu(),
      next,
    );
    expect(notif).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(err);
  });

  it("tanpa kredensial Telegram, pesanan tetap berjalan normal (integrasi nonaktif)", async () => {
    vi.spyOn(produkModel, "getTersedia").mockResolvedValue(produkTersedia);
    vi.spyOn(pesananModel, "create").mockResolvedValue("PLT-ABC234");
    const cari = vi.spyOn(pesananModel, "findByKode");
    const res = resPalsu();
    await pesananController.simpan(
      { body: formPesananValid, flash: vi.fn() },
      res,
      vi.fn(),
    );
    expect(res.redirect).toHaveBeenCalledWith("/status?kode=PLT-ABC234");
    expect(cari).not.toHaveBeenCalled(); // notifikasi nonaktif tidak membebani database
  });
});

describe("pesananController.uploadBukti() + Telegram", () => {
  it("bukti tersimpan -> admin diberi tahu", async () => {
    vi.spyOn(pesananModel, "findByKode").mockResolvedValue({
      ...pesanan,
      buktiBayar: null,
    });
    vi.spyOn(bukti, "simpan").mockResolvedValue("b".repeat(32) + ".png");
    vi.spyOn(pesananModel, "setBukti").mockResolvedValue(1);
    vi.spyOn(bukti, "hapus").mockResolvedValue();
    const notif = vi
      .spyOn(telegramService, "notifBuktiBaru")
      .mockResolvedValue(true);
    await pesananController.uploadBukti(
      { body: { kode: "PLT-ABC234" }, file: { buffer: PNG }, flash: vi.fn() },
      resPalsu(),
      vi.fn(),
    );
    expect(notif).toHaveBeenCalledWith("PLT-ABC234");
  });

  it("upload ditolak -> tidak ada notifikasi", async () => {
    vi.spyOn(pesananModel, "findByKode").mockResolvedValue({
      ...pesanan,
      metodeBayar: "Tunai",
    });
    const notif = vi
      .spyOn(telegramService, "notifBuktiBaru")
      .mockResolvedValue(true);
    await pesananController.uploadBukti(
      { body: { kode: "PLT-ABC234" }, file: { buffer: PNG }, flash: vi.fn() },
      resPalsu(),
      vi.fn(),
    );
    expect(notif).not.toHaveBeenCalled();
  });
});
