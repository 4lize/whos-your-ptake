import { db } from "@/lib/db";
import { pairManuallySchema } from "@/lib/contracts/pairings";
import { handle, json, parseId, readJson } from "@/lib/http";
import { requireAdmin, requireMember, requireUser } from "@/lib/auth/require";
import { getPairingTable, pairManually } from "@/lib/services/pairing";

// GET /api/pools/:poolId/pairings — ตารางคู่ (ผู้ดูแล; ทุกคนหลังเฉลย)
export const GET = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { member, pool } = await requireMember(user.id, poolId);
  return json(await getPairingTable(db, pool, member, new Date()));
});

// POST /api/pools/:poolId/pairings — จับ/ย้ายด้วยมือ (ผู้ดูแล)
export const POST = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { member, pool } = await requireAdmin(user.id, poolId);
  const input = pairManuallySchema.parse(await readJson(req));
  return json({ pairing: await pairManually(db, pool, member, input, new Date()) }, 201);
});
