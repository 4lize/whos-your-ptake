// อวตารอัตโนมัติตอนสร้างบ้าน ตอนเข้าด้วยรหัสพี่ และตอนพี่รุ่นเก่าเปิดบ้าน
import { createRequire } from "node:module";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { avatarPresets } from "../../web/lib/client/avatars";
import { close, pool, resetDb, signUp, sql } from "./helpers/api.js";
import { uploaded } from "./helpers/images.js";
import { expectError, join, joinJunior, makeWorld, pair, startPool } from "./helpers/world.js";

const require = createRequire(import.meta.url);
const rules = require("../rules.js");
const { writeWithAvatar, fillMemberAvatar, avatarColumns } = require("../avatars.js");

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
  it("รายการรูปชุดฝั่ง server ตรงกับหน้าเว็บ", () => {
    expect([...KEYS]).toEqual(avatarPresets.map((p) => p.key));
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

describe("เติมอวตารให้พี่รุ่นเก่าตอนเปิดบ้าน (requireMember)", () => {
  afterEach(() => vi.restoreAllMocks());
  const open = (world, client) => client.get(at(world));
  const writesToMembers = (spy) =>
    spy.mock.calls.filter(([query]) => typeof query === "string" && /^\s*UPDATE pool_members SET avatar/.test(query));
  const set = (client, sqlSet) => sql(`UPDATE pool_members SET ${sqlSet} WHERE id = ?`, [client.member.id]);

  it("พี่ที่ไม่มีอวตารเลย (เช่นผู้สร้างบ้านรุ่นเก่า): เปิดบ้านแล้วได้ พี่#### + รูปชุด ทั้งในฐานข้อมูลและในคำตอบ", async () => {
    const world = await emptyWorld();
    await blank(world.admin);
    const res = await open(world, world.admin);
    expect(res.status).toBe(200);
    expectAuto(res.body.member);
    expect(res.body.needsAvatar).toBe(false);
    const row = await rowOf(world.admin);
    expect([row.name, row.key, row.url]).toEqual([res.body.member.avatarName, res.body.member.avatarKey, null]);
    // เปิดอีกรอบ = ค่าเดิม
    expect((await open(world, world.admin)).body.member).toMatchObject({ avatarName: row.name, avatarKey: row.key });
  });

  it("เติมได้กับทุกเส้นทางที่ผ่านด่านสมาชิก รวมเส้นทางผู้ดูแล", async () => {
    const world = await makeWorld({ seniors: 1, juniors: 0 });
    await blank(world.admin);
    const res = await world.admin.get(at(world, "/members"));
    expect(res.status).toBe(200);
    expectAuto(await rowOf(world.admin).then((r) => ({ avatarName: r.name, avatarKey: r.key })));
    await blank(world.admin);
    const admin = await world.admin.patch(at(world), {});
    expect(admin.status).not.toBe(404);
    expect((await rowOf(world.admin)).name).toMatch(AUTO);
  });

  it("มีแต่ชื่อ → ชื่อเดิม ได้รูปเพิ่ม", async () => {
    const world = await makeWorld({ seniors: 1, juniors: 0 });
    const [senior] = world.seniors;
    await set(senior, "avatar_name = 'ชื่อเดิม', avatar_key = NULL, avatar_url = NULL");
    const res = await open(world, senior);
    expect(res.body.member.avatarName).toBe("ชื่อเดิม");
    expect(KEYS).toContain(res.body.member.avatarKey);
    expect(await rowOf(senior)).toMatchObject({ name: "ชื่อเดิม", key: res.body.member.avatarKey, url: null });
  });

  it("มีแต่รูป (ชุด หรือรูปที่อัปโหลดเอง) → รูปเดิม ได้ชื่อเพิ่ม", async () => {
    const world = await makeWorld({ seniors: 2, juniors: 0 });
    const [preset, own] = world.seniors;
    await set(preset, "avatar_name = NULL, avatar_key = 'owl', avatar_url = NULL");
    const url = await uploaded(own);
    await set(own, `avatar_name = NULL, avatar_key = NULL, avatar_url = ${pool.escape(url)}`);

    const a = (await open(world, preset)).body.member;
    expect(a).toMatchObject({ avatarKey: "owl", avatarUrl: null });
    expect(a.avatarName).toMatch(AUTO);
    const b = (await open(world, own)).body.member;
    expect(b).toMatchObject({ avatarKey: null, avatarUrl: url });
    expect(b.avatarName).toMatch(AUTO);
    expect(await rowOf(own)).toMatchObject({ name: b.avatarName, key: null, url });
  });

  it("อวตารครบแล้ว → ไม่แตะ ไม่มีคำสั่งเขียนเลย (ทั้งชุดและรูปอัปโหลด)", async () => {
    const world = await makeWorld({ seniors: 2, juniors: 0 });
    const [preset, own] = world.seniors;
    const url = await uploaded(own);
    await set(own, `avatar_key = NULL, avatar_url = ${pool.escape(url)}`);
    const before = [await rowOf(preset), await rowOf(own)];
    const spy = vi.spyOn(pool, "query");
    await open(world, preset);
    await open(world, own);
    await open(world, world.admin);
    expect(writesToMembers(spy)).toHaveLength(0);
    expect([await rowOf(preset), await rowOf(own)]).toEqual(before);
  });

  it("น้อง, ผู้สังเกตการณ์ที่เดิมเป็นพี่ และคนที่ออกไปแล้ว → ไม่แตะ", async () => {
    const world = await makeWorld({ seniors: 2, juniors: 1 });
    const [watcher, left] = world.seniors;
    const [junior] = world.juniors;
    await blank(junior, watcher, left);
    await set(watcher, "role = 'OBSERVER', base_role = 'SENIOR'");
    expect((await open(world, junior)).status).toBe(200);
    expect((await open(world, watcher)).status).toBe(200);
    await left.del(at(world, "/members/me"));
    await blank(left);
    expect((await open(world, left)).status).toBe(404);
    for (const client of [junior, watcher, left]) expect(await rowOf(client)).toMatchObject({ name: null, key: null, url: null });
  });

  it("หลายคำขอพร้อมกันของคนเดียว → ได้อวตารเดียว และทุกคำตอบเห็นอันเดียวกัน", async () => {
    const world = await emptyWorld();
    await blank(world.admin);
    const responses = await Promise.all(Array.from({ length: 12 }, () => open(world, world.admin)));
    const row = await rowOf(world.admin);
    expect(row.name).toMatch(AUTO);
    for (const res of responses) {
      expect(res.status).toBe(200);
      expect(res.body.member).toMatchObject({ avatarName: row.name, avatarKey: row.key });
    }
  });

  it("หลายคนพร้อมกันในบ้านเดียว → ชื่อไม่ซ้ำกัน", async () => {
    const world = await makeWorld({ seniors: 6, juniors: 0 });
    const all = [world.admin, ...world.seniors];
    await blank(...all);
    await Promise.all(all.flatMap((c) => [open(world, c), open(world, c)]));
    const names = await Promise.all(all.map(async (c) => (await rowOf(c)).name));
    for (const name of names) expect(name).toMatch(AUTO);
    expect(new Set(names).size).toBe(names.length);
  });

  it("แถวถูกเติมให้ครบระหว่างอ่านกับเขียน (จำลอง) → ค่าที่บันทึกไว้ชนะ ไม่ถูกทับ", async () => {
    const world = await makeWorld({ seniors: 1, juniors: 0 });
    const [senior] = world.seniors;
    await blank(senior);
    const member = { id: senior.member.id, poolId: world.id, role: "SENIOR", avatarName: null, avatarKey: null, avatarUrl: null };
    // ก่อน UPDATE ของเรา มีคำขออื่นมาบันทึกอวตารที่ผู้ใช้เลือกเอง
    const racing = {
      query: async (query, params) => {
        if (/^\s*UPDATE pool_members/.test(query)) {
          await sql("UPDATE pool_members SET avatar_name = 'เลือกเอง', avatar_key = 'bee' WHERE id = ?", [member.id]);
        }
        return pool.query(query, params);
      },
    };
    const stored = await fillMemberAvatar(racing, member);
    expect(stored).toMatchObject({ avatarName: "เลือกเอง", avatarKey: "bee" });
    expect(member).toMatchObject({ avatarName: "เลือกเอง", avatarKey: "bee" });
    expect(await rowOf(senior)).toMatchObject({ name: "เลือกเอง", key: "bee" });
  });

  it("แถวเปลี่ยนเป็นชื่ออย่างเดียวระหว่างอ่านกับเขียน → ไม่ทับชื่อที่เพิ่งบันทึก", async () => {
    const world = await makeWorld({ seniors: 1, juniors: 0 });
    const [senior] = world.seniors;
    await blank(senior);
    const member = { id: senior.member.id, poolId: world.id, role: "SENIOR", avatarName: null, avatarKey: null, avatarUrl: null };
    const racing = {
      query: async (query, params) => {
        if (/^\s*UPDATE pool_members/.test(query)) await sql("UPDATE pool_members SET avatar_name = 'ชื่อใหม่' WHERE id = ?", [member.id]);
        return pool.query(query, params);
      },
    };
    const stored = await fillMemberAvatar(racing, member);
    expect(stored.avatarName).toBe("ชื่อใหม่");
    expect((await rowOf(senior)).name).toBe("ชื่อใหม่");
  });

  it("เติมไม่สำเร็จ → บันทึก error แล้วคำขอยังผ่านไปได้ · รอบหน้าลองใหม่", async () => {
    const world = await emptyWorld();
    await blank(world.admin);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const original = pool.query.bind(pool);
    const spy = vi.spyOn(pool, "query").mockImplementation((query, ...rest) =>
      typeof query === "string" && /^\s*UPDATE pool_members SET avatar/.test(query) ? Promise.reject(new Error("db พัง")) : original(query, ...rest),
    );
    const res = await open(world, world.admin);
    expect(res.status).toBe(200);
    expect(res.body.needsAvatar).toBe(true);
    expect(error).toHaveBeenCalled();
    spy.mockRestore();
    expectAuto((await open(world, world.admin)).body.member);
  });
});
