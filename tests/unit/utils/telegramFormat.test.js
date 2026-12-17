// Unit test: utils/telegramFormat.js (penyusun teks pesan Telegram, fungsi murni).
import { describe, it, expect } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const fmt = require("../../../utils/telegramFormat");
const { pesanan, produk } = require("../../fixtures/users");

describe("pesananBaru()", () => {
  it("memuat kode, nama, produk, jumlah, total, pembayaran, dan status berhasil dibuat", () => {
    const teks = fmt.pesananBaru(pesanan);
    expect(teks).toMatch(/^PESANAN BARU/);
    expect(teks).toContain("Kode Pesanan: PLT-ABC234");
    expect(teks).toContain("Nama Pelanggan: Fadjar Mufasirin");
    expect(teks).toContain("Produk: Mobil Akrilik Standar Hitam");
    expect(teks).toContain("Jumlah: 2");
    expect(teks).toContain("Total: Rp300.000");
    expect(teks).toContain("Pembayaran: QRIS/Transfer (Belum Dibayar)");
    expect(teks).toMatch(/Status: Berhasil dibuat$/);
  });
});

describe("buktiBaru()", () => {
  it("memberi tahu admin ada bukti yang perlu diperiksa", () => {
    const teks = fmt.buktiBaru({
      ...pesanan,
      statusBayar: "Menunggu Verifikasi",
    });
    expect(teks).toMatch(/^BUKTI PEMBAYARAN BARU/);
    expect(teks).toContain("Status Pembayaran: Menunggu Verifikasi");
    expect(teks).toContain("Total: Rp300.000");
  });
});

describe("detailPesanan()", () => {
  it("memakai baris pesanan yang sama dan menambah status serta waktu pembuatan", () => {
    const teks = fmt.detailPesanan(pesanan);
    expect(teks).toMatch(/^DETAIL PESANAN/);
    expect(teks).toContain("Kode Pesanan: PLT-ABC234");
    expect(teks).toContain("Status Pesanan: Diterima");
    expect(teks).toMatch(/Dibuat: .*2026/);
  });
});

describe("daftarStok()", () => {
  it("memisahkan produk tersedia dan habis, lengkap dengan harga Rupiah", () => {
    const teks = fmt.daftarStok(produk);
    expect(teks).toContain("Tersedia (3):");
    expect(teks).toContain("- Mobil Akrilik Standar Hitam: Rp150.000");
    expect(teks).toContain("Habis (1):");
    expect(teks).toContain("- Mobil Aluminium Standar Hitam: Rp220.000");
  });
  it('menulis pesan khusus bila tidak ada data, dan "(tidak ada)" untuk kelompok kosong', () => {
    expect(fmt.daftarStok([])).toBe("Belum ada data produk.");
    expect(fmt.daftarStok(produk.filter((p) => p.tersedia))).toContain(
      "Habis (0):\n- (tidak ada)",
    );
  });
});

describe("daftarPesanan()", () => {
  it("menampilkan nomor urut, kode, nama, total, status, dan status bayar", () => {
    const teks = fmt.daftarPesanan([pesanan]);
    expect(teks).toContain("1 PESANAN TERBARU");
    expect(teks).toContain(
      "1. PLT-ABC234 | Fadjar Mufasirin | Rp300.000 | Diterima | Belum Dibayar",
    );
  });
  it("daftar kosong", () => {
    expect(fmt.daftarPesanan([])).toBe("Belum ada pesanan.");
  });
});

describe("sambutan", () => {
  it("admin melihat daftar perintah; non-admin hanya melihat Chat ID-nya", () => {
    expect(fmt.sambutanAdmin()).toMatch(
      /\/stok[\s\S]*\/pesanan[\s\S]*\/status/,
    );
    const umum = fmt.sambutanUmum(987654);
    expect(umum).toContain("Chat ID Anda: 987654");
    expect(umum).not.toContain("/stok");
  });
});
