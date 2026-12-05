// คะแนนวิบากกรรม + สิ่งที่ผูกกับคะแนนและวันเฉลย:
// คะแนนของฉัน / กระดานอันดับ / คำใบ้ / ทายพี่เทค / เฉลย + ยกเลิกเฉลย
// กติกา (ได้เท่าไร วันละกี่ครั้ง ใครเห็นอะไร) อยู่ใน rules.js
const express = require("express");
const { pool: db, withTransaction } = require("../db");
const { apiError, parseId, readJson, checkInput, findMembership, findPeople, HAS_PAIR, requireLogin, requireMember, requireAdmin } = require("../guards");
const rules = require("../rules");
const { claimUpload } = require("./uploads");

const router = express.Router();

// ============================================================
// ให้แต้ม + นับแต้ม (ไฟล์อื่นเรียกใช้)
// ============================================================
const no = (reason) => ({ awarded: false, points: 0, reason });

/**
 * ให้แต้ม 1 เหตุการณ์ · เรียกจาก "ใน transaction" ของเหตุการณ์นั้น (ส่งข้อความ, โพสต์, ยืนยันภารกิจ)
 * เหตุการณ์สำเร็จ แต้มถึงถูกบันทึก ถ้า rollback ก็หายไปด้วยกัน
 * type = MESSAGE | POST | MISSION_GIVER | MISSION_DOER | IMPERSONATOR | GRANTER
 * sourceId = id ของสิ่งที่ทำให้ได้แต้ม (ข้อความ/โพสต์/ภารกิจ/สิทธิ์สวมรอย) ใช้กันให้ซ้ำ
 */
async function awardKarma(conn, { poolId, memberId, type, sourceId, now, isWhisper = false }) {
  if (isWhisper) return no("WHISPER");

  const [[member]] = await conn.query(
    `SELECT m.role, ${HAS_PAIR}, p.start_at AS startAt, p.end_at AS endAt, p.revealed_at AS revealedAt
       FROM pool_members m JOIN pools p ON p.id = m.pool_id
      WHERE m.id = ? AND m.pool_id = ? AND m.status = 'ACTIVE'`,
    [memberId, poolId],
  );
  if (!member) return no("NOT_MEMBER");

  const dayKey = rules.bangkokDayKey(now); // เพดานต่อวันนับตามวันของไทย
  const [[today]] = await conn.query(
    "SELECT COUNT(*) AS n FROM karma_events WHERE member_id = ? AND type = ? AND day_key = ?",
    [memberId, type, dayKey],
  );
  const phase = rules.poolPhase(member, now);
  const verdict = rules.canEarn({ type, countedToday: today.n, phase, role: rules.effectiveRole(member, phase) });
  if (!verdict.ok) return no(verdict.reason);

  const [existing] = await conn.query(
    "SELECT id FROM karma_events WHERE member_id = ? AND type = ? AND source_id = ?",
    [memberId, type, sourceId],
  );
  if (existing.length > 0) return no("DUPLICATE");

  // ON DUPLICATE KEY: ถ้ามีคนบันทึกตัดหน้าพอดี ก็ไม่ทำอะไร (ไม่ให้ทั้ง transaction ล้ม)
  await conn.query(
    `INSERT INTO karma_events (pool_id, member_id, type, points, source_id, day_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE id = id`,
    [poolId, memberId, type, verdict.points, sourceId, dayKey, now],
  );
  return { awarded: true, points: verdict.points };
}

// คะแนนรวม = ผลรวมแต้มทุกเหตุการณ์ (ไม่เก็บยอดซ้ำไว้ที่อื่น จึงไม่มีทางไม่ตรงกัน)
async function scoreOf(memberId) {
  const [[row]] = await db.query("SELECT COALESCE(SUM(points), 0) AS total FROM karma_events WHERE member_id = ?", [
    memberId,
  ]);
  return row.total;
}

