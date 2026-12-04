import { db } from "@/lib/db";
import { createPostSchema, feedQuerySchema } from "@/lib/contracts/posts";
import { handle, json, parseId, readJson } from "@/lib/http";
import { requireMember, requireUser } from "@/lib/auth/require";
import { createPost, listFeed } from "@/lib/services/posts";

// GET /api/pools/:poolId/posts?cursor=<postId>&limit=20 — ฟีด (โพสต์ภารกิจเห็นเฉพาะพี่)
export const GET = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { member, pool } = await requireMember(user.id, poolId);
  const sp = new URL(req.url).searchParams;
  const query = feedQuerySchema.parse({
    cursor: sp.get("cursor") ?? undefined,
    limit: sp.get("limit") ?? undefined,
  });
  return json(await listFeed(db, pool, member, query));
});

// POST /api/pools/:poolId/posts — { kind:"NORMAL", body } หรือ { kind:"MISSION", body, mission:{title,tag} }
export const POST = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { member, pool } = await requireMember(user.id, poolId);
  const input = createPostSchema.parse(await readJson(req));
  return json(await createPost(db, pool, member, input, new Date()), 201);
});
