// อัปโหลดรูป (เจ้าของ 2026-12-05) ขั้น 5a: ที่เก็บ 2 แบบ · POST /api/uploads · รูปโปรไฟล์
import { existsSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Client, baseUrl, close, pool, resetDb, signUp, sql } from "./helpers/api.js";
import { expectError, makeWorld, pair, startPool } from "./helpers/world.js";
import { JPEG, PNG, WEBP, upload, uploaded } from "./helpers/images.js";

const require = createRequire(import.meta.url);
const server = path.resolve(import.meta.dirname, "..");

beforeAll(resetDb);
afterAll(async () => {
  // ลบเฉพาะไฟล์ที่เทสชุดนี้สร้าง
  for (const row of await sql("SELECT url FROM uploads WHERE url LIKE '/uploads/%'")) {
    rmSync(path.join(server, ".uploads", row.url.replace("/uploads/", "")), { force: true });
  }
  await close();
});

const uploadRows = (client) =>
  sql("SELECT url, content_type AS type, size FROM uploads WHERE user_id = ? ORDER BY id", [client.user.id]);
const MB = 1024 * 1024;
const jpegOfSize = (size) => Buffer.concat([JPEG, Buffer.alloc(size - JPEG.length)]);

describe("POST /api/uploads", () => {
  it("ต้องล็อกอิน", async () => {
    expectError(await upload(new Client(), JPEG, "image/jpeg"), 401, "UNAUTHORIZED");
  });

  it("jpg/png/webp → 201 { url } ชื่อสุ่ม · เปิดดูได้ · บันทึกว่าใครอัป", async () => {
    const client = await signUp();
    for (const [bytes, type, ext] of [[JPEG, "image/jpeg", "jpg"], [PNG, "image/png", "png"], [WEBP, "image/webp", "webp"]]) {
      const res = await upload(client, bytes, type);
      expect(res.status).toBe(201);
      expect(res.body).toEqual({ url: expect.stringMatching(new RegExp(`^/uploads/img/[0-9a-f]{32}\\.${ext}$`)) });
      const file = await fetch(baseUrl() + res.body.url);
      expect([file.status, file.headers.get("content-type"), file.headers.get("x-content-type-options")]).toEqual([200, type, "nosniff"]);
      expect(Buffer.from(await file.arrayBuffer()).equals(bytes)).toBe(true);
    }
    expect((await uploadRows(client)).map((r) => [r.type, r.size])).toEqual([
      ["image/jpeg", JPEG.length],
      ["image/png", PNG.length],
      ["image/webp", WEBP.length],
    ]);
  });

  it("ชนิดหรือไบต์ไม่ตรง → 400 BAD_IMAGE และไม่บันทึก", async () => {
    const client = await signUp();
    const gif = Buffer.from("GIF89a-------------");
    for (const [bytes, type] of [
      [gif, "image/gif"],
      [JPEG, "image/png"], // หัวบอก png แต่ไบต์เป็น jpg
      [Buffer.from("<script>alert(1)</script>"), "image/jpeg"],
      [Buffer.alloc(0), "image/png"],
      [JPEG, "text/plain"],
      [Buffer.from('{"a":1}'), "application/json"],
    ]) {
      expectError(await upload(client, bytes, type), 400, "BAD_IMAGE");
    }
    expect(await uploadRows(client)).toEqual([]);
  });

  // เจ้าของ 2026-12-05: ไม่จำกัดเอง · เหลือเพดาน 4.5 MB ต่อคำขอที่ Vercel บังคับอยู่แล้ว
  it("เกิน 4.5 MB → 413 IMAGE_TOO_LARGE · พอดี 4.5 MB ได้", async () => {
    const client = await signUp();
    expectError(await upload(client, jpegOfSize(4.5 * MB + 1), "image/jpeg"), 413, "IMAGE_TOO_LARGE");
    expect((await upload(client, jpegOfSize(4.5 * MB), "image/jpeg")).status).toBe(201);
  });

  it("ไม่จำกัดจำนวนรูปต่อวัน", async () => {
    const client = await signUp();
    for (let i = 0; i < 31; i++) expect((await upload(client, PNG, "image/png")).status).toBe(201);
  });
});

