// vitest.config.js
// Konfigurasi Vitest: environment Node, file setup, dan pengukuran coverage (v8).
module.exports = {
  test: {
    environment: "node",
    include: ["tests/**/*.test.js"],
    setupFiles: ["tests/setup/test-setup.js"],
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
