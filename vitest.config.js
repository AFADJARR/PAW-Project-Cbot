// vitest.config.js
// Konfigurasi Vitest: environment Node, file setup, dan pengukuran coverage (v8).
module.exports = {
  test: {
    environment: "node",
    include: ["tests/**/*.test.js"],
    setupFiles: ["tests/setup/test-setup.js"],
    // Environment palsu juga dipasang di sini (cadangan bila file setup tidak terbaca)
    env: {
      NODE_ENV: "test",
      SESSION_SECRET: "rahasia-khusus-testing-0123456789abcdef",
      GEMINI_API_KEY: "kunci-palsu-untuk-test",
      GEMINI_MODEL: "model-palsu",
      PAYMENT_INFO: "Transfer ke rekening uji 1234567890",
      RATE_LOGIN_MAX: "1000",
      RATE_PESAN_MAX: "1000",
      RATE_CHAT_MAX: "1000",
      TELEGRAM_BOT_TOKEN: "",
      TELEGRAM_CHAT_ID: "",
    },
    clearMocks: true,
    restoreMocks: true,
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      reportsDirectory: "coverage",
      include: [
        "app.js",
        "config/**/*.js",
        "controllers/**/*.js",
        "middlewares/**/*.js",
        "models/**/*.js",
        "routes/**/*.js",
        "services/**/*.js",
        "utils/**/*.js",
      ],
    },
  },
};
