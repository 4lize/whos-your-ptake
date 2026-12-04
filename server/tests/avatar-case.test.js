// ชื่ออวตารห้ามซ้ำแบบไม่สนตัวพิมพ์เล็ก/ใหญ่ (เจ้าของ 2026-12-04)
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { close, resetDb, signUp, sql } from "./helpers/api.js";
import { expectError, join, makeWorld, startPool } from "./helpers/world.js";

beforeAll(resetDb);
afterAll(close);

const tryJoin = (client, world, avatarName) =>
  client.post("/api/pools/join", { code: world.codes.senior, avatarName, avatarKey: "fox" });

describe("ชื่ออวตารไม่สนตัวพิมพ์", () => {
  it('"Fox" กับ "fox" เข้าพร้อมกัน: 201 หนึ่ง 409 หนึ่ง', async () => {
    const world = await makeWorld({ seniors: 0, juniors: 0 });
    const [a, b] = [await signUp(), await signUp()];
    const results = await Promise.all([tryJoin(a, world, "Fox"), tryJoin(b, world, "fox")]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409).body.error.code).toBe("AVATAR_NAME_TAKEN");
  });

  it("แก้อวตารเป็นชื่อคนอื่นต่างตัวพิมพ์ → 409 · เปลี่ยนตัวพิมพ์ชื่อตัวเองได้และเก็บตามที่พิมพ์ · บ้านอื่นใช้ชื่อเดียวกันได้", async () => {
    const world = await makeWorld({ seniors: 0, juniors: 0 });
    const other = await makeWorld({ seniors: 0, juniors: 0 });
    const rename = (client, avatarName) =>
      client.patch(`/api/pools/${world.id}/members/me`, { avatarName, avatarKey: "owl" });
    expect((await rename(world.admin, "Night Owl")).status).toBe(200);
    expect((await rename(world.admin, "NIGHT OWL")).body.member.avatarName).toBe("NIGHT OWL");
    const second = await join(world.id, world.codes.senior, await signUp(), { avatarName: "หมี", avatarKey: "cat" });
    expectError(await rename(second, "night owl"), 409, "AVATAR_NAME_TAKEN");
    expect((await tryJoin(await signUp(), other, "night owl")).status).toBe(201);
  });

  // collation แบบ _ci มองอีโมจิทุกตัวว่าเท่ากัน จึงใช้คอลัมน์ LOWER() แทน
  it("อีโมจิคนละตัว และคำไทยที่ต่างกันแค่วรรณยุกต์ ยังเป็นคนละชื่อ", async () => {
    const world = await makeWorld({ seniors: 0, juniors: 0 });
    for (const name of ["🦊", "🐱", "แมว", "แม้ว"]) {
      expect((await tryJoin(await signUp(), world, name)).status).toBe(201);
    }
  });

  it("พี่ที่ออกกลางเกม: ชื่อยังถูกจองทุกรูปแบบตัวพิมพ์", async () => {
    const world = await makeWorld({ seniors: 0, juniors: 0 });
    const leaver = await join(world.id, world.codes.senior, await signUp(), { avatarName: "Tiger", avatarKey: "cat" });
    await startPool(world.id);
    await leaver.del(`/api/pools/${world.id}/members/me`);
    expectError(await tryJoin(await signUp(), world, "tiger"), 409, "AVATAR_NAME_TAKEN");
    expect((await tryJoin(leaver, world, "TIGER")).status).toBe(201);
    const [row] = await sql("SELECT avatar_name AS name FROM pool_members WHERE id = ?", [leaver.member.id]);
    expect(row.name).toBe("TIGER");
  });
});
