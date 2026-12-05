// อวตารอัตโนมัติตอนสร้างบ้านและตอนเข้าด้วยรหัสพี่ + SQL เติมข้อมูลเก่า
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { avatarPresets } from "../../web/lib/client/avatars";
import { close, pool, resetDb, signUp, sql } from "./helpers/api.js";
import { uploaded } from "./helpers/images.js";
import { expectError, join, joinJunior, makeWorld, pair, startPool } from "./helpers/world.js";

const require = createRequire(import.meta.url);
const rules = require("../rules.js");
const { writeWithAvatar, avatarColumns } = require("../avatars.js");

beforeAll(resetDb);
afterAll(close);

const AUTO = /^พี่[1-9]\d{3}$/;
const KEYS = rules.AVATAR_PRESET_KEYS;
const at = (world, path = "") => `/api/pools/${world.id}${path}`;
const rowOf = async (client) =>
  (
    await sql("SELECT status, role, avatar_name AS name, avatar_key AS `key`, avatar_url AS url FROM pool_members WHERE id = ?", [
      client.member.id,
    ])
  )[0];
// จำลองข้อมูลเก่า: แถวที่ยังไม่มีอวตาร
const blank = (...clients) =>
  sql("UPDATE pool_members SET avatar_name = NULL, avatar_key = NULL, avatar_url = NULL WHERE id IN (?)", [
    clients.map((c) => c.member.id),
  ]);
const expectAuto = (member) => {
  expect(member.avatarName).toMatch(AUTO);
  expect(KEYS).toContain(member.avatarKey);
};
const emptyWorld = () => makeWorld({ seniors: 0, juniors: 0 });

// ใส่แถวที่จองชื่อ พี่1000-พี่9999 ไว้ในบ้าน ยกเว้นตัวใน free (เป็นคนที่ออกไปแล้ว)
async function takeAllNamesExcept(poolId, free) {
  const digits = "(SELECT 0 d UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9)";
  const n = "1000 + a.d * 1000 + b.d * 100 + c.d * 10 + e.d";
  const from = `FROM ${digits} a CROSS JOIN ${digits} b CROSS JOIN ${digits} c CROSS JOIN ${digits} e WHERE a.d < 9`;
  const tag = `bulk${poolId}-`;
  await sql(`INSERT INTO users (email, password_hash, real_name, nickname) SELECT CONCAT(?, ${n}, '@x.test'), 'x', 'x', 'x' ${from}`, [tag]);
  await sql(
    `INSERT INTO pool_members (pool_id, user_id, role, status, avatar_name, avatar_key)
     SELECT ?, id, 'SENIOR', 'LEFT', CONCAT('พี่', SUBSTRING(email, ?, 4)), 'fox' FROM users WHERE email LIKE ? AND SUBSTRING(email, ?, 4) NOT IN (?)`,
    [poolId, tag.length + 1, `${tag}%`, tag.length + 1, free.map(String)],
  );
}