// ============================================================
// คะแนนของฉัน + กระดานอันดับ
// ============================================================
router.get("/pools/:poolId/karma/me", requireLogin, requireMember, async (req, res) => {
  const { member } = req;
  const rights = rules.rightsOf(member);
  const now = new Date();
  const total = await scoreOf(member.id);
  const [used] = await db.query(
    "SELECT type, COUNT(*) AS n FROM karma_events WHERE member_id = ? AND day_key = ? GROUP BY type",
    [member.id, rules.bangkokDayKey(now)],
  );
  const [recent] = await db.query(
    // เรียงตามเวลาที่เกิด (ข้อมูลตัวอย่างบันทึกย้อนหลัง id จึงไม่เรียงตามเวลา)
    `SELECT id, type, points, created_at AS createdAt FROM karma_events
      WHERE member_id = ? ORDER BY created_at DESC, id DESC LIMIT 20`,
    [member.id],
  );

  // วันนี้ใช้เพดานไปเท่าไร · แสดงเฉพาะชนิดที่บทบาทนี้ได้แต้มได้ (ถามกฎเดียวกับตอนให้แต้ม)
  const today = {};
  for (const type of rules.KARMA_TYPES) {
    const rule = rules.canEarn({ type, countedToday: 0, phase: "RUNNING", role: rights });
    if (!rule.ok) continue;
    today[type] = {
      used: used.find((row) => row.type === type)?.n ?? 0,
      cap: rules.KARMA_RULES[type].dailyCap,
      points: rule.points,
    };
  }
  res.json({ total, today, recent });
});

router.get("/pools/:poolId/leaderboard", requireLogin, requireMember, async (req, res) => {
  const { member, pool } = req;
  // ตัดสินสิทธิ์ก่อน query: คนที่ไม่มีสิทธิ์ ตัวเลขไม่ถูกดึงออกจากฐานข้อมูลเลย
  if (!rules.canSeeLeaderboard(member, rules.isRevealed(pool, new Date()))) {
    throw apiError(403, "LEADERBOARD_HIDDEN", "น้องเทคดูกระดานอันดับได้หลังวันเฉลย");
  }

  // พี่ที่ยังไม่มีแต้มติดตารางด้วย (LEFT JOIN → 0)
  const [seniors] = await db.query(
    `SELECT m.id, m.id AS memberId, u.real_name AS realName, u.nickname, u.photo_key AS photoKey, u.photo_url AS photoUrl,
            COALESCE(SUM(k.points), 0) AS score
       FROM pool_members m
       JOIN users u ON u.id = m.user_id
       LEFT JOIN karma_events k ON k.member_id = m.id
      WHERE m.pool_id = ? AND m.role = 'SENIOR' AND m.status = 'ACTIVE'
      GROUP BY m.id, u.real_name, u.nickname, u.photo_key, u.photo_url`,
    [pool.id],
  );
  const ranked = rules.rankByScore(seniors);
  const mine = ranked.find((row) => row.id === member.id); // อันดับของฉันคิดจากพี่ทุกคน ไม่ใช่แค่ 10 แถว

  res.json({
    top: ranked.slice(0, 10).map((row) => ({
      rank: row.rank,
      score: row.score,
      member: { ...rules.person(row), isMe: row.id === member.id },
    })),
    me: mine ? { rank: mine.rank, score: mine.score } : null,
  });
});

// ============================================================
// คำใบ้ (พี่เขียน · น้องปลดด้วยคะแนนของตัวเอง)
// ============================================================
const HINT_LEVELS = [1, 2];
const pairingNotFound = () => apiError(404, "PAIRING_NOT_FOUND", "ไม่พบคู่นี้");

async function findHints(pairingIds) {
  if (pairingIds.length === 0) return [];
  const [rows] = await db.query(
    "SELECT pairing_id AS pairingId, level, body, image_url AS imageUrl FROM hints WHERE pairing_id IN (?)",
    [pairingIds],
  );
  return rows;
}
const hintAt = (hints, pairingId, level) => hints.find((h) => h.pairingId === pairingId && h.level === level) ?? null;

