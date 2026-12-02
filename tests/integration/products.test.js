// Integration test: sisi admin (kelola produk, kelola pesanan, verifikasi pembayaran, rekap)
// request -> login/CSRF -> controller -> model (di-stub) -> response
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const {
  app,
  produkModel,
  pesananModel,
  adminModel,
  geminiService,
  bukti,
  data,
  ambilCsrf,
  loginAdmin,
} = require("../fixtures/users");

describe("Produk", () => {
  let agent, csrf;
  beforeEach(async () => {
    ({ agent, csrf } = await loginAdmin(vi));
  });

  const kirim = (url, body = {}) =>
    agent
      .post(url)
      .type("form")
      .send({ _csrf: csrf, ...body });

  describe("Kelola produk", () => {
    const formProduk = {
      jenisKendaraan: "Motor",
      bahan: "Kuningan",
      varian: "Standar Hitam",
      harga: "120000",
      tersedia: "1",
    };

    it("daftar, form tambah, dan form ubah tampil", async () => {
      vi.spyOn(produkModel, "getAll").mockResolvedValue(data.produk);
      vi.spyOn(produkModel, "getById").mockResolvedValue(data.produk[0]);
      expect((await agent.get("/admin/produk")).status).toBe(200);
      expect((await agent.get("/admin/produk/baru")).status).toBe(200);
      expect((await agent.get("/admin/produk/1/ubah")).status).toBe(200);
    });

    it("ubah produk yang tidak ada: 404", async () => {
      vi.spyOn(produkModel, "getById").mockResolvedValue(null);
      expect((await agent.get("/admin/produk/99/ubah")).status).toBe(404);
    });

    it("tambah produk valid: tersimpan lalu redirect", async () => {
      const create = vi.spyOn(produkModel, "create").mockResolvedValue(7);
      const res = await kirim("/admin/produk", formProduk);
      expect(res.status).toBe(302);
      expect(res.headers.location).toBe("/admin/produk");
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ harga: 120000, tersedia: true }),
      );
    });

    it("tambah produk tidak valid: 422 dan tidak disimpan", async () => {
      const create = vi.spyOn(produkModel, "create");
      const res = await kirim("/admin/produk", { ...formProduk, harga: "10" });
      expect(res.status).toBe(422);
      expect(create).not.toHaveBeenCalled();
    });

    it("kombinasi produk kembar (ER_DUP_ENTRY): 422 dengan pesan", async () => {
      vi.spyOn(produkModel, "create").mockRejectedValue(
        Object.assign(new Error("dup"), { code: "ER_DUP_ENTRY" }),
      );
      const res = await kirim("/admin/produk", formProduk);
      expect(res.status).toBe(422);
      expect(res.text).toContain("sudah ada");
    });

    it("ubah produk yang ada lalu redirect; produk hilang: 404", async () => {
      vi.spyOn(produkModel, "update").mockResolvedValue(1);
      expect((await kirim("/admin/produk/1", formProduk)).status).toBe(302);
      vi.spyOn(produkModel, "update").mockResolvedValue(0);
      vi.spyOn(produkModel, "getById").mockResolvedValue(null);
      expect((await kirim("/admin/produk/99", formProduk)).status).toBe(404);
    });

    it("tandai Habis: status produk dibalik", async () => {
      vi.spyOn(produkModel, "getById").mockResolvedValue(data.produk[0]);
      const set = vi.spyOn(produkModel, "setTersedia").mockResolvedValue(1);
      await kirim("/admin/produk/1/toggle");
      expect(set).toHaveBeenCalledWith(1, false);
    });

    it("toggle produk yang tidak ada: 404", async () => {
      vi.spyOn(produkModel, "getById").mockResolvedValue(null);
      expect((await kirim("/admin/produk/99/toggle")).status).toBe(404);
    });
  });

  describe("Data produk untuk pelanggan", () => {
    it("GET /api/produk?jenis=Motor meneruskan filter ke model", async () => {
      const spy = vi
        .spyOn(produkModel, "getAll")
        .mockResolvedValue([data.produk[3]]);
      const res = await request(app).get("/api/produk?jenis=Motor");
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(spy).toHaveBeenCalledWith("Motor");
    });

    it("beranda menampilkan produk tersedia sesuai jenis yang dipilih", async () => {
      vi.spyOn(produkModel, "getTersedia").mockResolvedValue(
        data.produkTersedia.filter((p) => p.jenisKendaraan === "Mobil"),
      );
      const res = await request(app).get("/?jenis=Mobil");
      expect(res.status).toBe(200);
      expect(res.text).toContain("Rp150.000");
    });

    it("produk dengan akses tanpa login ke form admin dialihkan", async () => {
      const res = await request(app).get("/admin/produk/baru");
      expect(res.status).toBe(302);
    });
  });
});

