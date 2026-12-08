// ภารกิจ (พี่ช่วยพี่): ตลาดภารกิจ → สนใจ → เจ้าของเลือกคน → ทำเสร็จ → ยืนยัน (ได้แต้มทั้งคู่)
// ใครกดอะไรได้ตอนไหน = ตารางใน rules.js หัวข้อ 8 · คนที่ไม่ใช่พี่ได้ 404 ทุก endpoint
const express = require("express");
const { pool: db, withTransaction } = require("../db");
const { apiError, parseId, readJson, checkInput, findMembership, findPeople, requireLogin, requireMember } = require("../guards");
const rules = require("../rules");
const { ensureDirectRoom } = require("./chat");
const { awardKarma } = require("./karma");

const router = express.Router();

// ข้อความที่ตามหลังการ์ดภารกิจ tag "ปลอมตัว" (คำขอจริงยังไปทางเมนูสวมรอย)
const IMPERSONATE_REQUEST_TEXT = "ขอปลอมตัวคุยกับน้องให้นะ";

const DENIED = {
  interest: "เจ้าของภารกิจกดรับภารกิจของตัวเองไม่ได้",
  accept: "เจ้าของภารกิจเท่านั้นที่เลือกคนทำได้",
  submit: "เฉพาะคนที่ถูกเลือกให้ทำเท่านั้นที่กดทำเสร็จได้",
  confirm: "เจ้าของภารกิจเท่านั้นที่ยืนยันได้",
  cancel: "เฉพาะเจ้าของหรือคนทำที่ยกเลิกได้",
};

const missionNotFound = () => apiError(404, "MISSION_NOT_FOUND", "ไม่พบภารกิจนี้");
const badState = (message) => apiError(409, "MISSION_BAD_STATE", message);
const lostRace = () => badState("มีคนเปลี่ยนสถานะภารกิจนี้ไปก่อนแล้ว");

// คนนี้ (เจ้าของ/คนทำ) ยังทำภารกิจได้อยู่ไหม: ยังอยู่ในบ้าน และมีสิทธิ์พี่ตอนนี้
const canStillDoMissions = (person, pool, now) => rules.canSeeMissions(rules.withRights(person, pool, now));

// ภารกิจ + โพสต์ต้นทาง + คนที่เกี่ยวข้อง
async function findMissions(where, params) {
  const [rows] = await db.query(
    `SELECT mi.id, mi.post_id AS postId, mi.title, mi.tag, mi.status, mi.doer_id AS doerId,
            mi.accepted_at AS acceptedAt, mi.submitted_at AS submittedAt,
            mi.confirmed_at AS confirmedAt, mi.cancelled_at AS cancelledAt,
            po.pool_id AS poolId, po.author_id AS authorId, po.body, po.image_url AS imageUrl, po.created_at AS createdAt
       FROM missions mi JOIN posts po ON po.id = mi.post_id
      WHERE ${where}
      ORDER BY mi.id DESC
      LIMIT 100`,
    params,
  );
  if (rows.length === 0) return [];
  const [interests] = await db.query(
    `SELECT mission_id AS missionId, member_id AS memberId FROM mission_interests
      WHERE mission_id IN (?) ORDER BY created_at, member_id`,
    [rows.map((row) => row.id)],
  );
  const people = await findPeople([
    ...rows.flatMap((row) => [row.authorId, row.doerId]),
    ...interests.map((i) => i.memberId),
  ]);
  return rows.map((row) => ({
    ...row,
    owner: people.get(row.authorId),
    doer: people.get(row.doerId) ?? null,
    interested: interests.filter((i) => i.missionId === row.id).map((i) => people.get(i.memberId)),
  }));
}

async function viewById(missionId, viewerId) {
  const [mission] = await findMissions("mi.id = ?", [missionId]);
  return rules.missionView(mission, viewerId);
}

/**
 * ด่านร่วมของทุกคำสั่ง: ต้องเป็นพี่ในบ้านนั้น → บ้านกำลังดำเนินอยู่ → คนกดมีสิทธิ์ → สถานะตอนนี้ทำได้
 * คืน { mission, member, pool, next } (next = สถานะหลังทำคำสั่ง)
 */