router.get("/pools/:poolId/hints", requireLogin, requireMember, async (req, res) => {
  const { member, pool } = req;
  const revealed = rules.isRevealed(pool, new Date());

  if (rules.rightsOf(member) === "JUNIOR") {
    const score = await scoreOf(member.id);
    const [[pairing]] = await db.query("SELECT id FROM pairings WHERE active_junior_id = ?", [member.id]);
    if (!pairing) return res.json({ role: "JUNIOR", score, hints: [] });
    const hints = await findHints([pairing.id]);
    // ไม่มีอะไรในคำตอบที่บอกตัวพี่ (ไม่มีแม้แต่เลขคู่)
    return res.json({
      role: "JUNIOR",
      score,
      hints: HINT_LEVELS.map((level) => rules.juniorHintView(level, hintAt(hints, pairing.id, level), score, revealed)),
    });
  }

  if (rules.rightsOf(member) !== "SENIOR") throw apiError(403, "NO_HINTS_FOR_OBSERVER", "ผู้ชมไม่มีคำใบ้");
  const [pairings] = await db.query(
    `SELECT id, junior_id AS juniorId FROM pairings
      WHERE pool_id = ? AND senior_id = ? AND active_junior_id IS NOT NULL ORDER BY id`,
    [pool.id, member.id],
  );
  const hints = await findHints(pairings.map((p) => p.id));
  const people = await findPeople(pairings.map((p) => p.juniorId));
  const juniors = [];
  for (const pairing of pairings) {
    const score = await scoreOf(pairing.juniorId);
    juniors.push({
      pairingId: pairing.id,
      junior: rules.person(people.get(pairing.juniorId)),
      score,
      hints: HINT_LEVELS.map((level) => rules.seniorHintView(level, hintAt(hints, pairing.id, level), score, revealed)),
    });
  }
  res.json({ role: "SENIOR", juniors });
});

// PUT /api/pairings/:pairingId/hints/:level — พี่ของคู่นั้นเขียน/แก้ (ก่อนวันเฉลย · ก่อนเริ่มกิจกรรมก็ได้)
router.put("/pairings/:pairingId/hints/:level", requireLogin, async (req, res) => {
  const pairingId = parseId(req.params.pairingId);
  const level = HINT_LEVELS.find((n) => String(n) === req.params.level);
  if (!level) throw apiError(404, "HINT_LEVEL_NOT_FOUND", "ไม่พบคำใบ้ระดับนี้");
  const input = checkInput(readJson(req));
  // ข้อความว่าง = ไม่มีข้อความ (หน้าเว็บส่ง body: "" มาตอนคำใบ้มีแต่รูป)
  const body =
    input.text("body", { max: 500, maxMessage: "คำใบ้ยาวเกิน 500 ตัวอักษร", optional: true, nullable: true }) || null;
  const sentImage = input.text("imageUrl", { max: 500, optional: true, nullable: true }) ?? null;
  if (body === null && sentImage === null) input.bad("body", "กรุณาเขียนคำใบ้หรือแนบรูป");
  input.done();

  const [[pairing]] = await db.query(
    "SELECT pool_id AS poolId, senior_id AS seniorId, active_junior_id AS activeJuniorId FROM pairings WHERE id = ?",
    [pairingId],
  );
  const membership = pairing ? await findMembership(req.user.id, pairing.poolId) : null;
  // คนที่ไม่ใช่พี่ของคู่ = 404 (เลขคู่เป็นความลับก่อนวันเฉลย)
  if (!membership || membership.member.id !== pairing.seniorId) throw pairingNotFound();
  const now = new Date();
  if (rules.isRevealed(membership.pool, now)) throw apiError(409, "POOL_REVEALED", "เฉลยแล้ว แก้คำใบ้ไม่ได้");
  if (pairing.activeJuniorId === null) throw apiError(409, "PAIRING_ENDED", "คู่นี้จบไปแล้ว");

  // ตรวจรูปหลังรู้แล้วว่าเป็นพี่ของคู่นี้ · มีอยู่แล้ว = แทนทั้งอัน (ไม่ส่ง imageUrl = ไม่มีรูปแล้ว)
  const imageUrl = sentImage === null ? null : await claimUpload(db, req.user.id, sentImage);
  await db.query(
    `INSERT INTO hints (pairing_id, level, body, image_url, updated_at) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE body = ?, image_url = ?, updated_at = ?`,
    [pairingId, level, body, imageUrl, now, body, imageUrl, now],
  );
  res.json({ hint: { pairingId, level, body, imageUrl, updatedAt: now.toISOString() } });
});