describe("ที่เก็บรูปบน Vercel", () => {
  const { blob } = require("../storage.js");
  const realPut = blob.put;
  afterEach(() => {
    blob.put = realPut;
    delete process.env.BLOB_READ_WRITE_TOKEN;
    delete process.env.BLOB_STORE_ID;
    delete process.env.VERCEL;
  });

  it("มี token → ส่งเข้า Vercel Blob ด้วยชื่อสุ่ม ไม่มีรหัสหรือชื่อคนใน path", async () => {
    const client = await signUp();
    process.env.BLOB_READ_WRITE_TOKEN = "test-token-not-real";
    const url = "https://store.public.blob.vercel-storage.com/img/abc-XyZ.jpg";
    blob.put = vi.fn(async () => ({ url }));
    expect((await upload(client, JPEG, "image/jpeg")).body).toEqual({ url });
    expect(blob.put).toHaveBeenCalledWith(expect.stringMatching(/^img\/[0-9a-f]{32}\.jpg$/), expect.any(Buffer), {
      access: "public",
      addRandomSuffix: true,
      contentType: "image/jpeg",
    });
    expect((await uploadRows(client)).map((r) => r.url)).toEqual([url]);
  });

  it("Blob แบบใหม่ของ Vercel (มีแค่ BLOB_STORE_ID ไม่มี token) → ส่งเข้า Blob ด้วย ไม่ตอบ 503", async () => {
    const client = await signUp();
    process.env.VERCEL = "1";
    process.env.BLOB_STORE_ID = "store_test-not-real";
    const url = "https://store.public.blob.vercel-storage.com/img/def-AbC.png";
    blob.put = vi.fn(async () => ({ url }));
    expect((await upload(client, PNG, "image/png")).body).toEqual({ url });
    expect(blob.put).toHaveBeenCalledTimes(1);
    expect((await uploadRows(client)).map((r) => r.url)).toEqual([url]);
  });

  it("Blob ล้ม → 500 และไม่บันทึกแถว", async () => {
    const client = await signUp();
    process.env.BLOB_READ_WRITE_TOKEN = "test-token-not-real";
    blob.put = vi.fn(async () => {
      throw new Error("blob down");
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await upload(client, JPEG, "image/jpeg")).status).toBe(500);
    console.error.mockRestore();
    expect(await uploadRows(client)).toEqual([]);
  });

  it("บน Vercel แต่ยังไม่ต่อ Blob (ไม่มีทั้ง token และ BLOB_STORE_ID) → 503 บอกตรง ๆ (ดิสก์ของ Vercel เขียนไม่ได้)", async () => {
    const client = await signUp();
    process.env.VERCEL = "1";
    expectError(await upload(client, JPEG, "image/jpeg"), 503, "UPLOAD_UNAVAILABLE");
    expect(await uploadRows(client)).toEqual([]);
  });
});

