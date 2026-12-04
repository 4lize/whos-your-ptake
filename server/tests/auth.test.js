// สมัคร / ล็อกอิน / ล็อกเอาต์ / แก้โปรไฟล์ / เปลี่ยนรหัส
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { authResponseSchema } from "../../web/lib/contracts/auth";
import { errorBodySchema } from "../../web/lib/contracts/common";
import { Client, close, resetDb, signUp, sql } from "./helpers/api.js";

beforeAll(resetDb);
afterAll(close);

const person = (email) => ({ email, password: "password123", realName: "สมหญิง ใจดี", nickname: "หญิง" });

const expectError = (res, status, code) => {
  expect(res.status).toBe(status);
  expect(errorBodySchema.parse(res.body).error.code).toBe(code);
};

describe("health + พื้นฐาน", () => {
  it("health ตอบ db:true และบอกว่าใครตอบ", async () => {
    const res = await new Client().get("/api/health");
    expect(res.body).toEqual({ ok: true, db: true });
    expect(res.headers.get("x-backend")).toBe("express");
  });

  it("URL ที่ไม่มี → 404 เป็น JSON", async () => {
    expectError(await new Client().get("/api/nothing"), 404, "NOT_FOUND");
  });
});

describe("register + me", () => {
  it("สมัครแล้วล็อกอินเลย อีเมลเป็นตัวเล็ก ไม่มี passwordHash หลุด", async () => {
    const client = new Client();
    const res = await client.post("/api/auth/register", person("  Mixed.Case@Example.COM "));
    expect(res.status).toBe(201);
    const { user } = authResponseSchema.parse(res.body);
    expect(user.email).toBe("mixed.case@example.com");
    expect(user.contact1).toBeNull();
    expect(JSON.stringify(res.body)).not.toMatch(/password|\$2[aby]\$/i);
    expect(res.setCookie).toMatch(/^session=/);
    expect(res.setCookie).toMatch(/HttpOnly/);
    expect(res.setCookie).toMatch(/SameSite=Lax/);

    const me = await client.get("/api/auth/me");
    expect(authResponseSchema.parse(me.body).user).toEqual(user);
    const [row] = await sql("SELECT password_hash AS h FROM users WHERE id = ?", [user.id]);
    expect(row.h).toMatch(/^\$2[aby]\$10\$/);
  });

  it("เวลาในฐานข้อมูลเป็น UTC (createdAt ใกล้เวลาจริง)", async () => {
    const client = await signUp();
    expect(Math.abs(new Date(client.user.createdAt) - Date.now())).toBeLessThan(60_000);
  });

  it("อีเมลซ้ำ (ต่างตัวพิมพ์) → 409 EMAIL_TAKEN", async () => {
    await new Client().post("/api/auth/register", person("dup@example.com"));
    expectError(await new Client().post("/api/auth/register", person("DUP@example.com")), 409, "EMAIL_TAKEN");
  });

  it("ข้อมูลผิด → 400 พร้อมรายการช่อง", async () => {
    const res = await new Client().post("/api/auth/register", { email: "bad", password: "short", nickname: " " });
    expectError(res, 400, "VALIDATION_ERROR");
    expect(res.body.error.details).toEqual([
      { path: "email", message: "อีเมลไม่ถูกต้อง" },
      { path: "password", message: "รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร" },
      { path: "realName", message: "Invalid input: expected string, received undefined" },
      { path: "nickname", message: "กรุณากรอกชื่อเล่น" },
    ]);
  });

  it("body ไม่ใช่ JSON หรือว่าง → 400 INVALID_JSON ไม่ใช่ 500", async () => {
    expectError(await new Client().request("POST", "/api/auth/register", { raw: "{oops" }), 400, "INVALID_JSON");
    expectError(await new Client().request("POST", "/api/auth/login"), 400, "INVALID_JSON");
    expectError(await new Client().request("POST", "/api/auth/login", { raw: "null" }), 400, "VALIDATION_ERROR");
  });
});

