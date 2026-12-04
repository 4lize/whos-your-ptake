import { db } from "@/lib/db";
import { joinPoolSchema } from "@/lib/contracts/pools";
import { handle, json, readJson } from "@/lib/http";
import { requireUser } from "@/lib/auth/require";
import { joinPool } from "@/lib/services/pools";

// POST /api/pools/join — เข้าบ้านด้วยรหัส (บทบาทมาจากรหัส) · รหัสพี่ต้องส่ง avatarName + avatarKey
export const POST = handle(async (req) => {
  const user = await requireUser(req);
  const input = joinPoolSchema.parse(await readJson(req));
  return json(await joinPool(db, user.id, input, new Date()), 201);
});
