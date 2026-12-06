// อัปโหลดรูปขั้น 5b: รูปอวตาร (avatarUrl) · รูปในโพสต์และคำใบ้ (imageUrl)
// หัวใจคือความลับ: url ใหม่ทุกตัวต้องเห็นได้ "เท่ากับ" ของเดิมที่มันอยู่คู่ด้วย
import { rmSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { close, resetDb, signUp, sql } from "./helpers/api.js";
import { breakAvatarFill, expectError, join, joinJunior, makeWorld, pair, startPool } from "./helpers/world.js";
import { uploaded } from "./helpers/images.js";

beforeAll(resetDb);
afterAll(async () => {
  for (const row of await sql("SELECT url FROM uploads WHERE url LIKE '/uploads/%'")) {
    rmSync(path.join(import.meta.dirname, "..", ".uploads", row.url.replace("/uploads/", "")), { force: true });
  }
  await close();
});

const at = (world, p = "") => `/api/pools/${world.id}${p}`;
const FOREIGN = "https://tracker.example/x.png";

// ทุก object ในคำตอบที่มีช่องใดช่องหนึ่งใน keys
const objectsWith = (value, keys, found = []) => {
  if (value && typeof value === "object") {
    if (keys.some((k) => k in value)) found.push(value);
    for (const child of Object.values(value)) objectsWith(child, keys, found);
  }
  return found;
};
const avatarRow = async (client) =>
  (await sql("SELECT status, avatar_name AS name, avatar_key AS `key`, avatar_url AS url FROM pool_members WHERE id = ?", [client.member.id]))[0];

describe("รูปอวตารที่อัปเอง (avatarUrl)", () => {
  const tryJoin = (client, world, extra) => client.post("/api/pools/join", { code: world.codes.senior, ...extra });

  it("เข้าบ้านด้วยรูปอัปแทนรูปชุดได้ · ต้องมีอย่างใดอย่างหนึ่ง · รับเฉพาะรูปตัวเอง", async () => {
    const world = await makeWorld({ seniors: 0, juniors: 0 });
    const [user, other] = [await signUp(), await signUp()];
    const url = await uploaded(user);
    expectError(await tryJoin(user, world, { askAvatar: true, avatarName: "ก" }), 400, "AVATAR_REQUIRED");
    expectError(await tryJoin(user, world, { askAvatar: true, avatarName: "ก", avatarUrl: null }), 400, "AVATAR_REQUIRED");
    for (const bad of [await uploaded(other), FOREIGN, ""]) {
      expectError(await tryJoin(user, world, { avatarName: "ก", avatarKey: "fox", avatarUrl: bad }), 400, "BAD_IMAGE_URL");
    }
    expectError(await tryJoin(user, world, { avatarName: "ก", avatarUrl: 5 }), 400, "VALIDATION_ERROR");
    expect(await sql("SELECT id FROM pool_members WHERE pool_id = ? AND user_id = ?", [world.id, user.user.id])).toEqual([]);

    const res = await tryJoin(user, world, { avatarName: "ก", avatarUrl: url });
    expect(res.body).toMatchObject({ needsAvatar: false, member: { avatarName: "ก", avatarKey: null, avatarUrl: url } });
    expect((await user.get(at(world))).body.member.avatarUrl).toBe(url);
    expect((await user.get("/api/pools")).body.pools[0].member.avatarUrl).toBe(url);
  });

  it("รหัสน้องเมิน avatarUrl", async () => {
    const world = await makeWorld({ seniors: 0, juniors: 0 });
    const user = await signUp();
    const res = await user.post("/api/pools/join", { code: world.codes.junior, avatarName: "แอบ", avatarUrl: FOREIGN });
    expect(res.body.member).toMatchObject({ role: "JUNIOR", avatarName: null, avatarUrl: null });
  });

  it("แก้อวตาร: ส่งรูปชุดโดยไม่ส่ง url = ถอดรูปอัป · เปลี่ยนแต่ชื่อ = รูปเดิม · ต้องเหลือรูปอย่างน้อยหนึ่ง", async () => {
    const world = await makeWorld({ seniors: 1, juniors: 0 });
    const [senior] = world.seniors;
    const [url, theirs] = [await uploaded(senior), await uploaded(world.admin)];
    const patch = (body) => senior.patch(at(world, "/members/me"), { avatarName: "ฮูก", ...body });
    expect((await patch({ avatarUrl: url })).body.member).toMatchObject({ avatarKey: "fox", avatarUrl: url });
    expect((await patch({})).body.member).toMatchObject({ avatarKey: "fox", avatarUrl: url });
    expectError(await patch({ avatarUrl: theirs }), 400, "BAD_IMAGE_URL");
    expect((await patch({ avatarKey: "owl" })).body.member).toMatchObject({ avatarKey: "owl", avatarUrl: null });
    expect((await patch({ avatarKey: "cat", avatarUrl: url })).body.member).toMatchObject({ avatarKey: "cat", avatarUrl: url });
    expect((await patch({ avatarUrl: null })).body.member).toMatchObject({ avatarKey: "cat", avatarUrl: null });
  });

  it("ลบรูปอัปจนไม่เหลือรูปเลยไม่ได้ · คนไม่มีอวตารเปลี่ยนแต่ชื่อไม่ได้", async () => {
    const world = await makeWorld({ seniors: 0, juniors: 0 });
    const user = await signUp();
    const url = await uploaded(user);
    await join(world.id, world.codes.senior, user, { avatarName: "รูปล้วน", avatarUrl: url });
    expectError(await user.patch(at(world, "/members/me"), { avatarName: "รูปล้วน", avatarUrl: null }), 400, "AVATAR_REQUIRED");
    // ข้อมูลเก่าที่ยังไม่มีอวตาร (ปกติเติมให้ตอนเปิดบ้าน จึงจำลองว่าเติมไม่สำเร็จ)
    await sql("UPDATE pool_members SET avatar_name = NULL, avatar_key = NULL WHERE id = ?", [world.admin.member.id]);
    const restore = breakAvatarFill();
    try {
      expectError(await world.admin.patch(at(world, "/members/me"), { avatarName: "ใหม่" }), 400, "AVATAR_REQUIRED");
    } finally {
      restore();
    }
    expect(await avatarRow(user)).toMatchObject({ url });
  });

  it("ออกก่อนเริ่ม = ล้าง url ด้วย · ออกหลังเริ่ม = เก็บ แล้วกลับเข้ามาได้โดยไม่ส่งรูป · ส่งรูปชุด = ถอดรูปอัป", async () => {
    const world = await makeWorld({ seniors: 0, juniors: 0 });
    const user = await signUp();
    const url = await uploaded(user);
    const enter = (extra) => join(world.id, world.codes.senior, user, extra);
    await enter({ avatarName: "ไปมา", avatarUrl: url });
    await user.del(at(world, "/members/me"));
    expect(await avatarRow(user)).toEqual({ status: "LEFT", name: null, key: null, url: null });

    await enter({ avatarName: "ไปมา", avatarUrl: url });
    await startPool(world.id);
    await user.del(at(world, "/members/me"));
    expect(await avatarRow(user)).toEqual({ status: "LEFT", name: "ไปมา", key: null, url });
    await enter({});
    expect(await avatarRow(user)).toEqual({ status: "ACTIVE", name: "ไปมา", key: null, url });
    await user.del(at(world, "/members/me"));
    await enter({ avatarKey: "owl" });
    expect(await avatarRow(user)).toEqual({ status: "ACTIVE", name: "ไปมา", key: "owl", url: null });
  });

  it("ย้ายกลับกล่องยังไม่จับคู่ด้วยรูปอัปได้ · รูปคนอื่นไม่ได้และไม่ย้าย", async () => {
    const world = await makeWorld({ seniors: 1, juniors: 0 });
    const { admin } = world;
    const [url, theirs] = [await uploaded(admin), await uploaded(world.seniors[0])];
    const move = (body) => admin.post(at(world, "/members/me/move"), body);
    await move({ to: "OBSERVER" });
    expectError(await move({ to: "UNPAIRED", avatarName: "ผู้สร้าง", avatarUrl: theirs }), 400, "BAD_IMAGE_URL");
    expect((await admin.get(at(world))).body.member.role).toBe("OBSERVER");
    const back = await move({ to: "UNPAIRED", avatarName: "ผู้สร้าง", avatarUrl: url });
    // รูปชุดที่ระบบสุ่มไว้ยังอยู่ แต่รูปอัปมาก่อน
    expect(back.body.member).toMatchObject({ role: "SENIOR", avatarName: "ผู้สร้าง", avatarKey: admin.member.avatarKey, avatarUrl: url });
  });
});

describe("avatarUrl เห็นได้เท่ากับ avatarKey เป๊ะ", () => {
  it("ทุกที่ที่มีอวตารมี avatarUrl คู่กัน · ที่ซ่อนรูปชุดต้องซ่อน url ด้วย", async () => {
    const world = await makeWorld({ seniors: 0, juniors: 1 });
    const urls = new Map(); // รูปชุด → url ของอวตารเดียวกัน
    const seniorWith = async (name, key) => {
      const user = await signUp();
      const url = await uploaded(user);
      urls.set(key, url);
      user.avatarUrl = url;
      return join(world.id, world.codes.senior, user, { avatarName: name, avatarKey: key, avatarUrl: url });
    };
    const owner = await seniorWith("เจ้าของ", "a1");
    const friend = await seniorWith("เพื่อน", "a2");
    const [junior] = world.juniors;
    const watcher = await joinJunior(world);
    await watcher.post(at(world, "/members/me/move"), { to: "OBSERVER" });
    const pairing = await pair(world, owner, junior);
    await pair(world, friend, await joinJunior(world));
    await startPool(world.id);
    const room = `/api/rooms/${pairing.roomId}`;
    const grant = await friend.post(at(world, "/grants"), { pairingId: pairing.id });
    await owner.post(`/api/grants/${grant.body.grant.id}/accept`);
    await friend.post(`${room}/messages`, { body: "สวมรอย" });
    await junior.post(`${room}/messages`, { body: "หวัดดี" });
    await junior.put(at(world, "/guess"), { seniorId: owner.member.id });

    const ask = async (list) => {
      const results = [];
      for (const [client, url] of list) {
        const res = await client.get(url);
        expect([url, res.status]).toEqual([url, 200]);
        results.push(res.body);
      }
      return results;
    };
    // คนที่ไม่มีสิทธิ์รู้จักอวตาร (น้องดูรายชื่อ · ผู้สังเกตการณ์) ต้องไม่มี url อวตารเลย
    const blind = await ask([
      [junior, at(world, "/members")],
      [junior, at(world, "/members?includeLeft=true")],
      [junior, at(world, `/members/${owner.member.id}`)],
      [watcher, at(world, "/members")],
      [watcher, at(world, `/members/${friend.member.id}`)],
    ]);
    for (const url of urls.values()) expect(JSON.stringify(blind)).not.toContain(url);
    // น้องในห้องคู่เห็นอวตารพี่ตัวเอง (เหมือนรูปชุด) แต่ไม่เห็นของพี่คนอื่น
    const mine = await ask([[junior, room], [junior, `${room}/messages`], [junior, at(world, "/rooms")]]);
    expect(JSON.stringify(mine)).toContain(owner.avatarUrl);
    expect(JSON.stringify(mine)).not.toContain(friend.avatarUrl);

    const before = await ask([
      [owner, room],
      [owner, `${room}/messages`],
      [owner, at(world, "/rooms")],
      [friend, room],
      [owner, at(world, "/grants")],
      [friend, at(world, "/grants")],
      [owner, at(world, "/members")],
      [owner, at(world, `/members/${friend.member.id}`)],
      [owner, at(world, "")],
      [owner, "/api/pools"],
      [world.admin, at(world, "/pairings")],
    ]);
    await world.admin.post(at(world, "/reveal"), { confirmName: "บ้านทดสอบ" });
    const after = await ask([[junior, at(world, "/reveal")], [junior, at(world, "/members")], [junior, room], [junior, `${room}/messages`]]);

    const avatars = objectsWith([blind, mine, before, after], ["avatarKey", "avatarUrl"]);
    expect(avatars.length).toBeGreaterThan(30);
    for (const avatar of avatars) {
      expect(Object.keys(avatar)).toEqual(expect.arrayContaining(["avatarKey", "avatarUrl"]));
      expect(avatar.avatarUrl).toBe(urls.get(avatar.avatarKey) ?? null);
    }
    expect(after[0].pairs.find((p) => p.senior.memberId === owner.member.id).senior.avatarUrl).toBe(owner.avatarUrl);
    expect(after[0].impersonations[0].owner.avatarUrl).toBe(owner.avatarUrl);
  });
});

describe("รูปในโพสต์ (imageUrl)", () => {
  async function scene() {
    const world = await makeWorld({ seniors: 2, juniors: 1 });
    const [owner, helper] = world.seniors;
    const [junior] = world.juniors;
    const watcher = await joinJunior(world);
    await watcher.post(at(world, "/members/me/move"), { to: "OBSERVER" });
    await pair(world, owner, junior);
    await pair(world, helper, await joinJunior(world));
    await startPool(world.id);
    return { world, owner, helper, junior, watcher };
  }
  const mission = (extra) => ({ kind: "MISSION", body: "ฝากหน่อย", mission: { title: "ส่งขนม", tag: "DELIVERY" }, ...extra });

  it("โพสต์ธรรมดาใส่รูปได้ ทุกคนเห็น · ไม่ใส่ = null", async () => {
    const s = await scene();
    const url = await uploaded(s.owner);
    const res = await s.owner.post(at(s.world, "/posts"), { kind: "NORMAL", body: "ดูรูป", imageUrl: url });
    expect(res.body.post.imageUrl).toBe(url);
    expect((await s.junior.get(at(s.world, "/posts"))).body.posts[0].imageUrl).toBe(url);
    const plain = await s.junior.post(at(s.world, "/posts"), { kind: "NORMAL", body: "ไม่มีรูป", imageUrl: null });
    expect(plain.body.post.imageUrl).toBeNull();
  });

  it("url ที่ไม่ใช่ของตัวเอง → 400 BAD_IMAGE_URL · ไม่เกิดโพสต์ ภารกิจ หรือแต้ม", async () => {
    const s = await scene();
    const theirs = await uploaded(s.helper);
    for (const bad of [theirs, FOREIGN, ""]) {
      expectError(await s.owner.post(at(s.world, "/posts"), mission({ imageUrl: bad })), 400, "BAD_IMAGE_URL");
    }
    expectError(await s.owner.post(at(s.world, "/posts"), mission({ imageUrl: 5 })), 400, "VALIDATION_ERROR");
    const [{ posts }] = await sql("SELECT COUNT(*) AS posts FROM posts WHERE pool_id = ?", [s.world.id]);
    const [{ events }] = await sql("SELECT COUNT(*) AS events FROM karma_events WHERE pool_id = ?", [s.world.id]);
    expect([posts, events]).toEqual([0, 0]);
  });

  it("รูปของโพสต์ภารกิจเห็นได้เท่ากับข้อความ: พี่เห็นในฟีด/ภารกิจ/การ์ด · น้องกับผู้สังเกตการณ์ไม่เห็น", async () => {
    const s = await scene();
    const url = await uploaded(s.owner);
    const res = await s.owner.post(at(s.world, "/posts"), mission({ imageUrl: url }));
    expect(res.body.post.imageUrl).toBe(url);
    const { mission: made, id: postId } = res.body.post;
    for (const client of [s.junior, s.watcher]) {
      const seen = [await client.get(at(s.world, "/posts")), await client.get(at(s.world, "/missions")), await client.get(at(s.world, "/rooms"))];
      expect(JSON.stringify(seen.map((r) => r.body))).not.toContain(url);
      expect((await client.post(`/api/posts/${postId}/like`)).status).toBe(404);
    }
    expect((await s.helper.get(at(s.world, "/posts"))).body.posts[0].imageUrl).toBe(url);
    expect((await s.helper.get(at(s.world, "/missions?view=open"))).body.missions[0].imageUrl).toBe(url);
    const interest = await s.helper.post(`/api/missions/${made.id}/interest`);
    expect(interest.body.mission.imageUrl).toBe(url);
    const dm = (await s.owner.get(at(s.world, "/rooms"))).body.rooms.find((r) => r.type === "DIRECT");
    const cards = (await s.owner.get(`/api/rooms/${dm.id}/messages`)).body.messages.filter((m) => m.card);
    expect(cards.map((m) => m.card.imageUrl)).toEqual([url]);
  });
});

describe("รูปในคำใบ้ (imageUrl)", () => {
  async function scene() {
    const world = await makeWorld({ seniors: 1, juniors: 1 });
    const [senior] = world.seniors;
    const [junior] = world.juniors;
    const pairing = await pair(world, senior, junior);
    await startPool(world.id);
    const put = (level, body, client = senior) => client.put(`/api/pairings/${pairing.id}/hints/${level}`, body);
    const juniorHints = async () => (await junior.get(at(world, "/hints"))).body.hints;
    const seniorHints = async () => (await senior.get(at(world, "/hints"))).body.juniors[0].hints;
    return { world, senior, junior, pairing, put, juniorHints, seniorHints, url: await uploaded(senior) };
  }

  it("ต้องมีข้อความหรือรูปอย่างน้อยหนึ่ง · รูปล้วนได้ · แก้ = แทนทั้งอัน", async () => {
    const s = await scene();
    expectError(await s.put(1, {}), 400, "VALIDATION_ERROR");
    expectError(await s.put(1, { imageUrl: null }), 400, "VALIDATION_ERROR");
    expectError(await s.put(1, { body: "  " }), 400, "VALIDATION_ERROR");
    expect((await s.put(2, { body: "", imageUrl: s.url })).body.hint).toMatchObject({ body: null, imageUrl: s.url });
    await sql("DELETE FROM hints WHERE pairing_id = ? AND level = 2", [s.pairing.id]);
    expect((await s.put(1, { imageUrl: s.url })).body.hint).toMatchObject({ level: 1, body: null, imageUrl: s.url });
    expect((await s.seniorHints())[0]).toMatchObject({ written: true, body: null, imageUrl: s.url });
    expect((await s.seniorHints())[1]).toMatchObject({ written: false, body: null, imageUrl: null });
    expect((await s.put(1, { body: "ใบ้", imageUrl: s.url })).body.hint).toMatchObject({ body: "ใบ้", imageUrl: s.url });
    expect((await s.put(1, { body: "ใบ้ใหม่" })).body.hint).toMatchObject({ body: "ใบ้ใหม่", imageUrl: null });
    expect((await s.seniorHints())[0]).toMatchObject({ body: "ใบ้ใหม่", imageUrl: null });
  });

  it("รับเฉพาะรูปตัวเอง · คนอื่นยังได้ 404 เหมือนเดิม (ไม่บอกว่าคู่มีอยู่)", async () => {
    const s = await scene();
    const theirs = await uploaded(s.junior);
    for (const bad of [theirs, FOREIGN]) expectError(await s.put(1, { imageUrl: bad }), 400, "BAD_IMAGE_URL");
    expectError(await s.put(1, { imageUrl: theirs }, s.junior), 404, "PAIRING_NOT_FOUND");
    expect((await s.seniorHints())[0].written).toBe(false);
  });

  it("คำใบ้ที่ยังล็อกไม่ส่ง imageUrl ออกไปเลย · ปลดแล้วจึงเห็น", async () => {
    const s = await scene();
    const second = await uploaded(s.senior);
    await s.put(1, { body: "หนึ่ง", imageUrl: s.url });
    await s.put(2, { imageUrl: second });
    const locked = await s.juniorHints();
    expect(JSON.stringify(locked)).not.toContain("/uploads/");
    for (const hint of locked) {
      expect(hint).toMatchObject({ written: true, unlocked: false });
      expect(hint).not.toHaveProperty("imageUrl");
      expect(hint).not.toHaveProperty("body");
    }
    // 50 แต้ม = ปลดเฉพาะระดับ 1
    await sql(
      "INSERT INTO karma_events (pool_id, member_id, type, points, source_id, day_key) VALUES (?, ?, 'POST', 50, 1, '2026-01-01')",
      [s.world.id, s.junior.member.id],
    );
    const half = await s.juniorHints();
    expect(half[0]).toMatchObject({ unlocked: true, body: "หนึ่ง", imageUrl: s.url });
    expect(JSON.stringify(half[1])).not.toContain("/uploads/");
    await s.world.admin.post(at(s.world, "/reveal"), { confirmName: "บ้านทดสอบ" });
    const open = await s.juniorHints();
    expect(open[1]).toMatchObject({ unlocked: true, imageUrl: second });
    expect(open[1]).not.toHaveProperty("body");
  });
});

describe("ไฟล์เดียวใช้หลายที่", () => {
  it("รูปโปรไฟล์ · อวตาร · โพสต์ · คำใบ้ ใช้ url เดียวกันได้", async () => {
    const world = await makeWorld({ seniors: 0, juniors: 1 });
    const user = await signUp();
    const url = await uploaded(user);
    expect((await user.patch("/api/auth/me", { photoUrl: url })).status).toBe(200);
    await join(world.id, world.codes.senior, user, { avatarName: "ใช้ซ้ำ", avatarUrl: url });
    const pairing = await pair(world, user, world.juniors[0]);
    expect((await user.post(at(world, "/posts"), { kind: "NORMAL", body: "ซ้ำ", imageUrl: url })).status).toBe(201);
    expect((await user.put(`/api/pairings/${pairing.id}/hints/1`, { imageUrl: url })).status).toBe(200);
  });
});
