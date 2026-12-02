// Unit test: models/*. Koneksi MySQL TIDAK dipakai; pool.query di-mock sehingga yang diuji
// adalah logika model (susunan SQL berparameter, pembulatan tipe data, pembuatan kode pesanan).
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const pool = require("../../../config/db");
const pesananModel = require("../../../models/pesananModel");
const produkModel = require("../../../models/produkModel");
const adminModel = require("../../../models/adminModel");
const { produk, pesanan } = require("../../fixtures/users");

let query;
beforeEach(() => {
  query = vi.spyOn(pool, "query");
});

describe("pesananModel.create()", () => {
  const input = {
    nama: "Budi",
    noHp: "0812",
    teksPlat: "AB1",
    warna: "Hitam",
    jumlah: 3,
    metodeBayar: "Tunai",
    produk: produk[0],
  };

  it("menghitung total dari harga produk di database x jumlah, bukan dari input", async () => {
    query.mockResolvedValue([{ affectedRows: 1 }]);
    const kode = await pesananModel.create(input);
    expect(kode).toMatch(/^PLT-[A-HJ-NP-Z2-9]{6}$/);
    const [sql, params] = query.mock.calls[0];
    expect(sql).toMatch(/INSERT INTO pesanan/);
    expect(params).toContain(450000); // 150000 x 3
    expect(params).toContain("Belum Dibayar");
    expect(params).toContain("Diterima");
  });

  it("mencoba kode lain bila kode kebetulan sudah dipakai (ER_DUP_ENTRY)", async () => {
    const dup = Object.assign(new Error("dup"), { code: "ER_DUP_ENTRY" });
    query
      .mockRejectedValueOnce(dup)
      .mockResolvedValueOnce([{ affectedRows: 1 }]);
    const kode = await pesananModel.create(input);
    expect(kode).toMatch(/^PLT-/);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("menyerah dan melempar error setelah 5 kali bentrok, atau untuk error lain", async () => {
    const dup = Object.assign(new Error("dup"), { code: "ER_DUP_ENTRY" });
    query.mockRejectedValue(dup);
    await expect(pesananModel.create(input)).rejects.toThrow("dup");
    expect(query).toHaveBeenCalledTimes(5);

    query.mockReset();
    query.mockRejectedValue(new Error("koneksi putus"));
    await expect(pesananModel.create(input)).rejects.toThrow("koneksi putus");
    expect(query).toHaveBeenCalledTimes(1);
  });
});

describe("pesananModel pencarian dan filter", () => {
  it("findByKode() membulatkan angka dan mengembalikan null bila tidak ada", async () => {
    query.mockResolvedValueOnce([
      [{ ...pesanan, jumlah: "2", hargaSatuan: "150000", total: "300000" }],
    ]);
    const p = await pesananModel.findByKode("PLT-ABC234");
    expect(p.total).toBe(300000);
    expect(typeof p.jumlah).toBe("number");

    query.mockResolvedValueOnce([[]]);
    expect(await pesananModel.findByKode("PLT-ZZZZZZ")).toBeNull();
  });

  it("findById() null bila tidak ada", async () => {
    query.mockResolvedValueOnce([[]]);
    expect(await pesananModel.findById(99)).toBeNull();
  });

  it("list() menyusun WHERE berparameter dari semua filter, tanpa memasukkan teks user ke SQL", async () => {
    query.mockResolvedValue([[]]);
    await pesananModel.list(
      {
        status: "Diproses",
        bayar: "Sudah Dibayar",
        dari: "2026-11-01",
        sampai: "2026-11-30",
        q: "PLT'; DROP",
      },
      50,
    );
    const [sql, params] = query.mock.calls[0];
    expect(sql).toMatch(/p\.status = \?/);
    expect(sql).toMatch(/p\.status_bayar = \?/);
    expect(sql).toMatch(/p\.kode LIKE \?/);
    expect(sql).not.toMatch(/DROP/);
    expect(params).toEqual([
      "Diproses",
      "Sudah Dibayar",
      "2026-11-01 00:00:00",
      "2026-12-01 00:00:00",
      "PLT'; DROP%",
      50,
    ]);
  });

  it("list() mengabaikan nilai status yang tidak dikenal", async () => {
    query.mockResolvedValue([[]]);
    await pesananModel.list({ status: "Hacked", bayar: "Gratis" });
    expect(query.mock.calls[0][0]).not.toMatch(/WHERE/);
  });
});

describe("pesananModel update", () => {
  it("updateStatus() menolak status tidak dikenal tanpa menyentuh database", async () => {
    expect(await pesananModel.updateStatus(1, "Selesai")).toBe(0);
    expect(query).not.toHaveBeenCalled();
  });
  it("updateStatus() menyimpan status yang valid", async () => {
    query.mockResolvedValue([{ affectedRows: 1 }]);
    expect(await pesananModel.updateStatus(1, "Diproses")).toBe(1);
  });

  it("updateBayar(): Belum Dibayar ikut menghapus kolom bukti", async () => {
    query.mockResolvedValue([{ affectedRows: 1 }]);
    await pesananModel.updateBayar(5, "Belum Dibayar");
    expect(query.mock.calls[0][0]).toMatch(/bukti_bayar = NULL/);
  });
  it("updateBayar(): Sudah Dibayar hanya mengubah status", async () => {
    query.mockResolvedValue([{ affectedRows: 1 }]);
    expect(await pesananModel.updateBayar(5, "Sudah Dibayar")).toBe(1);
    expect(query.mock.calls[0][0]).not.toMatch(/bukti_bayar/);
  });
  it('updateBayar(): admin tidak boleh mengisi "Menunggu Verifikasi" langsung', async () => {
    expect(await pesananModel.updateBayar(5, "Menunggu Verifikasi")).toBe(0);
    expect(query).not.toHaveBeenCalled();
  });

  it("setBukti() hanya untuk QRIS/Transfer yang belum lunas (dijaga di WHERE)", async () => {
    query.mockResolvedValue([{ affectedRows: 1 }]);
    await pesananModel.setBukti(5, "x.png");
    const sql = query.mock.calls[0][0];
    expect(sql).toMatch(/metode_bayar = 'QRIS\/Transfer'/);
    expect(sql).toMatch(/status_bayar <> 'Sudah Dibayar'/);
  });

  it("hitungBayar() mengembalikan angka", async () => {
    query.mockResolvedValue([[{ n: "3" }]]);
    expect(await pesananModel.hitungBayar("Menunggu Verifikasi")).toBe(3);
  });
});

describe("pesananModel.rekap()", () => {
  it("melengkapi semua status (yang kosong = 0) dan menghitung total, terbayar, belum dibayar", async () => {
    query.mockResolvedValue([
      [
        {
          status: "Diterima",
          jumlah: "2",
          nilai: "300000",
          terbayar: "100000",
        },
        {
          status: "Sudah Diambil",
          jumlah: "1",
          nilai: "150000",
          terbayar: "150000",
        },
      ],
    ]);
    const r = await pesananModel.rekap({});
    expect(r.perStatus.map((s) => s.status)).toEqual(pesananModel.STATUS);
    expect(r.perStatus.find((s) => s.status === "Diproses").jumlah).toBe(0);
    expect(r).toMatchObject({
      jumlah: 3,
      nilai: 450000,
      terbayar: 250000,
      belumDibayar: 200000,
    });
  });
});

describe("produkModel", () => {
  const baris = {
    id: 1,
    jenisKendaraan: "Mobil",
    bahan: "Akrilik",
    varian: "Standar",
    harga: "150000",
    tersedia: 1,
  };

  it("getAll() mengubah harga ke angka dan tersedia ke boolean", async () => {
    query.mockResolvedValue([[baris]]);
    expect(await produkModel.getAll()).toEqual([
      { ...baris, harga: 150000, tersedia: true },
    ]);
  });
  it("getAll(jenis) memakai filter berparameter", async () => {
    query.mockResolvedValue([[]]);
    await produkModel.getAll("Motor");
    expect(query.mock.calls[0][1]).toEqual(["Motor"]);
  });
  it("getTersedia() membuang produk yang habis", async () => {
    query.mockResolvedValue([[baris, { ...baris, id: 2, tersedia: 0 }]]);
    const hasil = await produkModel.getTersedia();
    expect(hasil).toHaveLength(1);
    expect(hasil[0].id).toBe(1);
  });
  it("getById() null bila tidak ada", async () => {
    query.mockResolvedValue([[]]);
    expect(await produkModel.getById(99)).toBeNull();
  });
  it("create(), update(), setTersedia(), hitung()", async () => {
    query.mockResolvedValueOnce([{ insertId: 7 }]);
    expect(
      await produkModel.create({
        jenisKendaraan: "Mobil",
        bahan: "A",
        varian: "B",
        harga: 1000,
        tersedia: true,
      }),
    ).toBe(7);
    query.mockResolvedValueOnce([{ affectedRows: 1 }]);
    expect(
      await produkModel.update(1, {
        jenisKendaraan: "Mobil",
        bahan: "A",
        varian: "B",
        harga: 1000,
        tersedia: false,
      }),
    ).toBe(1);
    query.mockResolvedValueOnce([{ affectedRows: 1 }]);
    expect(await produkModel.setTersedia(1, false)).toBe(1);
    expect(query.mock.calls[2][1]).toEqual([0, 1]);
    query.mockResolvedValueOnce([[{ total: "6", tersedia: "5" }]]);
    expect(await produkModel.hitung()).toEqual({ total: 6, tersedia: 5 });
  });
});

describe("adminModel.findByUsername()", () => {
  it("mengembalikan admin atau null", async () => {
    query.mockResolvedValueOnce([
      [{ id: 1, username: "admin", passwordHash: "h" }],
    ]);
    expect((await adminModel.findByUsername("admin")).username).toBe("admin");
    query.mockResolvedValueOnce([[]]);
    expect(await adminModel.findByUsername("tidakada")).toBeNull();
  });
});
