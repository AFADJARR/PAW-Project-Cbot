// Unit test: utils/bukti.js (deteksi jenis file dari isi, nama file aman)
import { describe, it, expect, afterEach } from "vitest";
import { createRequire } from "module";
import fs from "fs";

const require = createRequire(import.meta.url);
const bukti = require("../../../utils/bukti");
const { PNG, JPG, WEBP, TEKS_PALSU } = require("../../fixtures/users");

describe("deteksiTipe()", () => {
  it("mengenali PNG, JPG, dan WebP dari byte awal", () => {
    expect(bukti.deteksiTipe(PNG)).toBe("png");
    expect(bukti.deteksiTipe(JPG)).toBe("jpg");
    expect(bukti.deteksiTipe(WEBP)).toBe("webp");
  });
  it("menolak teks, buffer terlalu pendek, dan bukan buffer", () => {
    expect(bukti.deteksiTipe(TEKS_PALSU)).toBeNull();
    expect(bukti.deteksiTipe(Buffer.from([0xff, 0xd8]))).toBeNull();
    expect(bukti.deteksiTipe("string biasa")).toBeNull();
  });
});

describe("lokasi() dan mimeDari()", () => {
  it("hanya menerima nama file acak 32 hex + ekstensi gambar", () => {
    expect(bukti.lokasi("a".repeat(32) + ".png")).toMatch(/uploads[\\/]bukti/);
  });
  it("menolak path traversal dan nama sembarang", () => {
    expect(bukti.lokasi("../../.env")).toBeNull();
    expect(bukti.lokasi("shell.php")).toBeNull();
    expect(bukti.lokasi(null)).toBeNull();
  });
  it("memetakan ekstensi ke MIME type", () => {
    expect(bukti.mimeDari("x.jpg")).toBe("image/jpeg");
    expect(bukti.mimeDari("x.png")).toBe("image/png");
    expect(bukti.mimeDari("x.webp")).toBe("image/webp");
    expect(bukti.mimeDari("x.exe")).toBe("application/octet-stream");
  });
});

describe("simpan() dan hapus()", () => {
  let tersimpan = null;
  afterEach(async () => {
    if (tersimpan) await bukti.hapus(tersimpan);
    tersimpan = null;
  });

  it("menyimpan file dengan nama acak lalu bisa dihapus", async () => {
    tersimpan = await bukti.simpan(PNG, "png");
    expect(tersimpan).toMatch(/^[a-f0-9]{32}\.png$/);
    expect(fs.existsSync(bukti.lokasi(tersimpan))).toBe(true);
    await bukti.hapus(tersimpan);
    expect(fs.existsSync(bukti.lokasi(tersimpan))).toBe(false);
    tersimpan = null;
  });

  it("hapus() tidak error untuk nama tidak valid atau file yang sudah tidak ada", async () => {
    await expect(bukti.hapus("../../etc/passwd")).resolves.toBeUndefined();
    await expect(bukti.hapus("b".repeat(32) + ".png")).resolves.toBeUndefined();
  });
});
