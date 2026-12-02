// Unit test: middleware (csrf, flash, requireAdmin, rateLimit, validateChatInput, errorHandler, securityHeaders)
import { describe, it, expect, vi } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { csrfToken, verifyCsrf } = require("../../../middlewares/csrf");
const flash = require("../../../middlewares/flash");
const requireAdmin = require("../../../middlewares/requireAdmin");
const rateLimit = require("../../../middlewares/rateLimit");
const validateChatInput = require("../../../middlewares/validateChatInput");
const securityHeaders = require("../../../middlewares/securityHeaders");
const { notFound, errorHandler } = require("../../../middlewares/errorHandler");
const AppError = require("../../../utils/AppError");

// res palsu yang bisa dirantai (status().json(), dst.)
function resPalsu() {
  const res = { locals: {} };
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  res.render = vi.fn(() => res);
  res.redirect = vi.fn(() => res);
  res.set = vi.fn(() => res);
  res.type = vi.fn(() => res);
  res.send = vi.fn(() => res);
  return res;
}

describe("csrf", () => {
  it("csrfToken membuat token acak di session dan meneruskannya ke view", () => {
    const req = { session: {} };
    const res = resPalsu();
    const next = vi.fn();
    csrfToken(req, res, next);
    expect(req.session.csrfToken).toMatch(/^[a-f0-9]{48}$/);
    expect(res.locals.csrfToken).toBe(req.session.csrfToken);
    expect(next).toHaveBeenCalledOnce();
  });

  it("csrfToken memakai token yang sudah ada (tidak berganti tiap request)", () => {
    const req = { session: { csrfToken: "tokenlama" } };
    csrfToken(req, resPalsu(), vi.fn());
    expect(req.session.csrfToken).toBe("tokenlama");
  });

  it("verifyCsrf melewatkan GET tanpa token", () => {
    const next = vi.fn();
    verifyCsrf({ method: "GET", session: {} }, resPalsu(), next);
    expect(next).toHaveBeenCalledWith();
  });

  it("verifyCsrf menerima POST dengan token yang cocok", () => {
    const next = vi.fn();
    verifyCsrf(
      {
        method: "POST",
        body: { _csrf: "abc123" },
        session: { csrfToken: "abc123" },
      },
      resPalsu(),
      next,
    );
    expect(next).toHaveBeenCalledWith();
  });

  it.each([
    ["token salah", { _csrf: "salah1" }, { csrfToken: "abc123" }],
    ["token tidak dikirim", {}, { csrfToken: "abc123" }],
    ["panjang token berbeda", { _csrf: "abc" }, { csrfToken: "abc123" }],
    ["session tanpa token", { _csrf: "abc123" }, {}],
  ])("verifyCsrf menolak POST: %s (403)", (_n, body, session) => {
    const next = vi.fn();
    verifyCsrf({ method: "POST", body, session }, resPalsu(), next);
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(AppError);
    expect(err.statusCode).toBe(403);
  });
});

describe("flash", () => {
  it("menyimpan pesan di session lalu menampilkannya sekali di request berikutnya", () => {
    const session = {};
    const req1 = { session };
    flash(req1, resPalsu(), vi.fn());
    req1.flash("success", "Tersimpan");
    expect(session.flash).toEqual([{ type: "success", msg: "Tersimpan" }]);

    const req2 = { session };
    const res2 = resPalsu();
    flash(req2, res2, vi.fn());
    expect(res2.locals.flash).toEqual([{ type: "success", msg: "Tersimpan" }]);
    expect(session.flash).toBeUndefined(); // sudah dihapus: tidak muncul dua kali
  });
});

describe("requireAdmin", () => {
  it("mengizinkan admin yang sudah login", () => {
    const next = vi.fn();
    const res = resPalsu();
    requireAdmin(
      { session: { admin: { id: 1, username: "admin" } } },
      res,
      next,
    );
    expect(next).toHaveBeenCalled();
    expect(res.locals.admin.username).toBe("admin");
  });
  it("mengalihkan yang belum login ke /admin/login", () => {
    const next = vi.fn();
    const res = resPalsu();
    requireAdmin({ session: {} }, res, next);
    expect(res.redirect).toHaveBeenCalledWith("/admin/login");
    expect(next).not.toHaveBeenCalled();
  });
});

describe("rateLimit", () => {
  it("menolak (429) setelah melewati batas, dan menyetel Retry-After", () => {
    const batas = rateLimit({
      max: 2,
      windowMs: 60000,
      message: "Terlalu banyak",
    });
    const res = resPalsu();
    const next = vi.fn();
    batas({ ip: "1.1.1.1" }, res, next);
    batas({ ip: "1.1.1.1" }, res, next);
    batas({ ip: "1.1.1.1" }, res, next);
    expect(next).toHaveBeenNthCalledWith(1);
    expect(next).toHaveBeenNthCalledWith(2);
    const err = next.mock.calls[2][0];
    expect(err.statusCode).toBe(429);
    expect(res.set).toHaveBeenCalledWith("Retry-After", expect.any(String));
  });

  it("menghitung batas per IP secara terpisah", () => {
    const batas = rateLimit({ max: 1, windowMs: 60000, message: "x" });
    const next = vi.fn();
    batas({ ip: "A" }, resPalsu(), next);
    batas({ ip: "B" }, resPalsu(), next);
    expect(next).toHaveBeenNthCalledWith(1);
    expect(next).toHaveBeenNthCalledWith(2);
  });

  it("jendela waktu yang sudah lewat mereset hitungan", () => {
    vi.useFakeTimers();
    const batas = rateLimit({ max: 1, windowMs: 1000, message: "x" });
    const next = vi.fn();
    batas({ ip: "C" }, resPalsu(), next);
    vi.advanceTimersByTime(1500);
    batas({ ip: "C" }, resPalsu(), next);
    vi.useRealTimers();
    expect(next).toHaveBeenNthCalledWith(2);
  });
});