// ============================================================
// ทายพี่เทค (น้องเท่านั้น · 1 คำตอบ เปลี่ยนได้จนกว่าจะเฉลย)
// ============================================================
// role = บทบาทที่จะเช็ก: ดูคำตอบเก่าของตัวเองใช้บทบาท (ประวัติยังดูได้) · ทาย/แก้คำตอบใช้สิทธิ์จริง
function assertJunior(role) {
  if (role !== "JUNIOR") throw apiError(403, "JUNIOR_ONLY", "เฉพาะน้องเทคเท่านั้นที่ทายพี่เทคได้");
}

async function findGuess(juniorId) {
  const [[row]] = await db.query(
    "SELECT guessed_senior_id AS seniorId, updated_at AS updatedAt FROM guesses WHERE junior_id = ?",
    [juniorId],
  );
  if (!row) return null;
  const people = await findPeople([row.seniorId]);
  return { seniorId: row.seniorId, senior: rules.person(people.get(row.seniorId)), updatedAt: row.updatedAt.toISOString() };
}

// คู่ที่ "ใช้งานอยู่ ณ วันเฉลย": ยังไม่จบ หรือจบทีหลังวันเฉลย (มีคนออกจากบ้านหลังเฉลย)
// ผลเฉลยจึงไม่เปลี่ยนย้อนหลัง · ใช้กับตาราง pairings ที่ตั้งชื่อย่อว่า pr
const ACTIVE_AT_REVEAL = "(pr.active_junior_id IS NOT NULL OR pr.ended_at >= ?)";

router.get("/pools/:poolId/guess", requireLogin, requireMember, async (req, res) => {
  assertJunior(req.member.role);
  const guess = await findGuess(req.member.id);
  // ถูก/ผิดมีในคำตอบเฉพาะหลังวันเฉลย
  if (!rules.isRevealed(req.pool, new Date())) return res.json({ guess });

  const [[pairing]] = await db.query(
    `SELECT pr.senior_id AS seniorId FROM pairings pr WHERE pr.junior_id = ? AND ${ACTIVE_AT_REVEAL}`,
    [req.member.id, rules.revealTime(req.pool)],
  );
  res.json({ guess, correct: guess && pairing ? guess.seniorId === pairing.seniorId : null });
});

router.put("/pools/:poolId/guess", requireLogin, requireMember, async (req, res) => {
  const input = checkInput(readJson(req));
  const seniorId = input.id("seniorId");
  input.done();
  assertJunior(rules.rightsOf(req.member));
  const now = new Date();
  if (rules.isRevealed(req.pool, now)) throw apiError(409, "POOL_REVEALED", "เฉลยแล้ว เปลี่ยนคำทายไม่ได้");

  const [[target]] = await db.query(
    `SELECT m.role, ${HAS_PAIR} FROM pool_members m WHERE m.id = ? AND m.pool_id = ? AND m.status = 'ACTIVE'`,
    [seniorId, req.pool.id],
  );
  if (!target) throw apiError(404, "MEMBER_NOT_FOUND", "ไม่พบสมาชิกคนนี้ในบ้าน");
  // พี่ที่ไม่มีคู่หลังเริ่ม = ผู้สังเกตการณ์ ไม่เป็นเป้าให้ทาย
  if (rules.effectiveRole(target, rules.poolPhase(req.pool, now)) !== "SENIOR") throw apiError(400, "NOT_A_SENIOR", "ต้องเลือกคนที่เป็นพี่เทค");

  await db.query(
    `INSERT INTO guesses (junior_id, guessed_senior_id, updated_at) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE guessed_senior_id = ?, updated_at = ?`,
    [req.member.id, seniorId, now, seniorId, now],
  );
  res.json({ guess: await findGuess(req.member.id) });
});