async function openCommand(req, command, now) {
  const [mission] = await findMissions("mi.id = ?", [parseId(req.params.missionId)]);
  const membership = mission ? await findMembership(req.user.id, mission.poolId) : null;
  if (!membership || !rules.canSeeMissions(membership.member)) throw missionNotFound();
  const { member, pool } = membership;

  if (rules.poolPhase(pool, now) !== "RUNNING") {
    throw apiError(409, "POOL_NOT_RUNNING", "ทำภารกิจได้เฉพาะช่วงที่กิจกรรมกำลังดำเนินอยู่");
  }
  if (!rules.canIssue(command, rules.missionActor(mission, member.id))) {
    throw apiError(403, "MISSION_FORBIDDEN", DENIED[command]);
  }
  const next = rules.nextMissionStatus(mission.status, command);
  if (!next) throw badState("ภารกิจนี้อยู่ในสถานะที่ทำคำสั่งนี้ไม่ได้แล้ว");
  return { mission, member, pool, next };
}

// เปลี่ยนสถานะเฉพาะเมื่อ "ยังเป็นสถานะเดิม" · มีคนเปลี่ยนไปก่อน (กดพร้อมกัน) = แก้ได้ 0 แถว = 409
// column = ชื่อคอลัมน์เวลาที่เขียนไว้ในโค้ดเรา · "SET ?" + object = mysql2 กางเป็น status = ?, doer_id = ? ให้
async function moveStatus(conn, mission, next, column, now, extra = {}) {
  const [result] = await conn.query(`UPDATE missions SET ?, ${column} = ? WHERE id = ? AND status = ?`, [
    { status: next, ...extra },
    now,
    mission.id,
    mission.status,
  ]);
  if (result.affectedRows !== 1) throw lostRace();
}

// ============================================================
// routes
// ============================================================

// GET /api/pools/:poolId/missions?view=open|asked|taken
router.get("/pools/:poolId/missions", requireLogin, requireMember, async (req, res) => {
  const query = checkInput(req.query);
  const view = query.oneOf("view", ["open", "asked", "taken"], { optional: true }) ?? "open";
  query.done();
  const { member, pool } = req;
  if (!rules.canSeeMissions(member)) throw missionNotFound();

  const filters = {
    open: "mi.status = 'OPEN' AND po.author_id <> ?", // ที่ยังเปิดของคนอื่น
    asked: "po.author_id = ?", // ที่ฉันขอ
    taken: "mi.doer_id = ?", // ที่ฉันเป็นคนทำ
  };
  const missions = await findMissions(`po.pool_id = ? AND ${filters[view]}`, [pool.id, member.id]);
  res.json({ missions: missions.map((m) => rules.missionView(m, member.id)) });
});

// "รับภารกิจนี้" — กดซ้ำได้ ไม่เกิดอะไรเพิ่ม
// ครั้งแรก: ส่งการ์ดภารกิจเข้าห้องตัวจริงพี่↔พี่ (เปิดห้องให้ถ้ายังไม่มี) · การ์ดไม่ได้แต้มแชท
// บันทึกความสนใจ + การ์ดในห้องตัวจริง (ต้องอยู่ใน transaction) · route นี้กับข้อมูลเดโมใช้ตัวเดียวกัน
// roomId = null คือไม่ส่งการ์ด · mission = { id, title, tag }
async function recordInterest(conn, { mission, memberId, roomId, now }) {
  try {
    await conn.query("INSERT INTO mission_interests (mission_id, member_id, created_at) VALUES (?, ?, ?)", [
      mission.id,
      memberId,
      now,
    ]);
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return; // เคยกดแล้ว → ไม่ส่งการ์ดซ้ำ
    throw error;
  }
  if (roomId === null) return;
  const send = (kind, missionId, body) =>
    conn.query(
      "INSERT INTO messages (room_id, sender_id, kind, mission_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      [roomId, memberId, kind, missionId, body, now],
    );
  await send("MISSION_CARD", mission.id, `สนใจทำภารกิจ: ${mission.title}`);
  if (mission.tag === "IMPERSONATE") await send("TEXT", null, IMPERSONATE_REQUEST_TEXT);
}

