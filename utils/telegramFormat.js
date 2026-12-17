// utils/telegramFormat.js
// Penyusun teks pesan Telegram. Fungsi murni (tanpa jaringan/database) dan dipakai bersama oleh
// notifikasi otomatis dan perintah bot, sehingga format pesanan hanya ditulis di satu tempat (DRY).
// Sengaja memakai teks biasa (tanpa parse_mode), jadi karakter dari input pelanggan tidak ditafsirkan
// sebagai Markdown/HTML oleh Telegram.
const { formatRupiah, formatTanggal } = require("./format");

function namaProduk(p) {
  return `${p.jenisKendaraan} ${p.bahan} ${p.varian}`;
}

// Baris-baris inti sebuah pesanan (dipakai notifikasi pesanan baru, bukti baru, dan /status)
function barisPesanan(p) {
  return [
    `Kode Pesanan: ${p.kode}`,
    `Nama Pelanggan: ${p.nama}`,
    `No. HP: ${p.noHp}`,
    `Produk: ${namaProduk(p)}`,
    `Teks Plat: ${p.teksPlat}`,
    `Warna: ${p.warna}`,
    `Jumlah: ${p.jumlah}`,
    `Total: ${formatRupiah(p.total)}`,
    `Pembayaran: ${p.metodeBayar} (${p.statusBayar})`,
  ];
}

function pesananBaru(p) {
  return [
    "PESANAN BARU",
    "",
    ...barisPesanan(p),
    "",
    "Status: Berhasil dibuat",
  ].join("\n");
}

function buktiBaru(p) {
  return [
    "BUKTI PEMBAYARAN BARU",
    "",
    `Kode Pesanan: ${p.kode}`,
    `Nama Pelanggan: ${p.nama}`,
    `Total: ${formatRupiah(p.total)}`,
    `Status Pembayaran: ${p.statusBayar}`,
    "",
    "Silakan periksa dan konfirmasi lewat halaman admin.",
  ].join("\n");
}

function detailPesanan(p) {
  return [
    "DETAIL PESANAN",
    "",
    ...barisPesanan(p),
    `Status Pesanan: ${p.status}`,
    `Dibuat: ${formatTanggal(p.createdAt)}`,
  ].join("\n");
}

function daftarStok(produk) {
  if (!produk.length) return "Belum ada data produk.";
  const baris = (p) => `- ${namaProduk(p)}: ${formatRupiah(p.harga)}`;
  const tersedia = produk.filter((p) => p.tersedia);
  const habis = produk.filter((p) => !p.tersedia);
  const bagian = ["STOK PRODUK", "", `Tersedia (${tersedia.length}):`];
  bagian.push(...(tersedia.length ? tersedia.map(baris) : ["- (tidak ada)"]));
  bagian.push("", `Habis (${habis.length}):`);
  bagian.push(...(habis.length ? habis.map(baris) : ["- (tidak ada)"]));
  return bagian.join("\n");
}

function daftarPesanan(daftar) {
  if (!daftar.length) return "Belum ada pesanan.";
  const baris = daftar.map(
    (p, i) =>
      `${i + 1}. ${p.kode} | ${p.nama} | ${formatRupiah(p.total)} | ${p.status} | ${p.statusBayar}`,
  );
  return [`${daftar.length} PESANAN TERBARU`, "", ...baris].join("\n");
}

const PERINTAH_ADMIN = [
  "/stok - daftar produk tersedia dan habis",
  "/pesanan - 5 pesanan terbaru",
  "/status PLT-XXXXXX - detail satu pesanan",
];

function sambutanAdmin() {
  return [
    "Halo, admin Cbot Plat!",
    "",
    "Perintah yang tersedia:",
    ...PERINTAH_ADMIN,
    "/help - tampilkan bantuan ini",
  ].join("\n");
}

function sambutanUmum(chatId) {
  return [
    "Bot ini khusus untuk admin Cbot Plat.",
    "",
    `Chat ID Anda: ${chatId}`,
    "(Admin dapat mengisi angka ini ke TELEGRAM_CHAT_ID di file .env server.)",
  ].join("\n");
}

module.exports = {
  pesananBaru,
  buktiBaru,
  detailPesanan,
  daftarStok,
  daftarPesanan,
  sambutanAdmin,
  sambutanUmum,
  namaProduk,
};