describe("login + logout", () => {
  it("รหัสถูก → 200 · รหัสผิดกับอีเมลไม่มี ได้ 401 เหมือนกันเป๊ะ", async () => {
    await new Client().post("/api/auth/register", person("login@example.com"));
    const ok = await new Client().post("/api/auth/login", { email: "LOGIN@example.com", password: "password123" });
    expect(ok.status).toBe(200);
    authResponseSchema.parse(ok.body);

    const wrong = await new Client().post("/api/auth/login", { email: "login@example.com", password: "nope-nope" });
    const unknown = await new Client().post("/api/auth/login", { email: "ghost@example.com", password: "nope-nope" });
    expectError(wrong, 401, "BAD_CREDENTIALS");
    expect(unknown.body).toEqual(wrong.body);
  });

  it("ล็อกอินใหม่ได้ session id ใหม่ และใบเก่าใช้ไม่ได้", async () => {
    const client = await signUp();
    const before = client.cookie;
    await client.post("/api/auth/login", { email: client.user.email, password: "password123" });
    expect(client.cookie).not.toBe(before);
    const old = new Client();
    old.cookie = before;
    expectError(await old.get("/api/auth/me"), 401, "UNAUTHORIZED");
  });

  it("ไม่มี cookie / cookie ปลอม / ผู้ใช้ถูกลบ → 401", async () => {
    expectError(await new Client().get("/api/auth/me"), 401, "UNAUTHORIZED");
    const fake = new Client();
    fake.cookie = "session=s%3Afake.signature";
    expectError(await fake.get("/api/auth/me"), 401, "UNAUTHORIZED");
    const gone = await signUp();
    await sql("DELETE FROM users WHERE id = ?", [gone.user.id]);
    expectError(await gone.get("/api/auth/me"), 401, "UNAUTHORIZED");
  });

  it("logout → 204 และ cookie เก่าที่ก๊อปไว้ใช้ต่อไม่ได้", async () => {
    const client = await signUp();
    const copied = new Client();
    copied.cookie = client.cookie;
    expect((await copied.get("/api/auth/me")).status).toBe(200);

    const res = await client.post("/api/auth/logout");
    expect(res.status).toBe(204);
    expect(res.setCookie).toMatch(/^session=;/);
    expectError(await copied.get("/api/auth/me"), 401, "UNAUTHORIZED");
    expect((await new Client().post("/api/auth/logout")).status).toBe(204);
  });
});

describe("PATCH /api/auth/me", () => {
  it("แก้ชื่อเล่น รูป ช่องติดต่อ · null/ว่าง = ลบ · ช่องที่ไม่ส่ง/ห้ามแก้ คงเดิม", async () => {
    const me = await signUp();
    const other = await signUp();
    const first = await me.patch("/api/auth/me", { nickname: " ใหม่ ", photoKey: "cat-1", contact1: "ig:me" });
    expect(first.status).toBe(200);
    expect(authResponseSchema.parse(first.body).user).toMatchObject({
      nickname: "ใหม่",
      photoKey: "cat-1",
      contact1: "ig:me",
      contact2: null,
    });

    const second = await me.patch("/api/auth/me", {
      contact1: "  ",
      photoKey: null,
      email: "x@y.com",
      realName: "แก้ไม่ได้",
    });
    expect(second.body.user).toMatchObject({
      nickname: "ใหม่",
      photoKey: null,
      contact1: null,
      email: me.user.email,
      realName: me.user.realName,
    });
    expect((await me.patch("/api/auth/me", {})).body).toEqual(second.body);
    expect((await other.get("/api/auth/me")).body.user).toEqual(other.user);
  });

  it("ข้อมูลผิด → 400 และไม่บันทึก · ไม่ล็อกอิน → 401 ก่อนดู body", async () => {
    const me = await signUp();
    const res = await me.patch("/api/auth/me", { nickname: "ดี", photoKey: "https://evil/x.png" });
    expectError(res, 400, "VALIDATION_ERROR");
    expect(res.body.error.details).toEqual([{ path: "photoKey", message: "photoKey ไม่ถูกต้อง" }]);
    expect((await me.get("/api/auth/me")).body.user.nickname).toBe(me.user.nickname);
    expectError(await new Client().request("PATCH", "/api/auth/me", { raw: "{bad" }), 401, "UNAUTHORIZED");
  });
});

describe("POST /api/auth/password", () => {
  const login = (email, password) => new Client().post("/api/auth/login", { email, password });

  it("รหัสเดิมถูก → เปลี่ยนได้ รหัสใหม่ใช้ได้ รหัสเก่าไม่ได้ ยังล็อกอินอยู่", async () => {
    const me = await signUp();
    const res = await me.post("/api/auth/password", { currentPassword: "password123", newPassword: "brand-new-pass" });
    expect(res.body).toEqual({ ok: true });
    expect((await login(me.user.email, "brand-new-pass")).status).toBe(200);
    expect((await login(me.user.email, "password123")).status).toBe(401);
    expect((await me.get("/api/auth/me")).status).toBe(200);
  });

  it("รหัสเดิมผิด → 403 · รหัสใหม่ซ้ำเดิม/สั้น/ยาวเกิน → 400 · ไม่ล็อกอิน → 401", async () => {
    const me = await signUp();
    const change = (currentPassword, newPassword) =>
      me.post("/api/auth/password", { currentPassword, newPassword });
    expectError(await change("wrong-pass", "brand-new-pass"), 403, "WRONG_PASSWORD");
    expectError(await change("password123", "password123"), 400, "SAME_PASSWORD");
    expectError(await change("password123", "short"), 400, "VALIDATION_ERROR");
    expectError(await change("password123", "x".repeat(73)), 400, "VALIDATION_ERROR");
    expect((await login(me.user.email, "password123")).status).toBe(200);
    expectError(await new Client().post("/api/auth/password", {}), 401, "UNAUTHORIZED");
  });

  it("เปลี่ยนพร้อมกันด้วยรหัสเดิมเดียวกัน → สำเร็จแค่ครั้งเดียว", async () => {
    const me = await signUp();
    const results = await Promise.all(
      ["first-new-pass", "second-new-pass"].map((newPassword) =>
        me.post("/api/auth/password", { currentPassword: "password123", newPassword }),
      ),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect([403, 409]).toContain(results.find((r) => r.status !== 200).status);
  });
});
