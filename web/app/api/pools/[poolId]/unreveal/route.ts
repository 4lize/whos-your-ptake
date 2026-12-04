import { db } from "@/lib/db";
import { unrevealSchema } from "@/lib/contracts/reveal";
import { handle, json, parseId, badRequest } from "@/lib/http";
import { requireAdmin, requireUser } from "@/lib/auth/require";
import { unrevealPool } from "@/lib/services/reveal";

// POST /api/pools/:poolId/unreveal { endAt? } — ผู้ดูแลตั้งบ้านที่เฉลยแล้วกลับเป็น "ยังไม่เฉลย"
// body ว่างได้ (ไม่ใช่ readJson: ว่าง = ไม่เปลี่ยนวันจบ) · เลยวันจบเดิมแล้วต้องส่ง endAt ใหม่
export const POST = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { pool } = await requireAdmin(user.id, poolId);
  const text = await req.text();
  let raw: unknown = {};
  if (text.trim()) {
    try {
      raw = JSON.parse(text);
    } catch {
      throw badRequest("body ต้องเป็น JSON", "INVALID_JSON");
    }
  }
  const input = unrevealSchema.parse(raw);
  return json(await unrevealPool(db, pool, input, new Date()));
});
