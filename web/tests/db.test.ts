import { afterAll, describe, expect, it } from "vitest";
import "dotenv/config";
import { db } from "@/lib/db";

// ทดสอบว่า migration ถูกใช้กับฐานข้อมูลในเครื่องครบ 16 ตาราง
describe("database", () => {
  afterAll(async () => {
    await db.$disconnect();
  });

  it("has all 16 model tables after migration", async () => {
    const rows = await db.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    expect(rows.map((r) => r.tablename).sort()).toEqual(
      [
        "ChatRoom", "ChatRoomMember", "Guess", "Hint", "ImpersonationGrant",
        "JoinCode", "KarmaEvent", "Message", "Mission", "MissionInterest",
        "Pairing", "Pool", "PoolMember", "Post", "PostLike", "User",
      ].sort(),
    );
  });
});