router.post("/missions/:missionId/interest", requireLogin, async (req, res) => {
  const now = new Date();
  const { mission, member, pool } = await openCommand(req, "interest", now);
  // เจ้าของออกจากบ้านไปแล้ว หรือไม่มีคู่ (เปิดห้องตัวจริงไม่ได้): บันทึกความสนใจเฉยๆ ไม่ส่งการ์ด
  const roomId = canStillDoMissions(mission.owner, pool, now)
    ? (await ensureDirectRoom(mission.poolId, member.id, mission.authorId)).roomId
    : null;

  await withTransaction((conn) => recordInterest(conn, { mission, memberId: member.id, roomId, now }));
  res.json({ mission: await viewById(mission.id, member.id) });
});

// เจ้าของเลือกคนทำ { doerId } (ต้องเคยกดสนใจ)
router.post("/missions/:missionId/accept", requireLogin, async (req, res) => {
  const input = checkInput(readJson(req));
  const doerId = input.id("doerId");
  input.done();
  const now = new Date();
  const { mission, member, pool, next } = await openCommand(req, "accept", now);
  const doer = mission.interested.find((p) => p.memberId === doerId);
  if (!doer) throw apiError(409, "DOER_NOT_INTERESTED", "คนนี้ยังไม่ได้กดรับภารกิจนี้");
  if (!canStillDoMissions(doer, pool, now)) {
    throw apiError(409, "DOER_NOT_INTERESTED", "คนนี้ทำภารกิจไม่ได้แล้ว (ออกจากบ้าน หรือตอนนี้ไม่มีคู่)");
  }
  await moveStatus(db, mission, next, "accepted_at", now, { doer_id: doerId });
  res.json({ mission: await viewById(mission.id, member.id) });
});

// คนทำกด "ทำเสร็จแล้ว (รอยืนยัน)"
router.post("/missions/:missionId/submit", requireLogin, async (req, res) => {
  const now = new Date();
  const { mission, member, next } = await openCommand(req, "submit", now);
  await moveStatus(db, mission, next, "submitted_at", now);
  res.json({ mission: await viewById(mission.id, member.id) });
});

// ยกเลิก (เจ้าของหรือคนทำ) มีผลทันที · อยากทำใหม่ต้องลงโพสต์ใหม่
router.post("/missions/:missionId/cancel", requireLogin, async (req, res) => {
  const now = new Date();
  const { mission, member, next } = await openCommand(req, "cancel", now);
  await moveStatus(db, mission, next, "cancelled_at", now, { cancelled_by_id: member.id });
  res.json({ mission: await viewById(mission.id, member.id) });
});

// เจ้าของยืนยันว่าเสร็จจริง → CONFIRMED + แต้มทั้งสองฝ่าย ใน transaction เดียว
router.post("/missions/:missionId/confirm", requireLogin, async (req, res) => {
  const now = new Date();
  const { mission, member, pool, next } = await openCommand(req, "confirm", now);
  const { doerId } = mission;
  if (doerId === null) throw badState("ภารกิจนี้ยังไม่มีคนทำ");

  const karma = await withTransaction(async (conn) => {
    await moveStatus(conn, mission, next, "confirmed_at", now);

    // กันปั่นแต้ม: เจ้าของ+คนทำคู่เดิม ได้แต้มภารกิจวันละครั้ง (วันตามเวลาไทย)
    const { start, end } = rules.bangkokDayRange(now);
    const [today] = await conn.query(
      `SELECT po.author_id AS giverId, mi.doer_id AS doerId FROM missions mi JOIN posts po ON po.id = mi.post_id
        WHERE po.pool_id = ? AND mi.id <> ? AND mi.status = 'CONFIRMED'
          AND mi.confirmed_at >= ? AND mi.confirmed_at < ?`,
      [pool.id, mission.id, start, end],
    );
    if (rules.missionPairAlreadyCounted(today, { giverId: member.id, doerId })) {
      const limited = { awarded: false, points: 0, reason: "PAIR_LIMIT" };
      return { giver: limited, doer: limited };
    }
    const event = { poolId: pool.id, sourceId: mission.id, now };
    return {
      giver: await awardKarma(conn, { ...event, memberId: member.id, type: "MISSION_GIVER" }),
      doer: await awardKarma(conn, { ...event, memberId: doerId, type: "MISSION_DOER" }),
    };
  });
  res.json({ mission: await viewById(mission.id, member.id), karma });
});

module.exports = router;
module.exports.recordInterest = recordInterest;
