// tests/setup/test-setup.js
// Dijalankan sekali sebelum tiap file test: environment palsu supaya tes tidak menyentuh
// database, kunci Gemini, atau file .env milik aplikasi sungguhan.
process.env.NODE_ENV = "test";
process.env.SESSION_SECRET = "rahasia-khusus-testing-0123456789abcdef";
process.env.GEMINI_API_KEY = "kunci-palsu-untuk-test";
process.env.GEMINI_MODEL = "model-palsu";
process.env.PAYMENT_INFO = "Transfer ke rekening uji 1234567890";
process.env.RATE_LOGIN_MAX = "1000";
process.env.RATE_PESAN_MAX = "1000";
process.env.RATE_CHAT_MAX = "1000";
// Kosongkan kredensial Telegram agar tes tidak pernah mengirim pesan sungguhan (dotenv tidak menimpa nilai ini)
process.env.TELEGRAM_BOT_TOKEN = "";
process.env.TELEGRAM_CHAT_ID = "";
