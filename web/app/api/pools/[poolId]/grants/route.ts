import { db } from "@/lib/db";
import { listGrantsQuerySchema, requestGrantSchema } from "@/lib/contracts/grants";
import { handle, json, parseId, readJson } from "@/lib/http";
import { requireMember, requireUser } from "@/lib/auth/require";
import { listGrants, requestGrant } from "@/lib/services/impersonation";

// GET /api/pools/:poolId/grants?as=granter|impersonator — สิทธิ์/คำขอที่เกี่ยวกับฉัน (พี่)
export const GET = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { member, pool } = await requireMember(user.id, poolId);
  const query = listGrantsQuerySchema.parse(Object.fromEntries(new URL(req.url).searchParams));
  return json({ grants: await listGrants(db, pool, member, query.as, new Date()) });
});

// POST /api/pools/:poolId/grants { pairingId } — ขอสวมรอย
export const POST = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { member, pool } = await requireMember(user.id, poolId);
  const input = requestGrantSchema.parse(await readJson(req));
  return json({ grant: await requestGrant(db, pool, member, input.pairingId, new Date()) }, 201);
});
