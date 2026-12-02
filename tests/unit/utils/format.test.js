// Unit test: utils/format.js (format Rupiah dan tanggal)
import { describe, it, expect } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { formatRupiah, formatTanggal } = require("../../../utils/format");

describe("formatRupiah()", () => {
  it("memberi pemisah ribuan titik", () => {
    expect(formatRupiah(150000)).toBe("Rp150.000");
    expect(formatRupiah(1250000)).toBe("Rp1.250.000");
  });
  it("menerima angka dalam bentuk teks (mysql2 DECIMAL)", () => {
    expect(formatRupiah("185000")).toBe("Rp185.000");
  });
  it("nol tetap tampil", () => expect(formatRupiah(0)).toBe("Rp0"));
});

describe("formatTanggal()", () => {
  it('mengembalikan "-" untuk nilai kosong atau tidak valid', () => {
    expect(formatTanggal(null)).toBe("-");
    expect(formatTanggal("bukan tanggal")).toBe("-");
  });
  it("mengubah ke zona WIB (UTC+7)", () => {
    const hasil = formatTanggal(new Date("2026-11-17T10:00:00Z"));
    expect(hasil).toMatch(/17/);
    expect(hasil).toMatch(/17[.:]00/); // 10:00 UTC = 17:00 WIB
  });
  it('menerima teks "YYYY-MM-DD HH:MM:SS"', () => {
    expect(formatTanggal("2026-11-17 10:00:00")).toMatch(/17[.:]00/);
  });
});