describe("Pesanan dan rekap admin", () => {
  let agent, csrf;
  beforeEach(async () => {
    ({ agent, csrf } = await loginAdmin(vi));
  });

  const kirim = (url, body = {}) =>
    agent
      .post(url)
      .type("form")
      .send({ _csrf: csrf, ...body });

  describe("Kelola pesanan", () => {
    it("GET /admin/pesanan menampilkan daftar dan meneruskan filter yang valid saja", async () => {
      const list = vi
        .spyOn(pesananModel, "list")
        .mockResolvedValue([
          {
            ...data.pesanan,
            statusBayar: "Menunggu Verifikasi",
            buktiBayar: "a".repeat(32) + ".png",
          },
        ]);
      const res = await agent.get(
        "/admin/pesanan?status=Diproses&bayar=Gratis&q=plt-abc",
      );
      expect(res.status).toBe(200);
      expect(res.text).toContain("Lihat bukti");
      expect(res.text).toContain("Setujui");
      expect(list.mock.calls[0][0]).toMatchObject({
        status: "Diproses",
        bayar: "",
        q: "PLT-ABC",
      });
    });

    it("ubah status berhasil lalu kembali ke daftar", async () => {
      vi.spyOn(pesananModel, "findById").mockResolvedValue(data.pesanan);
      const update = vi
        .spyOn(pesananModel, "updateStatus")
        .mockResolvedValue(1);
      const res = await kirim("/admin/pesanan/10/status", {
        status: "Diproses",
        kembali: "/admin/pesanan?status=Diterima",
      });
      expect(res.status).toBe(302);
      expect(res.headers.location).toBe("/admin/pesanan?status=Diterima");
      expect(update).toHaveBeenCalledWith(10, "Diproses");
    });

    it("tanpa token CSRF: 403 dan tidak ada perubahan", async () => {
      const update = vi.spyOn(pesananModel, "updateStatus");
      const res = await agent
        .post("/admin/pesanan/10/status")
        .type("form")
        .send({ status: "Diproses" });
      expect(res.status).toBe(403);
      expect(update).not.toHaveBeenCalled();
    });

    it("status tidak dikenal ditolak (400)", async () => {
      const res = await kirim("/admin/pesanan/10/status", {
        status: "Selesai",
      });
      expect(res.status).toBe(400);
    });

    it("pesanan tidak ada: 404", async () => {
      vi.spyOn(pesananModel, "findById").mockResolvedValue(null);
      const res = await kirim("/admin/pesanan/999/status", {
        status: "Diproses",
      });
      expect(res.status).toBe(404);
    });

    it('"Sudah Diambil" ditolak bila belum lunas (status tidak diubah)', async () => {
      vi.spyOn(pesananModel, "findById").mockResolvedValue({
        ...data.pesanan,
        statusBayar: "Belum Dibayar",
      });
      const update = vi.spyOn(pesananModel, "updateStatus");
      const res = await kirim("/admin/pesanan/10/status", {
        status: "Sudah Diambil",
      });
      expect(res.status).toBe(302);
      expect(update).not.toHaveBeenCalled();
    });

    it('"Sudah Diambil" diizinkan setelah Sudah Dibayar', async () => {
      vi.spyOn(pesananModel, "findById").mockResolvedValue({
        ...data.pesanan,
        statusBayar: "Sudah Dibayar",
      });
      const update = vi
        .spyOn(pesananModel, "updateStatus")
        .mockResolvedValue(1);
      await kirim("/admin/pesanan/10/status", { status: "Sudah Diambil" });
      expect(update).toHaveBeenCalledWith(10, "Sudah Diambil");
    });

    it("redirect ke alamat luar diabaikan (anti open redirect)", async () => {
      vi.spyOn(pesananModel, "findById").mockResolvedValue(data.pesanan);
      vi.spyOn(pesananModel, "updateStatus").mockResolvedValue(1);
      const res = await kirim("/admin/pesanan/10/status", {
        status: "Diproses",
        kembali: "https://situs-jahat.example",
      });
      expect(res.headers.location).toBe("/admin/pesanan");
    });
  });

  describe("Verifikasi pembayaran", () => {
    it("Setujui: status bayar menjadi Sudah Dibayar", async () => {
      vi.spyOn(pesananModel, "findById").mockResolvedValue({
        ...data.pesanan,
        statusBayar: "Menunggu Verifikasi",
      });
      const upd = vi.spyOn(pesananModel, "updateBayar").mockResolvedValue(1);
      const res = await kirim("/admin/pesanan/10/bayar", {
        statusBayar: "Sudah Dibayar",
      });
      expect(res.status).toBe(302);
      expect(upd).toHaveBeenCalledWith(10, "Sudah Dibayar");
    });

    it("Tolak: kembali Belum Dibayar dan file bukti dihapus", async () => {
      const nama = "c".repeat(32) + ".png";
      vi.spyOn(pesananModel, "findById").mockResolvedValue({
        ...data.pesanan,
        statusBayar: "Menunggu Verifikasi",
        buktiBayar: nama,
      });
      vi.spyOn(pesananModel, "updateBayar").mockResolvedValue(1);
      const hapus = vi.spyOn(bukti, "hapus").mockResolvedValue();
      await kirim("/admin/pesanan/10/bayar", { statusBayar: "Belum Dibayar" });
      expect(hapus).toHaveBeenCalledWith(nama);
    });

    it("pesanan yang sudah diambil tidak bisa dikembalikan ke Belum Dibayar", async () => {
      vi.spyOn(pesananModel, "findById").mockResolvedValue({
        ...data.pesanan,
        status: "Sudah Diambil",
        statusBayar: "Sudah Dibayar",
      });
      const upd = vi.spyOn(pesananModel, "updateBayar");
      await kirim("/admin/pesanan/10/bayar", { statusBayar: "Belum Dibayar" });
      expect(upd).not.toHaveBeenCalled();
    });

    it('admin tidak boleh mengisi "Menunggu Verifikasi" (400)', async () => {
      const res = await kirim("/admin/pesanan/10/bayar", {
        statusBayar: "Menunggu Verifikasi",
      });
      expect(res.status).toBe(400);
    });

    it("pesanan tidak ada: 404", async () => {
      vi.spyOn(pesananModel, "findById").mockResolvedValue(null);
      expect(
        (
          await kirim("/admin/pesanan/999/bayar", {
            statusBayar: "Sudah Dibayar",
          })
        ).status,
      ).toBe(404);
    });
  });

  describe("Melihat bukti pembayaran", () => {
    it("tanpa login: dialihkan ke login", async () => {
      const res = await request(app).get("/admin/pesanan/10/bukti");
      expect(res.status).toBe(302);
    });

    it("pesanan tanpa bukti: 404", async () => {
      vi.spyOn(pesananModel, "findById").mockResolvedValue(data.pesanan);
      const res = await agent.get("/admin/pesanan/10/bukti");
      expect(res.status).toBe(404);
    });

    it("bukti ada: gambar dikirim inline dengan header aman", async () => {
      const nama = await bukti.simpan(data.PNG, "png");
      try {
        vi.spyOn(pesananModel, "findById").mockResolvedValue({
          ...data.pesanan,
          buktiBayar: nama,
        });
        const res = await agent.get("/admin/pesanan/10/bukti");
        expect(res.status).toBe(200);
        expect(res.headers["content-type"]).toMatch(/image\/png/);
        expect(res.headers["cache-control"]).toBe("private, no-store");
        expect(res.headers["content-disposition"]).toBe("inline");
      } finally {
        await bukti.hapus(nama);
      }
    });

    it("nama file di database tidak valid (path traversal): 404", async () => {
      vi.spyOn(pesananModel, "findById").mockResolvedValue({
        ...data.pesanan,
        buktiBayar: "../../.env",
      });
      expect((await agent.get("/admin/pesanan/10/bukti")).status).toBe(404);
    });

    it("nama valid tetapi file sudah hilang dari disk: 404", async () => {
      vi.spyOn(pesananModel, "findById").mockResolvedValue({
        ...data.pesanan,
        buktiBayar: "d".repeat(32) + ".png",
      });
      expect((await agent.get("/admin/pesanan/10/bukti")).status).toBe(404);
    });
  });

  describe("Rekap", () => {
    it("menampilkan ringkasan sesuai filter tanggal yang valid", async () => {
      const rekap = vi.spyOn(pesananModel, "rekap").mockResolvedValue({
        perStatus: pesananModel.STATUS.map((status) => ({
          status,
          jumlah: 0,
          nilai: 0,
          terbayar: 0,
        })),
        jumlah: 0,
        nilai: 0,
        terbayar: 0,
        belumDibayar: 0,
      });
      vi.spyOn(pesananModel, "list").mockResolvedValue([]);
      const res = await agent.get(
        "/admin/rekap?dari=2026-11-01&sampai=2026-02-30",
      );
      expect(res.status).toBe(200);
      expect(rekap.mock.calls[0][0]).toMatchObject({
        dari: "2026-11-01",
        sampai: "",
      }); // tanggal palsu dibuang
    });
  });
});
