import { db } from "@/lib/db";
import { createPoolSchema } from "@/lib/contracts/pools";
import { handle, json, readJson } from "@/lib/http";
import { requireUser } from "@/lib/auth/require";
import { createPool, listMyPools } from "@/lib/services/pools";

// POST /api/pools — สร้างบ้าน (ผู้สร้างเป็นพี่ + ผู้ดูแล) คืนรหัสเข้าบ้าน 2 ชุด
export const POST = handle(async (req) => {
  const user = await requireUser(req);
  const input = createPoolSchema.parse(await readJson(req));
  const result = await createPool(db, user.id, input, new Date());
  return json(result, 201);
});

// GET /api/pools — บ้านของฉัน + บทบาท + phase
export const GET = handle(async (req) => {
  const user = await requireUser(req);
  return json({ pools: await listMyPools(db, user.id, new Date()) });
});
