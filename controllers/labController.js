// controllers/labController.js
// HALAMAN UJI KEAMANAN (Week 12). Hanya aktif jika SECURITY_LAB=1 di .env.
// Jangan aktifkan di produksi: halaman ini sengaja menampilkan input dengan <%- %> (raw HTML)
// sebagai pembanding dengan <%= %> (auto-escape).
const { teks } = require('../utils/validators');

function halaman(req, res) {
  const input = typeof req.query.input === 'string' ? req.query.input.slice(0, 500) : '';
  res.render('lab', {
    judul: 'Uji Keamanan',
    input,
    sesudah: teks(input),
  });
}

module.exports = { halaman };
