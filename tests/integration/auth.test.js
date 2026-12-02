// Integration test: alur login admin
// request login -> CSRF -> validasi input -> cari user (model di-stub) -> bcrypt -> session -> redirect
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const {
  app,
  produkModel,
  pesananModel,
  adminModel,
  geminiService,
  bukti,
  data,
  ambilCsrf,
  loginAdmin,
} = require("../fixtures/users");

describe("GET /admin/login", () => {
  it("menampilkan form login dengan token CSRF", async () => {
    const res = await request(app).get("/admin/login");
    expect(res.status).toBe(200);
    expect(ambilCsrf(res.text)).toBeTruthy();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });
});

describe("POST /admin/login", () => {
  it("menolak (403) kiriman tanpa token CSRF", async () => {
    const res = await request(app)
      .post("/admin/login")
      .type("form")
      .send({ username: "admin", password: data.PASSWORD_ADMIN });
    expect(res.status).toBe(403);
  });

  it("login berhasil: redirect ke /admin dan cookie session terpasang httpOnly", async () => {
    vi.spyOn(adminModel, "findByUsername").mockResolvedValue(data.admin);
    const agent = request.agent(app);
    const csrf = ambilCsrf((await agent.get("/admin/login")).text);
    const res = await agent
      .post("/admin/login")
      .type("form")
      .send({ _csrf: csrf, username: "admin", password: data.PASSWORD_ADMIN });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe("/admin");
    expect(res.headers["set-cookie"].join(";")).toMatch(
      /cbot\.sid=.*HttpOnly/i,
    );
  });

  it("kata sandi salah: 401 dengan pesan generik", async () => {
    vi.spyOn(adminModel, "findByUsername").mockResolvedValue(data.admin);
    const agent = request.agent(app);
    const csrf = ambilCsrf((await agent.get("/admin/login")).text);
    const res = await agent
      .post("/admin/login")
      .type("form")
      .send({ _csrf: csrf, username: "admin", password: "salah" });
    expect(res.status).toBe(401);
    expect(res.text).toContain("Username atau kata sandi salah.");
  });

  it("username tidak ada: pesan SAMA dengan kata sandi salah (tidak membocorkan username)", async () => {
    vi.spyOn(adminModel, "findByUsername").mockResolvedValue(null);
    const agent = request.agent(app);
    const csrf = ambilCsrf((await agent.get("/admin/login")).text);
    const res = await agent
      .post("/admin/login")
      .type("form")
      .send({ _csrf: csrf, username: "hantu", password: "apa saja" });
    expect(res.status).toBe(401);
    expect(res.text).toContain("Username atau kata sandi salah.");
  });

  it("username kosong tidak memanggil database", async () => {
    const spy = vi.spyOn(adminModel, "findByUsername");
    const agent = request.agent(app);
    const csrf = ambilCsrf((await agent.get("/admin/login")).text);
    const res = await agent
      .post("/admin/login")
      .type("form")
      .send({ _csrf: csrf, username: "", password: "x" });
    expect(res.status).toBe(401);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("akses halaman admin", () => {
  it("tanpa login dialihkan ke /admin/login", async () => {
    for (const url of [
      "/admin",
      "/admin/produk",
      "/admin/pesanan",
      "/admin/rekap",
    ]) {
      const res = await request(app).get(url);
      expect(res.status).toBe(302);
      expect(res.headers.location).toBe("/admin/login");
    }
  });

  it("setelah login boleh membuka dashboard, lalu logout menutup akses lagi", async () => {
    vi.spyOn(pesananModel, "rekap").mockResolvedValue({
      perStatus: [],
      jumlah: 0,
      nilai: 0,
      terbayar: 0,
      belumDibayar: 0,
    });
    vi.spyOn(pesananModel, "list").mockResolvedValue([]);
    vi.spyOn(pesananModel, "hitungBayar").mockResolvedValue(2);
    vi.spyOn(produkModel, "hitung").mockResolvedValue({
      total: 6,
      tersedia: 5,
    });

    const { agent, csrf } = await loginAdmin(vi);
    const dash = await agent.get("/admin");
    expect(dash.status).toBe(200);
    expect(dash.text).toContain("bukti pembayaran menunggu diperiksa");

    const keluar = await agent
      .post("/admin/logout")
      .type("form")
      .send({ _csrf: csrf });
    expect(keluar.status).toBe(302);
    expect(keluar.headers.location).toBe("/admin/login");
    const lagi = await agent.get("/admin");
    expect(lagi.status).toBe(302);
  });
});
