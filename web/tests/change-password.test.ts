import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { POST as changePassword } from "@/app/api/auth/password/route";
import { POST as login } from "@/app/api/auth/login/route";
import { GET as me } from "@/app/api/auth/me/route";
import { TestClient, resetDb } from "./helpers/db";
import { signUp } from "./helpers/world";

const change = (c: TestClient, body: unknown) => c.call(changePassword, { method: "POST", body });
const loginAs = (nickname: string, password: string) =>
  new TestClient().call(login, { method: "POST", body: { email: `${nickname.toLowerCase()}@example.com`, password } });

beforeEach(resetDb);
afterAll(async () => {
  await resetDb();
  await db.$disconnect();
});

describe("POST /api/auth/password (change password while logged in)", () => {
  it("right old password → 200 { ok: true }; the new one logs in, the old one does not; still logged in here", async () => {
    const a = await signUp("Ann");
    const r = await change(a.client, { currentPassword: "password123", newPassword: "brand-new-pass" });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true });
    expect((await loginAs("Ann", "brand-new-pass")).status).toBe(200);
    const old = await loginAs("Ann", "password123");
    expect([old.status, old.body.error.code]).toEqual([401, "BAD_CREDENTIALS"]);
    expect((await a.client.call(me)).status).toBe(200);
    const row = await db.user.findUniqueOrThrow({ where: { id: a.userId } });
    expect(row.passwordHash).not.toContain("brand-new-pass");
  });

  it("wrong current password → 403 WRONG_PASSWORD and nothing changes", async () => {
    const a = await signUp("Ann");
    const before = (await db.user.findUniqueOrThrow({ where: { id: a.userId } })).passwordHash;
    const r = await change(a.client, { currentPassword: "not-my-password", newPassword: "brand-new-pass" });
    expect([r.status, r.body.error.code]).toEqual([403, "WRONG_PASSWORD"]);
    expect((await db.user.findUniqueOrThrow({ where: { id: a.userId } })).passwordHash).toBe(before);
    expect((await loginAs("Ann", "password123")).status).toBe(200);
  });

  it("new password rules: ≥ 8 and ≤ 72 chars, different from the old one → 400", async () => {
    const a = await signUp("Ann");
    for (const [newPassword, code] of [
      ["short", "VALIDATION_ERROR"],
      ["x".repeat(73), "VALIDATION_ERROR"],
      ["password123", "SAME_PASSWORD"],
    ] as const) {
      const r = await change(a.client, { currentPassword: "password123", newPassword });
      expect([r.status, r.body.error.code]).toEqual([400, code]);
    }
    expect((await change(a.client, { currentPassword: "password123" })).status).toBe(400);
    expect((await change(a.client, { newPassword: "brand-new-pass" })).status).toBe(400);
    expect((await loginAs("Ann", "password123")).status).toBe(200);
  });

  it("anonymous → 401; it only ever changes the caller's own password", async () => {
    const a = await signUp("Ann");
    const b = await signUp("Ben");
    expect((await change(new TestClient(), { currentPassword: "password123", newPassword: "brand-new-pass" })).status).toBe(401);
    await change(a.client, { userId: b.userId, currentPassword: "password123", newPassword: "brand-new-pass" });
    expect((await loginAs("Ben", "password123")).status).toBe(200);
    expect((await loginAs("Ann", "brand-new-pass")).status).toBe(200);
  });

  it("two changes with the same old password at once: only one wins (the other gets 403 or 409)", async () => {
    const a = await signUp("Ann");
    const twin = new TestClient();
    twin.cookie = a.client.cookie;
    const [x, y] = await Promise.all([
      change(a.client, { currentPassword: "password123", newPassword: "first-new-pass" }),
      change(twin, { currentPassword: "password123", newPassword: "second-new-pass" }),
    ]);
    expect([x.status, y.status].filter((s) => s === 200)).toHaveLength(1);
    const winner = x.status === 200 ? "first-new-pass" : "second-new-pass";
    expect((await loginAs("Ann", winner)).status).toBe(200);
  });
});