describe("validateChatInput", () => {
  const jalankan = (message) => {
    const req = { body: { message } };
    const next = vi.fn();
    validateChatInput(req, {}, next);
    return { req, err: next.mock.calls[0][0] };
  };

  it("menerima pesan wajar dan merapikannya", () => {
    const { req, err } = jalankan("  Berapa harga plat?  ");
    expect(err).toBeUndefined();
    expect(req.chatMessage).toBe("Berapa harga plat?");
  });
  it("menolak pesan bukan string (400)", () => {
    expect(jalankan(123).err.code).toBe("INVALID_INPUT");
  });
  it("menolak pesan kosong atau hanya spasi (400)", () => {
    expect(jalankan("   ").err.code).toBe("EMPTY_MESSAGE");
  });
  it("menolak pesan terlalu panjang (400)", () => {
    const { err } = jalankan("a".repeat(301));
    expect(err.code).toBe("MESSAGE_TOO_LONG");
    expect(err.statusCode).toBe(400);
  });
  it("body tidak ada sama sekali tidak membuat server crash", () => {
    const next = vi.fn();
    validateChatInput({}, {}, next);
    expect(next.mock.calls[0][0].statusCode).toBe(400);
  });
});

describe("securityHeaders", () => {
  it("memasang header keamanan dasar", () => {
    const res = resPalsu();
    const next = vi.fn();
    securityHeaders({}, res, next);
    expect(res.set).toHaveBeenCalledWith(
      expect.objectContaining({
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
      }),
    );
    expect(next).toHaveBeenCalled();
  });
});

describe("errorHandler & notFound", () => {
  it("notFound membalas JSON 404 untuk /api dan halaman 404 untuk lainnya", () => {
    const a = resPalsu();
    notFound({ originalUrl: "/api/tidak-ada" }, a);
    expect(a.status).toHaveBeenCalledWith(404);
    expect(a.json).toHaveBeenCalledWith({
      success: false,
      error: { message: "Endpoint tidak ditemukan." },
    });

    const b = resPalsu();
    notFound({ originalUrl: "/halaman-hilang" }, b);
    expect(b.render).toHaveBeenCalledWith("404", expect.any(Object));
  });

  it("AppError ditampilkan apa adanya dengan status-nya", () => {
    const res = resPalsu();
    errorHandler(
      new AppError("Produk tidak ditemukan.", 404),
      { originalUrl: "/api/x" },
      res,
      vi.fn(),
    );
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      error: { message: "Produk tidak ditemukan." },
    });
  });

  it("error tak dikenal menjadi 500 generik tanpa membocorkan detail", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = resPalsu();
    errorHandler(
      new Error("password database: rahasia"),
      { originalUrl: "/api/x" },
      res,
      vi.fn(),
    );
    expect(res.status).toHaveBeenCalledWith(500);
    const body = res.json.mock.calls[0][0];
    expect(JSON.stringify(body)).not.toMatch(/rahasia/);
    expect(spy).toHaveBeenCalled();
  });

  it("JSON rusak menjadi 400 dan body terlalu besar menjadi 413", () => {
    const a = resPalsu();
    errorHandler(
      { type: "entity.parse.failed" },
      { originalUrl: "/api/x" },
      a,
      vi.fn(),
    );
    expect(a.status).toHaveBeenCalledWith(400);
    const b = resPalsu();
    errorHandler(
      { type: "entity.too.large" },
      { originalUrl: "/api/x" },
      b,
      vi.fn(),
    );
    expect(b.status).toHaveBeenCalledWith(413);
  });

  it('error 4xx dari library yang boleh diekspos menjadi "Request tidak valid."', () => {
    const res = resPalsu();
    errorHandler(
      { status: 400, expose: true },
      { originalUrl: "/api/x" },
      res,
      vi.fn(),
    );
    expect(res.json.mock.calls[0][0].error.message).toBe(
      "Request tidak valid.",
    );
  });

  it("untuk halaman HTML merender view error, dan jatuh ke teks biasa bila render gagal", () => {
    const res = resPalsu();
    res.render = vi.fn((v, d, cb) => cb(null, "<html>error</html>"));
    errorHandler(
      new AppError("Gagal", 500),
      { originalUrl: "/pesan" },
      res,
      vi.fn(),
    );
    expect(res.send).toHaveBeenCalledWith("<html>error</html>");

    const res2 = resPalsu();
    res2.render = vi.fn((v, d, cb) => cb(new Error("view hilang")));
    errorHandler(
      new AppError("Gagal", 500),
      { originalUrl: "/pesan" },
      res2,
      vi.fn(),
    );
    expect(res2.type).toHaveBeenCalledWith("text");
  });

  it("jika header sudah terkirim, error diteruskan ke handler bawaan Express", () => {
    const res = resPalsu();
    res.headersSent = true;
    const next = vi.fn();
    const err = new Error("x");
    errorHandler(err, { originalUrl: "/" }, res, next);
    expect(next).toHaveBeenCalledWith(err);
  });
});
