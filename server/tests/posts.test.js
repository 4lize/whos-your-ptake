// ฟีดโพสต์ + ไลก์
import { describe, it, expect, afterAll } from "vitest";
import { createPostResponseSchema, feedResponseSchema, likeResponseSchema } from "../../web/lib/contracts/posts";
import { Client, close, signUp, sql } from "./helpers/api.js";
import { expectError, join, makeWorld, pair, pairUpIdle, startPool } from "./helpers/world.js";

afterAll(close);

const url = (world, query = "") => `/api/pools/${world.id}/posts${query}`;
const normal = (client, world, body = "สวัสดี") => client.post(url(world), { kind: "NORMAL", body });
const mission = (client, world, extra = {}) =>
  client.post(url(world), { kind: "MISSION", body: "ช่วยหน่อย", mission: { title: "ส่งขนม", ...extra } });
const feed = async (client, world, query) => feedResponseSchema.parse((await client.get(url(world, query))).body);

async function observer(world) {
  const client = await join(world.id, world.codes.junior, await signUp());
  await sql("UPDATE pool_members SET role = 'OBSERVER' WHERE id = ?", [client.member.id]);
  return client;
}

describe("โพสต์", () => {
  it("น้องโพสต์ธรรมดา → 201 +2 แต้ม · โพสต์ภารกิจน้องและผู้ชมไม่เห็น", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    const [junior] = world.juniors;
    await pair(world, senior, junior);
    await startPool(world.id);
    const watcher = await observer(world);

    const res = await normal(junior, world, "  หนูมาแล้ว ");
    expect(res.status).toBe(201);
    const { post, karma } = createPostResponseSchema.parse(res.body);
    expect(karma).toEqual({ awarded: true, points: 2 });
    expect(post).toMatchObject({ body: "หนูมาแล้ว", mission: null, likes: 0, author: { isMe: true } });

    const made = createPostResponseSchema.parse((await mission(senior, world)).body);
    expect(made.post.mission).toMatchObject({ title: "ส่งขนม", tag: "OTHER", status: "OPEN" });
    expect((await feed(senior, world)).posts.map((p) => p.kind)).toEqual(["MISSION", "NORMAL"]);
    for (const client of [junior, watcher]) {
      const text = JSON.stringify((await client.get(url(world))).body);
      expect(text).not.toContain("ส่งขนม");
      expect((await feed(client, world)).posts).toHaveLength(1);
    }
    expectError(await mission(junior, world), 403, "CANNOT_POST");
    expectError(await mission(watcher, world), 403, "CANNOT_POST");
    expect((await normal(watcher, world)).status).toBe(201);
  });

  it("ข้อมูลผิด → 400 · ก่อนเริ่ม: โพสต์ธรรมดาได้แต่ไม่ได้แต้ม ภารกิจ 409", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    const bad = [
      [{ kind: "NORMAL", body: "  " }, "body"],
      [{ kind: "SECRET", body: "x" }, "kind"],
      [{ kind: "MISSION", body: "x" }, "mission"],
      [{ kind: "MISSION", body: "x", mission: { title: "y".repeat(81) } }, "mission.title"],
      [{ kind: "MISSION", body: "x", mission: { title: "y", tag: "FLY" } }, "mission.tag"],
    ];
    for (const [body, path] of bad) {
      const res = await senior.post(url(world), body);
      expectError(res, 400, "VALIDATION_ERROR");
      expect(res.body.error.details[0].path).toBe(path);
    }
    expect((await normal(senior, world)).body.karma).toEqual({ awarded: false, points: 0, reason: "PHASE" });
    expectError(await mission(senior, world), 409, "POOL_NOT_RUNNING");
    expectError(await (await signUp()).get(url(world)), 404, "POOL_NOT_FOUND");
    expectError(await new Client().get(url(world)), 401, "UNAUTHORIZED");
  });

  it("หน้าถัดไปด้วย cursor ครบทุกโพสต์ ไม่ซ้ำ ใหม่→เก่า", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    for (let i = 1; i <= 5; i++) await normal(senior, world, `โพสต์ ${i}`);
    const seen = [];
    let cursor = null;
    do {
      const page = await feed(senior, world, `?limit=2${cursor ? `&cursor=${cursor}` : ""}`);
      seen.push(...page.posts.map((p) => p.body));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toEqual(["โพสต์ 5", "โพสต์ 4", "โพสต์ 3", "โพสต์ 2", "โพสต์ 1"]);
    for (const query of ["?limit=0", "?limit=51", "?cursor=0", "?cursor=abc"]) {
      expectError(await senior.get(url(world, query)), 400, "VALIDATION_ERROR");
    }
  });
});

describe("ไลก์", () => {
  const like = (client, postId) => client.post(`/api/posts/${postId}/like`);
  const unlike = (client, postId) => client.del(`/api/posts/${postId}/like`);

  it("กดซ้ำได้ผลเดิม · ฟีดบอกจำนวนและว่าฉันกดไหม", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    const [junior] = world.juniors;
    const { post } = (await normal(senior, world)).body;
    expect(likeResponseSchema.parse((await like(junior, post.id)).body)).toEqual({ likes: 1 });
    expect((await like(junior, post.id)).body).toEqual({ likes: 1 });
    expect((await like(senior, post.id)).body).toEqual({ likes: 2 });
    expect((await feed(junior, world)).posts[0]).toMatchObject({ likes: 2, likedByMe: true });
    expect((await unlike(junior, post.id)).body).toEqual({ likes: 1 });
    expect((await unlike(junior, post.id)).body).toEqual({ likes: 1 });
    expect((await feed(junior, world)).posts[0]).toMatchObject({ likes: 1, likedByMe: false });
  });

  it("โพสต์ภารกิจ: น้องกด 404 · คนนอก / โพสต์ไม่มี / ถูกลบ → 404", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    const [junior] = world.juniors;
    await pair(world, senior, junior);
    await pairUpIdle(world, world.admin);
    await startPool(world.id);
    const { post } = (await mission(senior, world)).body;
    expect((await like(world.admin, post.id)).status).toBe(200);
    expectError(await like(junior, post.id), 404, "POST_NOT_FOUND");
    expectError(await unlike(junior, post.id), 404, "POST_NOT_FOUND");
    expectError(await like(await signUp(), post.id), 404, "POST_NOT_FOUND");
    expectError(await like(senior, 999999), 404, "POST_NOT_FOUND");
    await sql("UPDATE posts SET deleted_at = ? WHERE id = ?", [new Date(), post.id]);
    expectError(await like(senior, post.id), 404, "POST_NOT_FOUND");
    expectError(await like(new Client(), post.id), 401, "UNAUTHORIZED");
  });
});
