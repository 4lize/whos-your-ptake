// ปลอมตัว/สวมรอย: พี่ขอคุยแทนในห้องคู่ของพี่อีกคน → พี่เจ้าของอนุญาต → ใช้ได้ 24 ชม.
// สถานะ: PENDING → ACTIVE → ENDED  (หรือ DECLINED)
// ไม่มีงานเบื้องหลังคอยปิดสิทธิ์: "หมดเวลาหรือยัง" คิดตอนอ่านทุกครั้ง (rules.js หัวข้อ 3)
const express = require("express");
const { pool: db, withTransaction } = require("../db");
const { apiError, parseId, readJson, checkInput, findMembership, requireLogin, requireMember } = require("../guards");
const rules = require("../rules");

const router = express.Router();

const grantNotFound = () => apiError(404, "GRANT_NOT_FOUND", "ไม่พบคำขอสวมรอยนี้");
const notPending = () => apiError(409, "GRANT_NOT_PENDING", "คำขอนี้ตอบไม่ได้แล้ว");
const grantEnded = () => apiError(409, "GRANT_ENDED", "สิทธิ์นี้จบไปแล้ว");

function assertSenior(member, message) {
  if (member.role !== "SENIOR") throw apiError(403, "SENIOR_ONLY", message);
}

function assertRunning(pool, now) {
  if (rules.poolPhase(pool, now) !== "RUNNING") {
    throw apiError(409, "NOT_RUNNING", "สวมรอยได้เฉพาะช่วงกิจกรรมกำลังดำเนินอยู่");
  }
}

// โปรไฟล์ของสมาชิกตาม id (รวมคนที่ออกจากบ้านแล้ว เพราะประวัติยังอ้างถึง) → Map
async function findPeople(memberIds) {
  if (memberIds.length === 0) return new Map();
  const [rows] = await db.query(
    `SELECT m.id AS memberId, m.role, m.status, m.avatar_name AS avatarName, m.avatar_key AS avatarKey,
            u.real_name AS realName, u.nickname, u.photo_key AS photoKey
       FROM pool_members m JOIN users u ON u.id = m.user_id
      WHERE m.id IN (?)`,
    [memberIds],
  );
  return new Map(rows.map((row) => [row.memberId, row]));
}

// สิทธิ์ที่ยังใช้ได้ของคู่เหล่านี้ (ห้องแชทใช้ถามว่าใครกำลังสวมรอยอยู่)
async function findLiveGrants(pairingIds, now) {
  if (pairingIds.length === 0) return [];
  const [grants] = await db.query(
    `SELECT id, pairing_id AS pairingId, impersonator_id AS impersonatorId, status, expires_at AS expiresAt
       FROM impersonation_grants
      WHERE pairing_id IN (?) AND status = 'ACTIVE' AND expires_at > ?`,
    [pairingIds, now],
  );
  const people = await findPeople(grants.map((g) => g.impersonatorId));
  return grants.map((g) => ({ ...g, impersonator: people.get(g.impersonatorId) }));
}

// คำขอ/สิทธิ์ + ข้อมูลคู่ + คน 3 คน (พี่เจ้าของ น้อง คนสวมรอย) · where เขียนในโค้ดเรา ค่าจริงส่งผ่าน ?
async function findGrants(where, params) {
  const [rows] = await db.query(
    `SELECT g.id, g.pool_id AS poolId, g.pairing_id AS pairingId, g.impersonator_id AS impersonatorId,
            g.status, g.end_reason AS endReason, g.requested_at AS requestedAt, g.accepted_at AS acceptedAt,
            g.expires_at AS expiresAt, g.ended_at AS endedAt,
            pr.senior_id AS seniorId, pr.junior_id AS juniorId, pr.active_junior_id AS activeJuniorId,
            r.id AS roomId
       FROM impersonation_grants g
       JOIN pairings pr ON pr.id = g.pairing_id
       LEFT JOIN chat_rooms r ON r.pairing_id = pr.id
      WHERE ${where}
      ORDER BY g.id DESC`,
    params,
  );
  const people = await findPeople(rows.flatMap((g) => [g.seniorId, g.juniorId, g.impersonatorId]));
  return rows.map((g) => ({
    ...g,
    senior: people.get(g.seniorId),
    junior: people.get(g.juniorId),
    impersonator: people.get(g.impersonatorId),
  }));
}

