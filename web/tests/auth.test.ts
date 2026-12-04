import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { readCookie, readSession, signSession, verifySession } from "@/lib/auth/session";
import { POST as register } from "@/app/api/auth/register/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { GET as me } from "@/app/api/auth/me/route";
import { TestClient, resetDb } from "./helpers/db";

const NEW_USER = {
  email: "  Somchai@Example.COM ",
  password: "correct-horse-1",
  realName: "สมชาย ใจดี",
  nickname: "ชาย",
};

describe("password + session (pure)", () => {
  it("hash is not the password, and verify works both ways", async () => {
    const h = await hashPassword("abc12345");
    expect(h).not.toContain("abc12345");
    expect(await verifyPassword("abc12345", h)).toBe(true);
    expect(await verifyPassword("abc12346", h)).toBe(false);
  });

  it("session token round-trips, rejects tampering and expiry", async () => {
    const t0 = new Date("2026-12-04T00:00:00Z");
    const token = await signSession(42, t0);
    expect(await verifySession(token, t0)).toBe(42);
    expect(await verifySession(token + "x", t0)).toBeNull();
    expect(await verifySession("garbage", t0)).toBeNull();
    // 7 วันพอดี = หมดอายุ, ก่อนหน้านั้นยังใช้ได้
    expect(await verifySession(token, new Date(t0.getTime() + 7 * 86400_000 - 1000))).toBe(42);
    expect(await verifySession(token, new Date(t0.getTime() + 7 * 86400_000 + 1000))).toBeNull();
  });

  it("readCookie finds the right cookie among several", () => {
    const req = new Request("http://x", { headers: { cookie: "a=1; session=tok; b=2" } });
    expect(readCookie(req, "session")).toBe("tok");
    expect(readCookie(req, "nope")).toBeNull();
  });

  it("readSession is null without a cookie", async () => {
    expect(await readSession(new Request("http://x"))).toBeNull();
  });
});

describe("/api/auth/*", () => {
  beforeAll(resetDb);
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await db.$disconnect();
  });

  it("register → cookie → me works; email is lower-cased; no passwordHash leaks", async () => {
    const c = new TestClient();
    const r = await c.call(register, { method: "POST", body: NEW_USER });
    expect(r.status).toBe(201);
    expect(r.body.user.email).toBe("somchai@example.com");
    expect(JSON.stringify(r.body)).not.toMatch(/passwordHash|\$2[aby]\$/);
    const setCookie = r.headers.get("set-cookie")!;
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);

    const m = await c.call(me);
    expect(m.status).toBe(200);
    expect(m.body.user.nickname).toBe("ชาย");
    expect(JSON.stringify(m.body)).not.toMatch(/passwordHash/);
  });

  it("duplicate email (any case) → 409", async () => {
    const c = new TestClient();
    await c.call(register, { method: "POST", body: NEW_USER });
    const r = await new TestClient().call(register, {
      method: "POST",
      body: { ...NEW_USER, email: "SOMCHAI@example.com" },
    });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("EMAIL_TAKEN");
  });

  it("validation: short password / bad email / missing name → 400 with fields", async () => {
    const c = new TestClient();
    const r = await c.call(register, {
      method: "POST",
      body: { email: "not-an-email", password: "short", realName: "", nickname: "x" },
    });
    expect(r.status).toBe(400);
    const paths = r.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(["email", "password", "realName"]));
  });

  it("login: ok with right password; wrong password and unknown email give the SAME 401", async () => {
    await new TestClient().call(register, { method: "POST", body: NEW_USER });
    const ok = new TestClient();
    const r = await ok.call(login, { method: "POST", body: { email: "somchai@example.com", password: NEW_USER.password } });
    expect(r.status).toBe(200);
    expect((await ok.call(me)).status).toBe(200);

    const wrong = await new TestClient().call(login, { method: "POST", body: { email: "somchai@example.com", password: "nope-nope-nope" } });
    const unknown = await new TestClient().call(login, { method: "POST", body: { email: "ghost@example.com", password: "whatever-123" } });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body.error.message).toBe("อีเมลหรือรหัสผ่านไม่ถูกต้อง");
  });

  it("me without a cookie, with a forged cookie, or for a deleted user → 401", async () => {
    expect((await new TestClient().call(me)).status).toBe(401);
    const forged = new TestClient();
    forged.cookie = "session=abc.def.ghi";
    expect((await forged.call(me)).status).toBe(401);

    const c = new TestClient();
    const reg = await c.call(register, { method: "POST", body: NEW_USER });
    await db.user.delete({ where: { id: reg.body.user.id } });
    expect((await c.call(me)).status).toBe(401);
  });

  it("logout clears the cookie", async () => {
    const c = new TestClient();
    await c.call(register, { method: "POST", body: NEW_USER });
    const out = await c.call(logout, { method: "POST" });
    expect(out.status).toBe(204);
    expect(out.headers.get("set-cookie")).toMatch(/Max-Age=0/);
    expect((await c.call(me)).status).toBe(401); // cookie ถูกล้างใน client
  });

  it("non-JSON body → 400, not 500", async () => {
    const req = new Request("http://x/api/auth/login", { method: "POST", body: "oops" });
    const res = await login(req, { params: Promise.resolve({}) });
    expect(res.status).toBe(400);
  });
});
