import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { GET as me, PATCH as patchMe } from "@/app/api/auth/me/route";
import { TestClient, resetDb } from "./helpers/db";
import { signUp } from "./helpers/world";

const patch = (c: TestClient, body: unknown) => c.call(patchMe, { method: "PATCH", body });

describe("PATCH /api/auth/me", () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await db.$disconnect();
  });

  it("updates nickname, photoKey and contacts, returns { user }, and only touches me", async () => {
    const a = await signUp("Ann");
    const b = await signUp("Ben");
    const r = await patch(a.client, { nickname: "  แอน  ", photoKey: "cat", contact1: "ig: ann", contact2: "line: ann" });
    expect(r.status).toBe(200);
    expect(r.body.user).toMatchObject({
      id: a.userId,
      nickname: "แอน",
      photoKey: "cat",
      contact1: "ig: ann",
      contact2: "line: ann",
    });
    expect(JSON.stringify(r.body)).not.toContain("passwordHash");
    expect((await a.client.call(me)).body.user).toEqual(r.body.user);
    expect((await b.client.call(me)).body.user).toMatchObject({ nickname: "Ben", photoKey: null, contact1: null });
  });

  it("leaves omitted fields alone; null or blank clears the optional ones; {} changes nothing", async () => {
    const a = await signUp("Ann");
    await patch(a.client, { photoKey: "cat", contact1: "one", contact2: "two" });
    const partial = await patch(a.client, { contact2: "สอง" });
    expect(partial.body.user).toMatchObject({ nickname: "Ann", photoKey: "cat", contact1: "one", contact2: "สอง" });

    const cleared = await patch(a.client, { photoKey: null, contact1: null, contact2: "   " });
    expect(cleared.body.user).toMatchObject({ photoKey: null, contact1: null, contact2: null });

    const nothing = await patch(a.client, {});
    expect(nothing.status).toBe(200);
    expect(nothing.body.user).toEqual(cleared.body.user);
  });

  it("cannot change email, real name, id or password hash", async () => {
    const a = await signUp("Ann");
    const before = await db.user.findUniqueOrThrow({ where: { id: a.userId } });
    const r = await patch(a.client, {
      email: "evil@example.com",
      realName: "Someone Else",
      id: 999,
      passwordHash: "x",
      nickname: "N",
    });
    expect(r.status).toBe(200);
    const after = await db.user.findUniqueOrThrow({ where: { id: a.userId } });
    expect(after).toEqual({ ...before, nickname: "N" });
  });

  it("400 on bad input (nothing saved) · 401 anonymous", async () => {
    const a = await signUp("Ann");
    for (const body of [
      { nickname: "   " },
      { nickname: null },
      { nickname: "ก".repeat(51) },
      { photoKey: "https://example.com/x.png" }, // รับเฉพาะรหัสรูป preset
      { photoKey: "" },
      { contact1: "x".repeat(101) },
      { nickname: "ok", contact2: 5 },
    ]) {
      const r = await patch(a.client, body);
      expect(r.status, JSON.stringify(body)).toBe(400);
      expect(r.body.error.code).toBe("VALIDATION_ERROR");
    }
    expect((await a.client.call(me)).body.user).toMatchObject({ nickname: "Ann", photoKey: null, contact2: null });
    expect((await patch(new TestClient(), { nickname: "x" })).status).toBe(401);
  });
});