async function grantViewById(grantId, viewerId, pool, now) {
  const [grant] = await findGrants("g.id = ?", [grantId]);
  if (!grant) throw grantNotFound();
  return rules.grantView(grant, viewerId, pool, now);
}

// ปิดคำขอ/สิทธิ์ · คืนจำนวนแถวที่ปิดได้ (0 = จบไปก่อนแล้ว)
async function endRow(conn, grantId, reason, now) {
  const [result] = await conn.query(
    `UPDATE impersonation_grants
        SET status = 'ENDED', end_reason = ?, ended_at = ?, active_pairing_id = NULL
      WHERE id = ? AND status IN ('PENDING', 'ACTIVE')`,
    [reason, now, grantId],
  );
  return result.affectedRows;
}

// ด่านของ /grants/:grantId · คนที่ไม่เกี่ยว (รวมคนนอกบ้าน) = 404 เหมือนไม่มี
async function requireGrant(req, res, next) {
  const [grant] = await findGrants("g.id = ?", [parseId(req.params.grantId, "grant")]);
  const membership = grant ? await findMembership(req.user.id, grant.poolId) : null;
  if (!membership) throw grantNotFound();
  const isGranter = grant.seniorId === membership.member.id;
  if (!isGranter && grant.impersonatorId !== membership.member.id) throw grantNotFound();
  Object.assign(req, { grant, isGranter, member: membership.member, pool: membership.pool });
  next();
}

// เฉพาะพี่เจ้าของคู่ และคำขอต้องยังรอคำตอบ
function assertCanAnswer(req, now) {
  if (!req.isGranter) throw apiError(403, "GRANTER_ONLY", "เฉพาะพี่เจ้าของคู่ที่ตอบคำขอได้");
  if (rules.grantComputedStatus(req.grant, req.pool, now) !== "PENDING") throw notPending();
}

// ---------- รายการ + ขอสวมรอย ----------

// GET /api/pools/:poolId/grants?as=granter|impersonator
router.get("/pools/:poolId/grants", requireLogin, requireMember, async (req, res) => {
  const query = checkInput(req.query);
  const as = query.oneOf("as", ["granter", "impersonator"], { optional: true });
  query.done();
  assertSenior(req.member, "เฉพาะพี่เทค");

  const me = req.member.id;
  const mine = { granter: "pr.senior_id = ?", impersonator: "g.impersonator_id = ?" };
  const where = as ? mine[as] : `(${mine.granter} OR ${mine.impersonator})`;
  const grants = await findGrants(`g.pool_id = ? AND ${where}`, [req.pool.id, ...(as ? [me] : [me, me])]);

  const now = new Date();
  res.json({ grants: grants.map((g) => rules.grantView(g, me, req.pool, now)) });
});

// POST /api/pools/:poolId/grants { pairingId }
router.post("/pools/:poolId/grants", requireLogin, requireMember, async (req, res) => {
  const input = checkInput(readJson(req));
  const pairingId = input.id("pairingId");
  input.done();
  const now = new Date();
  assertSenior(req.member, "เฉพาะพี่เทคที่ขอสวมรอยได้");
  assertRunning(req.pool, now);

  const grantId = await withTransaction(async (conn) => {
    // FOR UPDATE ล็อกแถวคู่: กดขอพร้อมกันสองครั้งจะเข้าคิว ไม่เกิดคำขอซ้ำ
    const [[pairing]] = await conn.query(
      `SELECT senior_id AS seniorId FROM pairings
        WHERE id = ? AND pool_id = ? AND active_junior_id IS NOT NULL FOR UPDATE`,
      [pairingId, req.pool.id],
    );
    if (!pairing) throw apiError(404, "PAIRING_NOT_FOUND", "ไม่พบคู่นี้");
    if (pairing.seniorId === req.member.id) throw apiError(400, "OWN_PAIRING", "สวมรอยคู่ของตัวเองไม่ได้");

    const [open] = await conn.query(
      `SELECT id, status, requested_at AS requestedAt, expires_at AS expiresAt FROM impersonation_grants
        WHERE pairing_id = ? AND impersonator_id = ? AND status IN ('PENDING', 'ACTIVE')`,
      [pairingId, req.member.id],
    );
    for (const old of open) {
      if (rules.isGrantActive(old, req.pool, now)) {
        throw apiError(409, "GRANT_ALREADY_ACTIVE", "คุณกำลังสวมรอยคู่นี้อยู่แล้ว");
      }
      if (old.status === "PENDING" && !rules.isPendingExpired(old, now)) {
        throw apiError(409, "GRANT_ALREADY_PENDING", "ส่งคำขอไปแล้ว รอพี่เจ้าของตอบ");
      }
      await endRow(conn, old.id, "EXPIRED", now); // เก็บกวาดของเก่าที่หมดอายุแล้ว
    }
    const [created] = await conn.query(
      "INSERT INTO impersonation_grants (pool_id, pairing_id, impersonator_id, requested_at) VALUES (?, ?, ?, ?)",
      [req.pool.id, pairingId, req.member.id, now],
    );
    return created.insertId;
  });
  res.status(201).json({ grant: await grantViewById(grantId, req.member.id, req.pool, now) });
});