// ============================================================
// เฉลย / ยกเลิกเฉลย / ผลเฉลย
// ============================================================
const alreadyRevealed = () => apiError(409, "ALREADY_REVEALED", "บ้านนี้เฉลยไปแล้ว");
const notRevealed = () => apiError(409, "NOT_REVEALED", "บ้านนี้ยังไม่เฉลย");
const UNREVEAL_ERRORS = {
  NOT_REVEALED: notRevealed,
  END_REQUIRED: () => apiError(400, "END_REQUIRED", "เลยเวลาสิ้นสุดแล้ว ต้องตั้งเวลาสิ้นสุดใหม่ในอนาคตด้วย"),
  END_IN_PAST: () => apiError(400, "END_IN_PAST", "เวลาสิ้นสุดต้องอยู่ในอนาคต"),
  BAD_RANGE: () => apiError(400, "BAD_DATES", "เวลาเริ่มต้องอยู่ก่อนเวลาสิ้นสุด"),
};

// ผู้ดูแลกดเฉลยก่อนเวลา: ตั้ง revealed_at อย่างเดียว
// ที่เหลือ (สิทธิ์สวมรอยหมด อวตารเปิด คำใบ้ปลด) คิดตอนอ่านจาก rules.isRevealed ไม่ต้องไล่แก้ข้อมูล
router.post("/pools/:poolId/reveal", requireLogin, requireAdmin, async (req, res) => {
  const input = checkInput(readJson(req));
  const confirmName = input.text("confirmName", { min: 1, minMessage: "พิมพ์ชื่อบ้านเพื่อยืนยัน", max: 100 });
  input.done();
  const now = new Date();
  if (rules.isRevealed(req.pool, now)) throw alreadyRevealed();
  if (confirmName !== req.pool.name) throw apiError(400, "CONFIRM_NAME_MISMATCH", "ชื่อบ้านที่พิมพ์ไม่ตรง");

  // เงื่อนไข revealed_at IS NULL: กดพร้อมกันสองครั้ง สำเร็จได้ครั้งเดียว
  const [updated] = await db.query("UPDATE pools SET revealed_at = ? WHERE id = ? AND revealed_at IS NULL", [
    now,
    req.pool.id,
  ]);
  if (updated.affectedRows !== 1) throw alreadyRevealed();
  res.json({ pool: rules.poolView({ ...req.pool, revealedAt: now }, now) });
});

// ยกเลิกเฉลย { endAt? } — body ว่างได้ · ถ้าเลยวันจบเดิมแล้วต้องส่ง endAt ใหม่
// คำทาย คำใบ้ คะแนน ข้อความ คงเดิม · สิทธิ์สวมรอยที่ค้างอยู่ถูกปิดจริง
router.post("/pools/:poolId/unreveal", requireLogin, requireAdmin, async (req, res) => {
  const hasBody = typeof req.body === "string" && req.body.trim() !== "";
  const input = checkInput(hasBody ? readJson(req) : {});
  input.onlyKeys("endAt");
  const endAt = input.isoDate("endAt", "endAt ต้องเป็นเวลา ISO", { optional: true });
  input.done();

  const { pool } = req;
  const now = new Date();
  const check = rules.checkUnreveal(pool, endAt, now);
  if (!check.ok) throw UNREVEAL_ERRORS[check.reason]();
  const revealedAt = rules.revealTime(pool); // เวลาที่เฉลยจริง (กดปุ่ม หรือวันจบเดิม)

  await withTransaction(async (conn) => {
    // แก้เฉพาะเมื่อบ้านยังเหมือนตอนที่อ่านมา (<=> คือ "เท่ากัน" ที่เทียบ NULL ได้)
    const [updated] = await conn.query(
      "UPDATE pools SET revealed_at = NULL, end_at = ? WHERE id = ? AND end_at = ? AND revealed_at <=> ?",
      [check.endAt ?? pool.endAt, pool.id, pool.endAt, pool.revealedAt],
    );
    if (updated.affectedRows !== 1) throw notRevealed();

    const [open] = await conn.query(
      `SELECT id, status, requested_at AS requestedAt, expires_at AS expiresAt FROM impersonation_grants
        WHERE pool_id = ? AND status IN ('PENDING', 'ACTIVE') FOR UPDATE`,
      [pool.id],
    );
    for (const grant of open) {
      const { endReason, endedAt } = rules.closeGrantOnUnreveal(grant, revealedAt);
      await conn.query(
        `UPDATE impersonation_grants SET status = 'ENDED', end_reason = ?, ended_at = ?, active_pairing_id = NULL
          WHERE id = ?`,
        [endReason, endedAt, grant.id],
      );
    }
  });
  const updatedPool = { ...pool, revealedAt: null, endAt: check.endAt ?? pool.endAt };
  res.json({ pool: rules.poolView(updatedPool, now) });
});

