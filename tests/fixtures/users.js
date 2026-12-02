// tests/fixtures/users.js
// Satu-satunya file fixtures: data contoh (admin, produk, pesanan, isi file gambar)
// dan alat bantu login admin untuk integration test.
const bcrypt = require("bcryptjs");

const PASSWORD_ADMIN = "sandi-admin-uji";

const admin = {
  id: 1,
  username: "admin",
  passwordHash: bcrypt.hashSync(PASSWORD_ADMIN, 4),
};

const produk = [
  {
    id: 1,
    jenisKendaraan: "Mobil",
    bahan: "Akrilik",
    varian: "Standar Hitam",
    harga: 150000,
    tersedia: true,
  },
  {
    id: 2,
    jenisKendaraan: "Mobil",
    bahan: "Akrilik",
    varian: "Custom Warna",
    harga: 185000,
    tersedia: true,
  },
  {
    id: 3,
    jenisKendaraan: "Mobil",
    bahan: "Aluminium",
    varian: "Standar Hitam",
    harga: 220000,
    tersedia: false,
  },
  {
    id: 4,
    jenisKendaraan: "Motor",
    bahan: "Akrilik",
    varian: "Standar Hitam",
    harga: 100000,
    tersedia: true,
  },
];
const produkTersedia = produk.filter((p) => p.tersedia);

const formPesananValid = {
  nama: "Fadjar Mufasirin",
  noHp: "081234567890",
  teksPlat: "AB 1234 CD",
  warna: "Hitam",
  jumlah: "2",
  produkId: "1",
  metodeBayar: "Tunai",
};

const pesanan = {
  id: 10,
  kode: "PLT-ABC234",
  nama: "Fadjar Mufasirin",
  noHp: "081234567890",
  teksPlat: "AB1234CD",
  warna: "Hitam",
  jumlah: 2,
  hargaSatuan: 150000,
  total: 300000,
  metodeBayar: "QRIS/Transfer",
  statusBayar: "Belum Dibayar",
  buktiBayar: null,
  status: "Diterima",
  createdAt: new Date("2026-11-17T10:00:00Z"),
  jenisKendaraan: "Mobil",
  bahan: "Akrilik",
  varian: "Standar Hitam",
};

// Isi file PNG/JPG/WebP minimal (hanya byte awal yang dicek aplikasi).
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(20),
]);
const JPG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(20),
]);
const WEBP = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.alloc(4),
  Buffer.from("WEBP"),
  Buffer.alloc(20),
]);
const TEKS_PALSU = Buffer.from(
  "ini bukan gambar sama sekali, hanya teks biasa",
);

const data = {
  PASSWORD_ADMIN,
  admin,
  produk,
  produkTersedia,
  formPesananValid,
  pesanan,
  PNG,
  JPG,
  WEBP,
  TEKS_PALSU,
};

// Ambil nilai token CSRF dari HTML sebuah halaman.
function ambilCsrf(html) {
  const m = /name="_csrf" value="([a-f0-9]+)"/.exec(html);
  return m ? m[1] : null;
}

// Agent yang menyimpan cookie session dan sudah login sebagai admin (adminModel di-stub).
async function loginAdmin(vi) {
  const request = require("supertest");
  vi.spyOn(
    require("../../models/adminModel"),
    "findByUsername",
  ).mockResolvedValue(admin);
  const agent = request.agent(require("../../app"));
  const halaman = await agent.get("/admin/login");
  const csrf = ambilCsrf(halaman.text);
  const res = await agent
    .post("/admin/login")
    .type("form")
    .send({ _csrf: csrf, username: "admin", password: PASSWORD_ADMIN });
  if (res.status !== 302)
    throw new Error("login admin untuk test gagal: " + res.status);
  const form = await agent.get("/admin/produk/baru");
  return { agent, csrf: ambilCsrf(form.text) };
}

module.exports = { ...data, data, ambilCsrf, loginAdmin };

// Modul aplikasi dimuat LAZY (hanya saat dibaca), supaya unit test yang memakai data di atas
// tidak ikut memuat seluruh aplikasi (unit test service Gemini perlu memasang tiruan lebih dulu).
const lazy = {
  app: () => require("../../app"),
  produkModel: () => require("../../models/produkModel"),
  pesananModel: () => require("../../models/pesananModel"),
  adminModel: () => require("../../models/adminModel"),
  geminiService: () => require("../../services/geminiService"),
  bukti: () => require("../../utils/bukti"),
};
for (const [nama, muat] of Object.entries(lazy)) {
  Object.defineProperty(module.exports, nama, { get: muat, enumerable: true });
}
