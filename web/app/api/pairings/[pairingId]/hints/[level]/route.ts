import { db } from "@/lib/db";
import { putHintSchema } from "@/lib/contracts/hints";
import { handle, json, notFound, parseId, readJson } from "@/lib/http";
import { requireUser } from "@/lib/auth/require";
import { upsertHint } from "@/lib/services/hints";

// PUT /api/pairings/:pairingId/hints/:level — พี่ของคู่นั้นเขียน/แก้คำใบ้ (ก่อนวันเฉลย)
export const PUT = handle<{ pairingId: string; level: string }>(async (req, { params }) => {
  const p = await params;
  const pairingId = parseId(p.pairingId);
  if (p.level !== "1" && p.level !== "2") throw notFound("ไม่พบคำใบ้ระดับนี้", "HINT_LEVEL_NOT_FOUND");
  const user = await requireUser(req);
  const input = putHintSchema.parse(await readJson(req));
  const level = p.level === "1" ? 1 : 2;
  return json(await upsertHint(db, user.id, pairingId, level, input.body, new Date()));
});