describe("เติมอวตารอัตโนมัติ", () => {
  it("รายการรูปชุดฝั่ง server ตรงกับหน้าเว็บ และตรงกับ backfill-avatars.sql", () => {
    expect([...KEYS]).toEqual(avatarPresets.map((p) => p.key));
    const script = readFileSync(new URL("../backfill-avatars.sql", import.meta.url), "utf8");
    expect(script).toContain(KEYS.map((k) => `'${k}'`).join(", "));
    expect(script).toContain(`FLOOR(RAND() * ${KEYS.length})`);
  });

  it("สร้างบ้าน: ผู้สร้าง (ผู้ดูแล) ได้อวตารทันที ไม่ต้องตั้งเอง และแก้ได้ที่หน้าอวตาร", async () => {
    const { admin, id } = await emptyWorld();
    expectAuto(admin.member);
    const detail = await admin.get(`/api/pools/${id}`);
    expect(detail.body.needsAvatar).toBe(false);
    const changed = await admin.patch(`/api/pools/${id}/members/me`, { avatarName: "เลือกเอง", avatarKey: "owl" });
    expect(changed.body.member).toMatchObject({ avatarName: "เลือกเอง", avatarKey: "owl" });
  });

  it("รหัสพี่: ไม่ส่งอะไร = สุ่มทั้งคู่ · ส่งบางช่อง = เติมเฉพาะช่องที่ว่าง · เลือกครบ = ได้ตามที่เลือก · น้องไม่มี", async () => {
    const world = await emptyWorld();
    const enter = async (extra) => join(world.id, world.codes.senior, await signUp(), extra);

    expectAuto((await enter({})).member);
    const named = (await enter({ avatarName: "มีแต่ชื่อ" })).member;
    expect(named.avatarName).toBe("มีแต่ชื่อ");
    expect(KEYS).toContain(named.avatarKey);
    const pictured = (await enter({ avatarKey: "bee" })).member;
    expect(pictured.avatarName).toMatch(AUTO);
    expect(pictured.avatarKey).toBe("bee");
    const chosen = (await enter({ avatarName: "ครบ", avatarKey: "frog", askAvatar: true })).member;
    expect(chosen).toMatchObject({ avatarName: "ครบ", avatarKey: "frog" });

    const uploader = await signUp();
    const url = await uploaded(uploader);
    const own = (await join(world.id, world.codes.senior, uploader, { avatarUrl: url })).member;
    expect(own).toMatchObject({ avatarKey: null, avatarUrl: url });
    expect(own.avatarName).toMatch(AUTO);

    expect((await joinJunior(world)).member).toMatchObject({ avatarName: null, avatarKey: null });
  });

  it("กลับเข้าบ้าน: อวตารที่ค้างอยู่ใช้ต่อ · ไม่มีแล้วได้ใหม่ (รวมคนที่เปลี่ยนจากรหัสน้องเป็นรหัสพี่)", async () => {
    const world = await makeWorld({ seniors: 1, juniors: 1 });
    const [senior] = world.seniors;
    const [junior] = world.juniors;
    await senior.del(at(world, "/members/me"));
    expect(await rowOf(senior)).toMatchObject({ status: "LEFT", name: null });
    await join(world.id, world.codes.senior, senior);
    expectAuto(senior.member);

    await junior.del(at(world, "/members/me"));
    await join(world.id, world.codes.senior, junior);
    expectAuto(junior.member);

    await startPool(world.id);
    const kept = senior.member.avatarName;
    await senior.del(at(world, "/members/me"));
    await join(world.id, world.codes.senior, senior);
    expect(senior.member.avatarName).toBe(kept);
  });

  it("เข้าพร้อมกันหลายคนในบ้านเดียว ได้ชื่อไม่ซ้ำกันทุกคน", async () => {
    const world = await emptyWorld();
    const users = await Promise.all(Array.from({ length: 8 }, () => signUp()));
    await Promise.all(users.map((user) => join(world.id, world.codes.senior, user)));
    const names = [world.admin, ...users].map((c) => c.member.avatarName);
    expect(new Set(names).size).toBe(names.length);
  });

  it("เลขเกือบหมดบ้าน: สุ่มได้เฉพาะเลขที่ยังว่าง", async () => {
    const world = await emptyWorld();
    await blank(world.admin);
    await takeAllNamesExcept(world.id, [4821, 7305]);
    const first = await join(world.id, world.codes.senior, await signUp());
    const second = await join(world.id, world.codes.senior, await signUp());
    expect([first.member.avatarName, second.member.avatarName].sort()).toEqual(["พี่4821", "พี่7305"]);
  });

  it("บังคับให้ชนกัน (อ่านรายชื่อได้ของเก่า) → UNIQUE กันไว้ แล้วสุ่มใหม่จนได้ชื่อว่าง", async () => {
    const world = await emptyWorld();
    await sql("UPDATE pool_members SET avatar_name = 'พี่1000' WHERE id = ?", [world.admin.member.id]);
    const junior = await joinJunior(world);
    const stale = { query: async () => [[]] }; // มองไม่เห็นว่า พี่1000 ถูกใช้แล้ว
    let writes = 0;
    const saved = await writeWithAvatar(
      stale,
      world.id,
      rules.NO_AVATAR,
      (avatar) => {
        writes += 1;
        return pool.query("UPDATE pool_members SET ? WHERE id = ?", [avatarColumns(avatar), junior.member.id]);
      },
      () => 0, // สุ่มได้ตัวแรกเสมอ
    );
    expect(writes).toBe(2);
    expect(saved).toMatchObject({ avatarName: "พี่1001", avatarKey: KEYS[0] });
    expect((await rowOf(junior)).name).toBe("พี่1001");
  });

  it("ชื่อที่ผู้ใช้เลือกเองแล้วซ้ำ ไม่ถูกเปลี่ยนให้เงียบๆ → 409", async () => {
    const world = await emptyWorld();
    const res = await (await signUp()).post("/api/pools/join", {
      code: world.codes.senior,
      avatarName: world.admin.member.avatarName,
    });
    expectError(res, 409, "AVATAR_NAME_TAKEN");
  });
});

