# Week 12: Pengujian Keamanan Aplikasi

**Project:** Cbot Plat (Express + EJS + MySQL + Gemini)  
**Nama / NIM:** Achmad Fadjar Mufasirin / 20240140186  
**Lingkungan uji:** komputer lokal (`http://localhost:3000`), tanpa menyentuh situs pihak lain.

Halaman yang diuji:

| Halaman | Alamat | Dipakai untuk |
|---|---|---|
| Form pesanan | `/pesan` | validasi server-side, sanitasi |
| Cek status | `/status?kode=...` | SQL injection |
| Kelola pesanan (admin) | `/admin/pesanan?q=...` | SQL injection (kolom pencarian kode) |
| Chat AI | widget di `/` | XSS |
| Halaman uji keamanan | `/uji/keamanan` | perbandingan `<%= %>` dan `<%- %>`, sebelum/sesudah sanitasi (aktif hanya jika `SECURITY_LAB=1`) |

---

## 1. Validasi Input Server-Side

Validasi browser (`required`, `min`, `max`) dilewati dengan cara menghapus atributnya lewat DevTools atau mengirim request langsung (`curl`), sehingga yang menguji adalah backend.

| # | Skenario | Payload | Hasil | Tersimpan? |
|---|---|---|---|---|
| 1 | Angka sangat besar | `jumlah=99999999999999999999` | 422, "Jumlah harus bilangan bulat 1 sampai 10." | Tidak |
| 2 | Satu field kosong | `nama=` (field lain terisi) | 422, "Nama wajib diisi." | Tidak |
| 3 | Field tidak dikirim | tanpa `metodeBayar` | 422, "Pilih metode pembayaran." | Tidak |
| 4 | Tipe data salah | `jumlah=abc` | 422, "Jumlah harus bilangan bulat 1 sampai 10." | Tidak |
| 5 | Tipe data salah (array) | `produkId[]=1&produkId[]=2` | 422, "Pilih varian plat yang tersedia." | Tidak |
| 6 | Body kosong | tanpa data | 422, pesan kesalahan tiap field | Tidak |

**Screenshot:** (isi dengan screenshot milikmu)

![Validasi server-side](screenshots/week12-1-validasi.png)

**Analisis:** AMAN. Backend (`utils/validators.js`) memeriksa semua field di server, jadi menghapus atribut HTML atau mengirim request langsung tidak membuat data tidak valid tersimpan. Respons berupa status 422 dengan pesan yang sesuai, dan form ditampilkan lagi dengan isian sebelumnya. Jumlah dibatasi 1 sampai 10 di server, sehingga angka raksasa ditolak.

---

## 2. Sanitasi Input

| Input | Sebelum | Sesudah diproses | Keterangan |
|---|---|---|---|
| Nama | `"   Achmad   Fadjar  "` | `"Achmad Fadjar"` | spasi depan, belakang, dan ganda dirapikan |
| Teks plat | `"  ab  1234  "` | `"AB 1234"` | dirapikan dan diubah ke huruf besar |
| Nama | `<b>tes</b>` | ditolak (422) | tanda `<` dan `>` tidak termasuk karakter yang diizinkan |

Perbandingan juga bisa dilihat di `/uji/keamanan`: kotak "sebelum" menampilkan teks mentah, kotak "sesudah" menampilkan hasil fungsi `teks()`.

**Screenshot:** 

![Sanitasi input](screenshots/week12-2-sanitasi.png)

**Analisis:** AMAN. Fungsi `teks()` membuang karakter kontrol, merapikan spasi, dan memangkas spasi di awal/akhir tanpa mengubah makna nama yang valid. Untuk markup HTML, aplikasi memakai pendekatan daftar yang diizinkan (whitelist regex): nama hanya boleh huruf, spasi, titik, apostrof, dan tanda hubung. Jadi `<b>tes</b>` tidak disimpan sama sekali, bukan disimpan lalu dibersihkan.

---

## 3. HTML Escaping

Payload: `<b>apa gitu</b>` dan `<img src=x onerror=alert(1)>` pada halaman `/uji/keamanan`.

| Output | `<b>apa gitu</b>` | `<img src=x onerror=alert(1)>` |
|---|---|---|
| `<%= input %>` (auto-escape) | tampil sebagai teks `<b>apa gitu</b>` (HTML-nya `&lt;b&gt;...`) | tampil sebagai teks, tidak ada gambar, `alert` tidak jalan |
| `<%- input %>` (raw HTML) | tulisan menjadi **tebal** (tag diproses) | browser mencoba memuat gambar `x`, gagal, lalu `onerror` menjalankan `alert(1)` |

**Screenshot:**

![Perbandingan escape](screenshots/week12-3-escaping.png)