// ---------- ตอบ / จบ ----------

// อนุญาต → ใช้ได้ 24 ชม. · น้องหนึ่งคนมีคนสวมรอยได้ทีละคน
router.post("/grants/:grantId/accept", requireLogin, requireGrant, async (req, res) => {
  const { grant, pool } = req;
  const now = new Date();
  assertCanAnswer(req, now);
  assertRunning(pool, now);
  if (grant.activeJuniorId === null) throw apiError(409, "PAIRING_ENDED", "คู่นี้จบไปแล้ว");
  if (grant.impersonator.status !== "ACTIVE" || grant.impersonator.role !== "SENIOR") {
    throw apiError(409, "IMPERSONATOR_UNAVAILABLE", "คนขอไม่ได้เป็นพี่เทคในบ้านนี้แล้ว");
  }

  try {
    await withTransaction(async (conn) => {
      // สิทธิ์เก่าที่หมดเวลาแล้วยังถือ "ช่อง" ของคู่นี้อยู่ → ปล่อยช่องก่อน
      await conn.query(
        `UPDATE impersonation_grants
            SET status = 'ENDED', end_reason = 'EXPIRED', ended_at = ?, active_pairing_id = NULL
          WHERE active_pairing_id = ? AND expires_at <= ?`,
        [now, grant.pairingId, now],
      );
      // active_pairing_id เป็น UNIQUE: ถ้ามีคนถือช่องอยู่ ฐานข้อมูลจะปฏิเสธเอง (กันกดพร้อมกันได้ชัวร์)
      const [updated] = await conn.query(
        `UPDATE impersonation_grants
            SET status = 'ACTIVE', responded_at = ?, accepted_at = ?, expires_at = ?, active_pairing_id = ?
          WHERE id = ? AND status = 'PENDING'`,
        [now, now, rules.grantExpiresAt(now), grant.pairingId, grant.id],
      );
      if (updated.affectedRows !== 1) throw notPending();
    });
  } catch (error) {
    if (!["ER_DUP_ENTRY", "ER_LOCK_DEADLOCK"].includes(error.code)) throw error;
    throw apiError(409, "IMPERSONATOR_ALREADY_ACTIVE", "น้องคนนี้มีคนสวมรอยอยู่แล้ว");
  }
  res.json({ grant: await grantViewById(grant.id, req.member.id, pool, now) });
});

router.post("/grants/:grantId/decline", requireLogin, requireGrant, async (req, res) => {
  const now = new Date();
  assertCanAnswer(req, now);
  const [updated] = await db.query(
    "UPDATE impersonation_grants SET status = 'DECLINED', responded_at = ? WHERE id = ? AND status = 'PENDING'",
    [now, req.grant.id],
  );
  if (updated.affectedRows !== 1) throw notPending();
  res.json({ grant: await grantViewById(req.grant.id, req.member.id, req.pool, now) });
});

// จบสิทธิ์/ถอนคำขอ มีผลทันที: พี่เจ้าของกด = REVOKED · คนสวมรอยกด = STOPPED
router.post("/grants/:grantId/end", requireLogin, requireGrant, async (req, res) => {
  const now = new Date();
  const status = rules.grantComputedStatus(req.grant, req.pool, now);
  if (status !== "PENDING" && status !== "ACTIVE") throw grantEnded();
  if ((await endRow(db, req.grant.id, req.isGranter ? "REVOKED" : "STOPPED", now)) !== 1) throw grantEnded();
  res.json({ grant: await grantViewById(req.grant.id, req.member.id, req.pool, now) });
});

module.exports = router;
module.exports.findLiveGrants = findLiveGrants;