describe("backfill-avatars.sql", () => {
  const statements = readFileSync(new URL("../backfill-avatars.sql", import.meta.url), "utf8")
    .replace(/^\s*--.*$/gm, "")
    .split(/;\s*$/m)
    .map((s) => s.trim())
    .filter(Boolean);
  // คืนผลของคำสั่งตรวจตัวสุดท้าย
  async function backfill() {
    const conn = await pool.getConnection();
    try {
      let rows;
      for (const statement of statements) [rows] = await conn.query(statement);
      return Number(rows[0].still_incomplete);
    } finally {
      conn.release();
    }
  }
  const snapshot = () =>
    sql("SELECT id, status, role, base_role, avatar_name, avatar_key, avatar_url FROM pool_members ORDER BY id");

  it("เติมเฉพาะกล่องพี่ที่ยังอยู่และอวตารไม่ครบ · ของที่มีไม่เปลี่ยน · รันซ้ำไม่เปลี่ยนอะไร", async () => {
    await resetDb();
    const world = await makeWorld({ seniors: 6, juniors: 1 });
    const [chosen, onlyName, onlyKey, watcher, left, empty] = world.seniors;
    const [junior] = world.juniors;
    await pair(world, chosen, junior);
    await blank(world.admin, watcher, left, empty);
    const set = (client, sqlSet) => sql(`UPDATE pool_members SET ${sqlSet} WHERE id = ?`, [client.member.id]);
    await set(onlyName, "avatar_key = NULL");
    await set(onlyKey, "avatar_name = NULL");
    await set(watcher, "role = 'OBSERVER', base_role = 'SENIOR'");
    await set(left, "status = 'LEFT'");

    expect(await backfill()).toBe(0);
    for (const client of [world.admin, empty]) {
      const row = await rowOf(client);
      expectAuto({ avatarName: row.name, avatarKey: row.key });
    }
    expect(await rowOf(chosen)).toMatchObject({ name: chosen.member.avatarName, key: "fox" });
    expect((await rowOf(onlyName)).name).toBe(onlyName.member.avatarName);
    expect(KEYS).toContain((await rowOf(onlyName)).key);
    expect((await rowOf(onlyKey)).name).toMatch(AUTO);
    expect((await rowOf(onlyKey)).key).toBe("fox");
    for (const client of [junior, watcher, left]) expect(await rowOf(client)).toMatchObject({ name: null, key: null });

    const names = (await sql("SELECT avatar_name AS n FROM pool_members WHERE avatar_name IS NOT NULL")).map((r) => r.n);
    expect(new Set(names).size).toBe(names.length);
    const after = await snapshot();
    expect(await backfill()).toBe(0);
    expect(await snapshot()).toEqual(after);
  });

  it("เลขเกือบหมดบ้าน: แจกเฉพาะเลขที่ว่าง ไม่ชนของเดิม · แต่ละบ้านนับแยกกัน", async () => {
    await resetDb();
    const crowded = await makeWorld({ seniors: 1, juniors: 0 });
    const other = await makeWorld({ seniors: 1, juniors: 0 });
    await blank(crowded.admin, crowded.seniors[0], other.admin, other.seniors[0]);
    await takeAllNamesExcept(crowded.id, [1234, 9876]);

    expect(await backfill()).toBe(0);
    const names = async (world) => [(await rowOf(world.admin)).name, (await rowOf(world.seniors[0])).name].sort();
    expect(await names(crowded)).toEqual(["พี่1234", "พี่9876"]);
    const [x, y] = await names(other);
    expect(x).toMatch(AUTO);
    expect(x).not.toBe(y);
  });
});
