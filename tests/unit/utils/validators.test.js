// Unit test: utils/validators.js (validasi input pesanan, produk, tanggal, kode pesanan)
import { describe, it, expect } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const v = require("../../../utils/validators");
const { formPesananValid, produkTersedia } = require("../../fixtures/users");

describe("teks()", () => {
  it("merapikan spasi dan membuang karakter kontrol", () => {
    expect(v.teks("  halo \n\t  dunia\u0000 ")).toBe("halo dunia");
  });
  it("mengembalikan string kosong untuk nilai bukan string", () => {
    expect(v.teks(123)).toBe("");
    expect(v.teks(null)).toBe("");
    expect(v.teks(undefined)).toBe("");
  });
});

describe("validasiPesanan()", () => {
  it("menerima form yang valid dan menormalkan teks plat ke huruf besar", () => {
    const r = v.validasiPesanan(
      { ...formPesananValid, teksPlat: "ab 1234 cd" },
      produkTersedia,
    );
    expect(r.errors).toEqual({});
    expect(r.data.teksPlat).toBe("AB 1234 CD");
    expect(r.data.jumlah).toBe(2);
    expect(r.pilihan.id).toBe(1);
  });

  it("menolak body kosong dengan semua pesan kesalahan wajib", () => {
    const r = v.validasiPesanan(undefined, produkTersedia);
    expect(Object.keys(r.errors)).toEqual(
      expect.arrayContaining([
        "nama",
        "noHp",
        "teksPlat",
        "jumlah",
        "produkId",
        "metodeBayar",
      ]),
    );
  });

  it.each([
    ["nama berisi angka", { nama: "Budi123" }, "nama"],
    ["nama terlalu pendek", { nama: "B" }, "nama"],
    ["nomor HP bukan 08", { noHp: "12345" }, "noHp"],
    ["nomor HP kosong", { noHp: "" }, "noHp"],
    ["teks plat berisi simbol", { teksPlat: "AB-12!" }, "teksPlat"],
    ["teks plat lebih dari 9 karakter", { teksPlat: "ABCDEFGHIJ" }, "teksPlat"],
    ["jumlah nol", { jumlah: "0" }, "jumlah"],
    ["jumlah lebih dari 10", { jumlah: "11" }, "jumlah"],
    ["jumlah pecahan", { jumlah: "1.5" }, "jumlah"],
    ["produk tidak tersedia", { produkId: "3" }, "produkId"],
    ["produk tidak dikenal", { produkId: "999" }, "produkId"],
    ["metode bayar tidak dikenal", { metodeBayar: "Kripto" }, "metodeBayar"],
  ])("menolak %s", (_nama, ubah, kolom) => {
    const r = v.validasiPesanan(
      { ...formPesananValid, ...ubah },
      produkTersedia,
    );
    expect(r.errors[kolom]).toBeTruthy();
  });

  it("menormalkan nomor HP +62 dan 62 menjadi 08", () => {
    expect(
      v.validasiPesanan(
        { ...formPesananValid, noHp: "+62 812-3456-7890" },
        produkTersedia,
      ).data.noHp,
    ).toBe("081234567890");
    expect(
      v.validasiPesanan(
        { ...formPesananValid, noHp: "6281234567890" },
        produkTersedia,
      ).data.noHp,
    ).toBe("081234567890");
  });

  it("memaksa warna Hitam untuk varian Standar, walau pelanggan memilih warna lain", () => {
    const r = v.validasiPesanan(
      { ...formPesananValid, produkId: "1", warna: "Merah" },
      produkTersedia,
    );
    expect(r.data.warna).toBe("Hitam");
  });

  it("mengizinkan pilihan warna untuk varian Custom, dan menolak warna di luar daftar", () => {
    const ok = v.validasiPesanan(
      { ...formPesananValid, produkId: "2", warna: "Merah" },
      produkTersedia,
    );
    expect(ok.data.warna).toBe("Merah");
    const salah = v.validasiPesanan(
      { ...formPesananValid, produkId: "2", warna: "Ungu" },
      produkTersedia,
    );
    expect(salah.errors.warna).toBeTruthy();
  });
});

describe("validasiProduk()", () => {
  const valid = {
    jenisKendaraan: "Motor",
    bahan: "Akrilik",
    varian: "Standar Hitam",
    harga: "100000",
    tersedia: "1",
  };

  it("menerima data produk valid", () => {
    const r = v.validasiProduk(valid);
    expect(r.errors).toEqual({});
    expect(r.data).toMatchObject({ harga: 100000, tersedia: true });
  });

  it("checkbox tersedia yang tidak dicentang menjadi false", () => {
    expect(
      v.validasiProduk({ ...valid, tersedia: undefined }).data.tersedia,
    ).toBe(false);
  });

  it.each([
    [{ jenisKendaraan: "Truk" }, "jenisKendaraan"],
    [{ bahan: "" }, "bahan"],
    [{ varian: "<script>" }, "varian"],
    [{ harga: "500" }, "harga"],
    [{ harga: "99999999" }, "harga"],
    [{ harga: "abc" }, "harga"],
  ])("menolak %j", (ubah, kolom) => {
    expect(v.validasiProduk({ ...valid, ...ubah }).errors[kolom]).toBeTruthy();
  });
});

describe("tanggal()", () => {
  it("menerima tanggal valid", () =>
    expect(v.tanggal("2026-11-17")).toBe("2026-11-17"));
  it("menolak format salah dan tanggal yang tidak ada", () => {
    expect(v.tanggal("17-11-2026")).toBeNull();
    expect(v.tanggal("2026-02-30")).toBeNull();
    expect(v.tanggal("")).toBeNull();
  });
});

describe("kodePesanan()", () => {
  it("menerima kode valid dan mengubahnya ke huruf besar", () => {
    expect(v.kodePesanan(" plt-abc234 ")).toBe("PLT-ABC234");
  });
  it("menolak kode yang formatnya salah atau memuat karakter terlarang (0, 1, I, O)", () => {
    expect(v.kodePesanan("PLT-ABC")).toBeNull();
    expect(v.kodePesanan("PLT-ABC0O1")).toBeNull();
    expect(v.kodePesanan("PLT-ABC234' OR 1=1")).toBeNull();
    expect(v.kodePesanan(undefined)).toBeNull();
  });
});
