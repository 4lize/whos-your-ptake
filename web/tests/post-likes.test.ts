import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { GET as feed, POST as createPost } from "@/app/api/pools/[poolId]/posts/route";
import { POST as like, DELETE as unlike } from "@/app/api/posts/[postId]/like/route";
import { TestClient, resetDb } from "./helpers/db";
import { makePool, makeWorld, revealPool, signUp, startPool } from "./helpers/world";

type Who = { client: TestClient };
const likeIt = (who: Who, postId: number | string) =>
  who.client.call(like, { method: "POST", params: { postId: String(postId) } });
const unlikeIt = (who: Who, postId: number | string) =>
  who.client.call(unlike, { method: "DELETE", params: { postId: String(postId) } });
const feedOf = async (who: Who, poolId: number) =>
  (await who.client.call(feed, { params: { poolId: String(poolId) } })).body.posts as {
    id: number;
    likes: number;
    likedByMe: boolean;
  }[];

async function newPost(who: Who, poolId: number, kind: "NORMAL" | "MISSION" = "NORMAL") {
  const body =
    kind === "NORMAL" ? { kind, body: "สวัสดี" } : { kind, body: "ช่วยหน่อย", mission: { title: "ส่งของ", tag: "DELIVERY" } };
  const r = await who.client.call(createPost, { method: "POST", body, params: { poolId: String(poolId) } });
  expect(r.status).toBe(201);
  return r.body.post as { id: number; likes: number; likedByMe: boolean };
}

describe("post likes", () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await db.$disconnect();
  });

  it("like / unlike returns the count and is idempotent", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const p = await newPost(w.bee, w.poolId);
    expect(p).toMatchObject({ likes: 0, likedByMe: false });

    const first = await likeIt(w.j1, p.id);
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ likes: 1 });
    expect((await likeIt(w.j1, p.id)).body).toEqual({ likes: 1 }); // กดซ้ำไม่เพิ่ม
    expect(await db.postLike.count()).toBe(1);
    expect((await likeIt(w.j2, p.id)).body).toEqual({ likes: 2 });

    const off = await unlikeIt(w.j1, p.id);
    expect(off.status).toBe(200);
    expect(off.body).toEqual({ likes: 1 }); // ของคนอื่นยังอยู่
    expect((await unlikeIt(w.j1, p.id)).body).toEqual({ likes: 1 });
    expect((await unlikeIt(w.admin, p.id)).body).toEqual({ likes: 1 }); // ไม่เคยกดก็ไม่ error
  });

  it("the feed shows each post's count and whether *I* liked it", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const a = await newPost(w.bee, w.poolId);
    const b = await newPost(w.j1, w.poolId);
    await likeIt(w.j1, a.id);
    await likeIt(w.j2, a.id);
    await likeIt(w.j2, b.id);

    const pick = async (who: Who) => (await feedOf(who, w.poolId)).map((p) => [p.id, p.likes, p.likedByMe]);
    expect(await pick(w.j1)).toEqual([[b.id, 1, false], [a.id, 2, true]]);
    expect(await pick(w.j2)).toEqual([[b.id, 1, true], [a.id, 2, true]]);
    expect(await pick(w.bee)).toEqual([[b.id, 1, false], [a.id, 2, false]]);
  });

  it("earns no karma for the liker or the author", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const p = await newPost(w.bee, w.poolId);
    const before = await db.karmaEvent.count();
    await likeIt(w.j1, p.id);
    await unlikeIt(w.j1, p.id);
    await likeIt(w.j1, p.id);
    expect(await db.karmaEvent.count()).toBe(before);
  });

  it("observers may like a normal post; likes also work before start and after reveal", async () => {
    const w = await makeWorld();
    const p = await newPost(w.bee, w.poolId);
    expect((await likeIt(w.obs, p.id)).body).toEqual({ likes: 1 });
    await revealPool(w.poolId);
    expect((await likeIt(w.j1, p.id)).body).toEqual({ likes: 2 });
  });

  it("mission posts: seniors can like; junior and observer get 404 (like and unlike)", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const m = await newPost(w.bee, w.poolId, "MISSION");
    expect((await likeIt(w.admin, m.id)).body).toEqual({ likes: 1 });
    for (const who of [w.j1, w.obs]) {
      const r = await likeIt(who, m.id);
      expect(r.status).toBe(404);
      expect(r.body.error.code).toBe("POST_NOT_FOUND");
      expect((await unlikeIt(who, m.id)).status).toBe(404);
    }
    expect(await db.postLike.count()).toBe(1);
  });

  it("the role that counts is the one in the post's pool, not another pool", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const m = await newPost(w.bee, w.poolId, "MISSION");
    const other = await makePool(w.j1.client, { name: "บ้านของ j1" }); // j1 เป็นพี่ในบ้านอื่น
    expect(other.memberId).toBeGreaterThan(0);
    expect((await likeIt(w.j1, m.id)).status).toBe(404);
  });

  it("404 for outsiders, ex-members, unknown / deleted posts · 401 anonymous", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const p = await newPost(w.bee, w.poolId);
    const outsider = await signUp("Out");
    await makePool(outsider.client, { name: "อื่น" }); // เป็นพี่ของบ้านอื่น ไม่ใช่บ้านนี้

    for (const r of [
      await likeIt(outsider, p.id),
      await unlikeIt(outsider, p.id),
      await likeIt(w.j1, 99999),
      await likeIt(w.j1, "abc"),
    ]) {
      expect(r.status).toBe(404);
    }
    expect((await likeIt({ client: new TestClient() }, p.id)).status).toBe(401);
    expect((await unlikeIt({ client: new TestClient() }, p.id)).status).toBe(401);

    await db.poolMember.update({ where: { id: w.j2.memberId }, data: { status: "LEFT" } });
    expect((await likeIt(w.j2, p.id)).status).toBe(404);

    await db.post.update({ where: { id: p.id }, data: { deletedAt: new Date() } });
    expect((await likeIt(w.j1, p.id)).status).toBe(404);
    expect((await unlikeIt(w.j1, p.id)).status).toBe(404);
    expect(await db.postLike.count()).toBe(0);
  });
});