describe("รูปโปรไฟล์ PATCH /api/auth/me { photoUrl }", () => {
  const patch = (client, body) => client.patch("/api/auth/me", body);

  it("ใช้รูปที่ตัวเองอัป · เปลี่ยนชื่อเล่นไม่กระทบ · null = ลบ", async () => {
    const client = await signUp();
    expect(client.user.photoUrl).toBeNull();
    const url = await uploaded(client);
    expect((await patch(client, { photoUrl: url })).body.user.photoUrl).toBe(url);
    expect((await patch(client, { nickname: "ใหม่" })).body.user.photoUrl).toBe(url);
    expect((await patch(client, { photoUrl: url })).status).toBe(200); // บันทึกซ้ำได้
    expect((await client.get("/api/auth/me")).body.user.photoUrl).toBe(url);
    expect((await patch(client, { photoUrl: null })).body.user.photoUrl).toBeNull();
  });

  it("รับเฉพาะ url ที่ตัวเองอัป → นอกนั้น 400 BAD_IMAGE_URL และไม่แก้อะไร", async () => {
    const [client, other] = [await signUp(), await signUp()];
    const theirs = await uploaded(other);
    for (const url of [theirs, "https://tracker.example/x.png", "/uploads/img/nope.png", ""]) {
      expectError(await patch(client, { photoUrl: url, nickname: "ต้องไม่ถูกแก้" }), 400, "BAD_IMAGE_URL");
    }
    expectError(await patch(client, { photoUrl: 5 }), 400, "VALIDATION_ERROR");
    expect((await client.get("/api/auth/me")).body.user).toMatchObject({ photoUrl: null, nickname: client.user.nickname });
  });

  it("ไฟล์เดียวใช้ได้หลายที่ (เจ้าของ 2026-12-05) · claimUpload เช็กแค่ว่าเป็นของคนนั้น", async () => {
    const { claimUpload } = require("../routes/uploads.js");
    const [client, other] = [await signUp(), await signUp()];
    const url = await uploaded(client);
    for (let i = 0; i < 2; i++) expect((await patch(client, { photoUrl: url })).status).toBe(200);
    for (let i = 0; i < 2; i++) expect(await claimUpload(pool, client.user.id, url)).toBe(url);
    await expect(claimUpload(pool, other.user.id, url)).rejects.toMatchObject({ code: "BAD_IMAGE_URL" });
  });

  it("เลือกรูปชุด (photoKey) = รูปอัปโหลดถูกถอด · ส่งทั้งคู่ = เก็บทั้งคู่", async () => {
    const client = await signUp();
    const url = await uploaded(client);
    expect((await patch(client, { photoUrl: url, photoKey: "cat" })).body.user).toMatchObject({ photoUrl: url, photoKey: "cat" });
    expect((await patch(client, { photoKey: "fox" })).body.user).toMatchObject({ photoUrl: null, photoKey: "fox" });
    await patch(client, { photoUrl: url });
    expect((await patch(client, { photoKey: null })).body.user).toMatchObject({ photoUrl: null, photoKey: null });
  });
});

