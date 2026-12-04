import type { PrismaClient } from "@/lib/generated/prisma/client";
import type {
  CreatePostInput,
  CreatePostResponse,
  FeedQuery,
  FeedResponse,
  LikeResponse,
} from "@/lib/contracts/posts";
import { conflict, forbidden, notFound } from "@/lib/http";
import { canPost, postKindFilter } from "@/lib/policies/visibility";
import { poolPhase, type PoolTimes } from "@/lib/rules/time";
import { toPostView, postSelect } from "@/lib/views/post-view";
import { award } from "./karma";

type Pool = PoolTimes & { id: number };
type Member = { id: number; role: string; status: string };

/**
 * ลงโพสต์ (ธรรมดา หรือภารกิจ) + ให้แต้ม POST ใน transaction เดียวกัน
 * - ผู้ชมลงไม่ได้, น้องลงภารกิจไม่ได้ (403)
 * - โพสต์ธรรมดาลงได้ทุกช่วง แต่ได้แต้มเฉพาะช่วง RUNNING · โพสต์ภารกิจต้องอยู่ช่วง RUNNING (409)
 */
export async function createPost(
  client: PrismaClient,
  pool: Pool,
  member: Member,
  input: CreatePostInput,
  now: Date,
): Promise<CreatePostResponse> {
  if (!canPost(member, input.kind)) {
    throw forbidden(
      member.role === "JUNIOR" ? "น้องเทคลงโพสต์ภารกิจไม่ได้" : "ผู้ชมลงโพสต์ไม่ได้",
      "CANNOT_POST",
    );
  }
  if (input.kind === "MISSION" && poolPhase(pool, now) !== "RUNNING") {
    throw conflict("ลงภารกิจได้เฉพาะช่วงที่กิจกรรมกำลังดำเนินอยู่", "POOL_NOT_RUNNING");
  }

  const { id, karma } = await client.$transaction(async (tx) => {
    const created = await tx.post.create({
      data: {
        poolId: pool.id,
        authorId: member.id,
        kind: input.kind,
        body: input.body,
        ...(input.kind === "MISSION"
          ? { mission: { create: { title: input.mission.title, tag: input.mission.tag } } }
          : {}),
      },
      select: { id: true },
    });
    const karma = await award(tx, {
      poolId: pool.id,
      memberId: member.id,
      type: "POST",
      sourceId: created.id,
      now,
    });
    return { id: created.id, karma };
  });
  // อ่านกลับหลัง commit: postSelect ดึงหลายความสัมพันธ์ Prisma จะยิงพร้อมกันบน connection เดียวของ transaction (pg เตือน)
  const row = await client.post.findUniqueOrThrow({ where: { id }, select: postSelect(member.id) });
  return { post: toPostView(row, member.id), karma };
}

/** ฟีดโพสต์ ใหม่ → เก่า · โพสต์ภารกิจกรองที่ query (postKindFilter) ไม่ใช่ซ่อนทีหลัง */
export async function listFeed(
  client: PrismaClient,
  pool: Pool,
  member: Member,
  query: FeedQuery,
): Promise<FeedResponse> {
  const rows = await client.post.findMany({
    where: {
      poolId: pool.id,
      deletedAt: null,
      ...postKindFilter(member),
      ...(query.cursor ? { id: { lt: query.cursor } } : {}),
    },
    select: postSelect(member.id),
    orderBy: { id: "desc" },
    take: query.limit + 1, // เอามา 1 แถวเกินไว้ดูว่ามีหน้าถัดไปไหม
  });
  const page = rows.slice(0, query.limit);
  return {
    posts: page.map((r) => toPostView(r, member.id)),
    nextCursor: rows.length > query.limit ? page[page.length - 1].id : null,
  };
}

/**
 * กด / เลิกไลก์ → จำนวนไลก์ล่าสุด · ไม่ได้แต้ม
 * บทบาทดูจากบ้านของโพสต์นั้น · ไม่ใช่สมาชิก / มองไม่เห็นโพสต์ (กฎเดียวกับฟีด) / ถูกลบ = 404 เหมือนไม่มีโพสต์
 * กดซ้ำไม่ error: เพิ่มด้วย skipDuplicates (PK คือ postId+memberId) ลบด้วย deleteMany
 */
export async function setLike(
  client: PrismaClient,
  userId: number,
  postId: number,
  liked: boolean,
): Promise<LikeResponse> {
  const NOT_FOUND = () => notFound("ไม่พบโพสต์นี้", "POST_NOT_FOUND");
  const post = await client.post.findFirst({ where: { id: postId, deletedAt: null }, select: { poolId: true, kind: true } });
  if (!post) throw NOT_FOUND();
  const member = await client.poolMember.findUnique({
    where: { poolId_userId: { poolId: post.poolId, userId } },
    select: { id: true, role: true, status: true },
  });
  if (!member || member.status !== "ACTIVE") throw NOT_FOUND();
  const onlyKind = postKindFilter(member).kind;
  if (onlyKind && post.kind !== onlyKind) throw NOT_FOUND();

  if (liked) {
    await client.postLike.createMany({ data: [{ postId, memberId: member.id }], skipDuplicates: true });
  } else {
    await client.postLike.deleteMany({ where: { postId, memberId: member.id } });
  }
  return { likes: await client.postLike.count({ where: { postId } }) };
}