// คู่ที่ยังใช้งาน ณ วันเฉลย + คำทายของน้อง
async function findRevealedPairs(poolId, revealedAt) {
  const [rows] = await db.query(
    `SELECT pr.id, pr.senior_id AS seniorId, pr.junior_id AS juniorId, g.guessed_senior_id AS guessedId
       FROM pairings pr LEFT JOIN guesses g ON g.junior_id = pr.junior_id
      WHERE pr.pool_id = ? AND ${ACTIVE_AT_REVEAL}
      ORDER BY pr.id`,
    [poolId, revealedAt],
  );
  const people = await findPeople(rows.flatMap((row) => [row.seniorId, row.juniorId, row.guessedId]));
  return rows.map((row) => ({
    pairingId: row.id,
    senior: revealedSenior(people.get(row.seniorId)),
    junior: rules.person(people.get(row.juniorId)),
    guess: row.guessedId
      ? { guessed: rules.person(people.get(row.guessedId)), correct: row.guessedId === row.seniorId }
      : null,
  }));
}

// พี่ในหน้าผลเฉลย = ตัวจริง + อวตารที่ใช้
const revealedSenior = (row) => ({ ...rules.person(row), ...rules.avatarOf(row) });

// ใครสวมรอยห้องไหน กี่ข้อความ (รวมทุกครั้งของคนเดิมในห้องเดิม รวมคู่ที่จบไปแล้ว) ไม่มีเนื้อความ
async function findImpersonations(poolId) {
  const [rows] = await db.query(
    `SELECT g.pairing_id AS pairingId, g.impersonator_id AS impersonatorId, pr.senior_id AS seniorId,
            pr.junior_id AS juniorId, r.id AS roomId, COUNT(msg.id) AS messageCount
       FROM messages msg
       JOIN impersonation_grants g ON g.id = msg.grant_id
       JOIN pairings pr ON pr.id = g.pairing_id
       JOIN chat_rooms r ON r.id = msg.room_id
      WHERE r.pool_id = ?
      GROUP BY g.pairing_id, g.impersonator_id, pr.senior_id, pr.junior_id, r.id
      ORDER BY MIN(g.id)`,
    [poolId],
  );
  const people = await findPeople(rows.flatMap((row) => [row.impersonatorId, row.seniorId, row.juniorId]));
  return rows.map((row) => ({
    roomId: row.roomId,
    impersonator: rules.person(people.get(row.impersonatorId)),
    owner: revealedSenior(people.get(row.seniorId)),
    junior: rules.person(people.get(row.juniorId)),
    messageCount: row.messageCount,
  }));
}

// ผลเฉลย — สมาชิกทุกคน หลังเฉลยเท่านั้น (ก่อนเฉลยไม่ query อะไรเลย)
router.get("/pools/:poolId/reveal", requireLogin, requireMember, async (req, res) => {
  const { pool } = req;
  if (!rules.isRevealed(pool, new Date())) throw apiError(409, "NOT_REVEALED", "ยังไม่ถึงวันเฉลย");
  res.json({
    revealedAt: rules.revealTime(pool).toISOString(),
    pairs: await findRevealedPairs(pool.id, rules.revealTime(pool)),
    impersonations: await findImpersonations(pool.id),
  });
});

module.exports = router;
module.exports.awardKarma = awardKarma;
module.exports.scoreOf = scoreOf;