describe("photoUrl เห็นได้เท่ากับ photoKey เป๊ะ", () => {
  // เดินทุกชั้นของ JSON เก็บทุก object ที่มีช่อง photoKey หรือ photoUrl
  const peopleIn = (value, found = []) => {
    if (value && typeof value === "object") {
      if ("photoKey" in value || "photoUrl" in value) found.push(value);
      for (const child of Object.values(value)) peopleIn(child, found);
    }
    return found;
  };

  async function scene() {
    const world = await makeWorld({ seniors: 2, juniors: 1 });
    const [owner, friend] = world.seniors;
    const [junior] = world.juniors;
    const photos = new Map(); // key รูปชุด → url ของคนเดียวกัน
    for (const [i, client] of [world.admin, owner, friend, junior].entries()) {
      const url = await uploaded(client);
      await client.patch("/api/auth/me", { photoUrl: url, photoKey: `k${i}` });
      photos.set(`k${i}`, url);
      client.photo = { key: `k${i}`, url };
    }
    const pairing = await pair(world, owner, junior);
    await pair(world, friend, await (await import("./helpers/world.js")).joinJunior(world));
    await startPool(world.id);
    return { world, owner, friend, junior, photos, pairing };
  }

  it("ทุกที่ที่มีคน มี photoUrl คู่กับ photoKey ของคนนั้น · น้องไม่เห็นรูปพี่ตัวเองในห้องคู่ก่อนเฉลย", async () => {
    const s = await scene();
    const at = (p) => `/api/pools/${s.world.id}${p}`;
    const room = `/api/rooms/${s.pairing.roomId}`;
    const post = await s.owner.post(at("/posts"), { kind: "MISSION", body: "ฝาก", mission: { title: "ส่งขนม", tag: "DELIVERY" } });
    await s.owner.post(at("/posts"), { kind: "NORMAL", body: "สวัสดี" });
    await s.friend.post(`/api/missions/${post.body.post.mission.id}/interest`);
    const grant = await s.friend.post(at("/grants"), { pairingId: s.pairing.id });
    await s.owner.post(`/api/grants/${grant.body.grant.id}/accept`);
    await s.friend.post(`${room}/messages`, { body: "สวัสดีน้อง" });
    await s.junior.post(`${room}/messages`, { body: "หวัดดีพี่" });
    await s.junior.put(at("/guess"), { seniorId: s.owner.member.id });

    // ก่อนเฉลย: ห้องคู่ในสายตาน้องต้องไม่มีร่องรอยรูปของพี่
    const hidden = [
      await s.junior.get(room),
      await s.junior.get(`${room}/messages`),
      await s.junior.get(at("/rooms")),
      await s.junior.get(at("/hints")),
    ];
    for (const res of hidden) {
      expect(res.status).toBe(200);
      const text = JSON.stringify(res.body);
      expect(text).not.toContain(s.owner.photo.url);
      expect(text).not.toContain(`"${s.owner.photo.key}"`);
    }

    const dmRoom = (await s.owner.get(at("/rooms"))).body.rooms.find((r) => r.type === "DIRECT");
    const collect = async () => [
      ...hidden,
      await s.owner.get(room),
      await s.owner.get(`${room}/messages`),
      await s.owner.get(at("/rooms")),
      await s.owner.get(`/api/rooms/${dmRoom.id}/messages`),
      await s.owner.get(at("/grants")),
      await s.owner.get(at("/members")),
      await s.junior.get(at("/members?includeLeft=true")),
      await s.junior.get(at(`/members/${s.owner.member.id}`)),
      await s.owner.get(at(`/members/${s.owner.member.id}/juniors`)),
      await s.world.admin.get(at("/pairings")),
      await s.junior.get(at("")),
      await s.junior.get(at("/posts")),
      await s.owner.get(at("/posts")),
      await s.owner.get(at("/missions?view=asked")),
      await s.owner.get(at("/leaderboard")),
      await s.junior.get(at("/guess")),
      await s.junior.get("/api/auth/me"),
    ];
    const before = await collect();
    await s.world.admin.post(at("/reveal"), { confirmName: "บ้านทดสอบ" });
    const after = [await s.junior.get(at("/reveal")), await s.junior.get(room), await s.junior.get(`${room}/messages`)];

    const people = [...before, ...after].flatMap((res) => peopleIn(res.body));
    expect(people.length).toBeGreaterThan(40);
    for (const person of people) {
      expect(Object.keys(person)).toEqual(expect.arrayContaining(["photoKey", "photoUrl"]));
      expect(person.photoUrl).toBe(s.photos.get(person.photoKey) ?? null); // คนที่ไม่ได้ตั้งรูป = null ทั้งคู่
    }
    // หลังเฉลยน้องเห็นรูปจริงของพี่
    expect(JSON.stringify(after.map((res) => res.body))).toContain(s.owner.photo.url);
  });
});

describe("ไฟล์รูปในเครื่อง", () => {
  it("อยู่ใน server/.uploads (gitignore) และเดินออกนอกโฟลเดอร์ไม่ได้", async () => {
    const client = await signUp();
    const url = await uploaded(client);
    expect(existsSync(path.join(server, ".uploads", url.replace("/uploads/", "")))).toBe(true);
    const res = await fetch(`${baseUrl()}/uploads/..%2fpackage.json`);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await res.text()).not.toContain("dependencies");
  });
});
