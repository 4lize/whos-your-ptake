// โพสต์ในบ้าน + ไลก์ · โพสต์ภารกิจเห็นเฉพาะพี่ (กรองตั้งแต่ใน SQL)
const express = require("express");
const { pool: db, withTransaction } = require("../db");
const { apiError, parseId, readJson, checkInput, findMembership, requireLogin, requireMember } = require("../guards");
const rules = require("../rules");
const { awardKarma } = require("./karma");
const { claimUpload } = require("./uploads");

const router = express.Router();

const POST_BODY = { min: 1, minMessage: "กรุณาเขียนข้อความ", max: 2000, maxMessage: "ยาวเกิน 2000 ตัวอักษร" };
const TITLE = { min: 1, minMessage: "กรุณาตั้งชื่อภารกิจ", max: 80, maxMessage: "ชื่อภารกิจยาวเกิน 80 ตัวอักษร" };
const postNotFound = () => apiError(404, "POST_NOT_FOUND", "ไม่พบโพสต์นี้");

// โพสต์ + คนเขียน + ภารกิจ (ถ้ามี) + จำนวนไลก์ + ฉันไลก์ไหม · where เขียนในโค้ดเรา ค่าจริงส่งผ่าน ?
async function findPosts(viewerId, where, params, limit) {
  const [rows] = await db.query(
    `SELECT po.id, po.kind, po.body, po.image_url AS imageUrl, po.created_at AS createdAt,
            m.id AS memberId, u.real_name AS realName, u.nickname, u.photo_key AS photoKey, u.photo_url AS photoUrl,
            mi.id AS missionId, mi.title, mi.tag, mi.status,
            (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = po.id) AS likes,
            (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = po.id AND l.member_id = ?) AS mine
       FROM posts po
       JOIN pool_members m ON m.id = po.author_id
       JOIN users u ON u.id = m.user_id
       LEFT JOIN missions mi ON mi.post_id = po.id
      WHERE po.deleted_at IS NULL AND ${where}
      ORDER BY po.id DESC
      LIMIT ?`,
    [viewerId, ...params, limit],
  );
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    body: row.body,
    imageUrl: row.imageUrl,
    createdAt: row.createdAt.toISOString(),
    author: { ...rules.person(row), isMe: row.memberId === viewerId },
    mission: row.missionId ? { id: row.missionId, title: row.title, tag: row.tag, status: row.status } : null,
    likes: row.likes,
    likedByMe: row.mine > 0,
  }));
}

// GET /api/pools/:poolId/posts?cursor=<postId>&limit=20 — ใหม่ → เก่า
router.get("/pools/:poolId/posts", requireLogin, requireMember, async (req, res) => {
  const query = checkInput(req.query);
  const cursor = query.queryInt("cursor", { positive: true });
  const limit = query.queryInt("limit", { min: 1, max: 50 }) ?? 20;
  query.done();

  let where = "po.pool_id = ?";
  const params = [req.pool.id];
  const onlyKind = rules.postKindFilter(req.member).kind; // น้อง/ผู้ชม = เฉพาะโพสต์ธรรมดา
  if (onlyKind) {
    where += " AND po.kind = ?";
    params.push(onlyKind);
  }
  if (cursor) {
    where += " AND po.id < ?";
    params.push(cursor);
  }
  // ขอเกินมา 1 แถว ไว้ดูว่ามีหน้าถัดไปไหม
  const posts = await findPosts(req.member.id, where, params, limit + 1);
  const page = posts.slice(0, limit);
  res.json({ posts: page, nextCursor: posts.length > limit ? page[page.length - 1].id : null });
});

// POST /api/pools/:poolId/posts — { kind:"NORMAL", body, imageUrl? } หรือ { kind:"MISSION", body, imageUrl?, mission:{title,tag} }
router.post("/pools/:poolId/posts", requireLogin, requireMember, async (req, res) => {
  const input = checkInput(readJson(req));
  const { kind } = input.body;
  if (kind !== "NORMAL" && kind !== "MISSION") {
    input.bad("kind", "Invalid input");
    input.done();
  }
  const body = input.text("body", POST_BODY);
  const sentImage = input.text("imageUrl", { max: 500, optional: true, nullable: true }) ?? null;
  let title, tag;
  if (kind === "MISSION") {
    const mission = input.child("mission");
    if (mission) {
      title = mission.text("title", TITLE);
      tag = mission.oneOf("tag", ["DELIVERY", "IMPERSONATE", "OTHER"], { optional: true }) ?? "OTHER";
    }
  }
  input.done();

  const { member, pool } = req;
  const now = new Date();
  if (!rules.canPost(member, kind)) {
    const who = rules.rightsOf(member) === "JUNIOR" ? "น้องเทค" : "ผู้สังเกตการณ์";
    const why = `${who}ลงโพสต์ภารกิจไม่ได้`;
    throw apiError(403, "CANNOT_POST", why);
  }
  if (kind === "MISSION" && rules.poolPhase(pool, now) !== "RUNNING") {
    throw apiError(409, "POOL_NOT_RUNNING", "ลงภารกิจได้เฉพาะช่วงที่กิจกรรมกำลังดำเนินอยู่");
  }

  // โพสต์ + ภารกิจ + แต้ม บันทึกพร้อมกัน
  const { postId, karma } = await withTransaction(async (conn) => {
    const imageUrl = sentImage === null ? null : await claimUpload(conn, req.user.id, sentImage);
    const [post] = await conn.query(
      "INSERT INTO posts (pool_id, author_id, kind, body, image_url, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      [pool.id, member.id, kind, body, imageUrl, now],
    );
    if (kind === "MISSION") {
      await conn.query("INSERT INTO missions (post_id, title, tag) VALUES (?, ?, ?)", [post.insertId, title, tag]);
    }
    const karma = await awardKarma(conn, {
      poolId: pool.id,
      memberId: member.id,
      type: "POST",
      sourceId: post.insertId,
      now,
    });
    return { postId: post.insertId, karma };
  });
  const [post] = await findPosts(member.id, "po.id = ?", [postId], 1);
  res.status(201).json({ post, karma });
});

// กด / เลิกไลก์ · กดซ้ำได้ผลเดิม · มองไม่เห็นโพสต์ (กฎเดียวกับฟีด) = 404 เหมือนไม่มีโพสต์
async function setLike(req, res, liked) {
  const postId = parseId(req.params.postId);
  const [[post]] = await db.query(
    "SELECT pool_id AS poolId, kind FROM posts WHERE id = ? AND deleted_at IS NULL",
    [postId],
  );
  const membership = post ? await findMembership(req.user.id, post.poolId) : null;
  if (!membership) throw postNotFound();
  const onlyKind = rules.postKindFilter(membership.member).kind;
  if (onlyKind && post.kind !== onlyKind) throw postNotFound();

  const key = [postId, membership.member.id];
  if (liked) {
    // มีอยู่แล้ว = ไม่ทำอะไร
    await db.query("INSERT INTO post_likes (post_id, member_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE post_id = post_id", key);
  } else {
    await db.query("DELETE FROM post_likes WHERE post_id = ? AND member_id = ?", key);
  }
  const [[count]] = await db.query("SELECT COUNT(*) AS likes FROM post_likes WHERE post_id = ?", [postId]);
  res.json({ likes: count.likes });
}

router.post("/posts/:postId/like", requireLogin, (req, res) => setLike(req, res, true));
router.delete("/posts/:postId/like", requireLogin, (req, res) => setLike(req, res, false));

module.exports = router;