**Analisis:**
- `<%= %>` mengubah `<`, `>`, `&`, `"` menjadi entitas HTML, sehingga input dianggap teks.
- `<%- %>` mencetak mentah, sehingga browser memproses markup dan event handler. Inilah dasar XSS.
- Karena itu seluruh view Cbot Plat memakai `<%= %>` untuk data pengguna. `<%- %>` hanya dipakai untuk `include(...)` partial. Pengecekan `grep "<%-" views` tidak menemukan pemakaian raw untuk input pengguna.
- Halaman `/uji/keamanan` sengaja memakai `<%- %>` hanya sebagai bahan pembanding, dan hanya aktif jika `SECURITY_LAB=1`.

---

## 4. SQL Injection

Payload: `' OR '1'='1`

| Titik uji | Hasil |
|---|---|
| `/status?kode=' OR '1'='1` | 404 "Kode pesanan tidak ditemukan". Format kode (`PLT-` + 6 karakter) dicek lebih dulu, query tidak pernah dijalankan |
| `/api/pesanan/PLT-X' OR '1'='1` | 404, query tidak dijalankan |
| `/admin/pesanan?q=' OR '1'='1` (login admin) | "Tidak ada pesanan yang cocok." Payload diperlakukan sebagai teks pencarian |

Pada tingkat model, query yang dikirim ke MySQL adalah `... WHERE p.kode LIKE ? ...` dengan parameter `["' OR '1'='1%", 200]`, yaitu payload hanya menjadi nilai parameter.

**Screenshot:**

![SQL injection](screenshots/week12-4-sqli.png)

**Analisis:** AMAN. Semua query memakai parameterized query (`?`) dari `mysql2`, sehingga input diperlakukan sebagai data, bukan bagian dari perintah SQL. Lapisan tambahan: kode pesanan divalidasi dengan regex sebelum menyentuh database, dan status/metode hanya diterima bila ada dalam daftar yang diizinkan.

---

## 5. XSS (Cross-Site Scripting)

Payload: `<script>alert('XSS dari ' + document.cookie)</script>`

| Titik uji | Hasil |
|---|---|
| Chat AI | pesan tampil sebagai teks biasa di gelembung chat, script tidak berjalan |
| Balasan chat AI (diuji dengan balasan yang memantulkan payload) | tetap tampil sebagai teks |
| Field `nama` di `/pesan` (`<img src=x onerror=alert(1)>`) | ditolak (422), dan saat form ditampilkan kembali nilainya ter-escape (`&lt;img ...&gt;`) |

**Screenshot:**

![XSS pada chat](screenshots/week12-5-xss.png)

**Analisis:** AMAN. Ada beberapa lapis perlindungan:
1. `public/js/chat.js` menampilkan pesan dengan `textContent`, bukan `innerHTML`, sehingga pesan pengguna maupun balasan AI tidak pernah diproses sebagai HTML.
2. View EJS memakai `<%= %>` (auto-escape) untuk semua data pengguna.
3. Validasi whitelist menolak karakter `<` dan `>` pada nama, bahan, varian.
4. Cookie sesi `cbot.sid` diberi `httpOnly`, sehingga `document.cookie` tidak dapat membacanya.
5. Header `X-Content-Type-Options: nosniff` dan `X-Frame-Options: DENY`.

**Perbaikan yang dilakukan (sebelum dan sesudah):**
- Sebelum: aplikasi belum memiliki Content Security Policy.
- Sesudah: ditambahkan header CSP di `middlewares/securityHeaders.js` (`script-src 'self' https://cdn.tailwindcss.com`, `object-src 'none'`, `frame-ancestors 'none'`, dan seterusnya). Mode bawaan `Report-Only` supaya tampilan tidak rusak. Mode memblokir diaktifkan dengan `CSP_MODE=enforce` di `.env`.

**Screenshot header CSP (DevTools, tab Network, Response Headers):**

![Header CSP](screenshots/week12-6-csp.png)

---

## 6. Ringkasan Analisis

| Pengujian | Hasil | Mekanisme perlindungan |
|---|---|---|
| Validasi server-side | Aman | validator di backend, bukan hanya atribut HTML |
| Sanitasi | Aman | `teks()` (trim, rapikan spasi) + whitelist karakter |
| HTML escaping | Aman | `<%= %>` untuk semua data pengguna |
| SQL injection | Aman | parameterized query + validasi format kode |
| XSS | Aman | `textContent`, auto-escape, whitelist, cookie `httpOnly`, CSP |

**Bagian yang masih bisa ditingkatkan:** CSP masih mode `Report-Only` dan memakai `'unsafe-inline'` untuk style (dibutuhkan Tailwind CDN). Untuk produksi, Tailwind sebaiknya di-build menjadi file CSS sendiri sehingga `'unsafe-inline'` dan sumber CDN bisa dihapus.
