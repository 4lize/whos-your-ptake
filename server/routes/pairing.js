// จับคู่พี่-น้อง: ตารางคู่ / จับมือ / สุ่ม / ยกเลิก
const express = require("express");
const { pool: db, withTransaction } = require("../db");
const { apiError, parseId, readJson, checkInput, HAS_PAIR, requireLogin, requireMember, requireAdmin } = require("../guards");
const rules = require("../rules");

const router = express.Router();

// สมาชิกที่ยังอยู่ในบ้าน + โปรไฟล์จริง · where = เงื่อนไขที่เขียนในโค้ดเรา (ค่าจริงส่งผ่าน ? เสมอ)
async function findMembers(conn, where, params, { includeLeft = false } = {}) {
  const [rows] = await conn.query(
    `SELECT m.id, m.id AS memberId, m.role, m.base_role AS baseRole, ${HAS_PAIR}, m.is_admin AS isAdmin,
            m.avatar_name AS avatarName,
            m.avatar_key AS avatarKey, m.avatar_url AS avatarUrl, u.real_name AS realName, u.nickname, u.photo_key AS photoKey, u.photo_url AS photoUrl,
            u.contact1, u.contact2, m.status
       FROM pool_members m JOIN users u ON u.id = m.user_id
      WHERE ${includeLeft ? "" : "m.status = 'ACTIVE' AND "}${where}
      ORDER BY m.id`,
    params,
  );
  return rows;
}

// ล็อกแถวบ้าน: จับคู่ สุ่ม ยกเลิก ย้ายกล่อง ออก เตะ เข้าคิวกันทีละคำสั่งต่อบ้าน
// (ไม่งั้นผู้ดูแลจับคู่ให้คนที่กำลังย้ายไปผู้สังเกตการณ์หรือกำลังออก ได้พร้อมกัน) · ต้องเป็นคำสั่งแรกของ transaction
const lockPool = (conn, poolId) => conn.query("SELECT id FROM pools WHERE id = ? FOR UPDATE", [poolId]);

// คู่ใหม่ = แถวคู่ + ห้องแชทของคู่ + สมาชิกห้อง 2 คน (ต้องอยู่ใน transaction)
async function createPairing(conn, poolId, seniorId, juniorId) {
  const [pairing] = await conn.query(
    "INSERT INTO pairings (pool_id, senior_id, junior_id, active_junior_id) VALUES (?, ?, ?, ?)",
    [poolId, seniorId, juniorId, juniorId], // active_junior_id เป็น UNIQUE: น้องมีคู่ได้คู่เดียว
  );
  const [room] = await conn.query("INSERT INTO chat_rooms (pool_id, type, pairing_id) VALUES (?, 'PAIR', ?)", [
    poolId,
    pairing.insertId,
  ]);
  await conn.query("INSERT INTO chat_room_members (room_id, member_id) VALUES (?, ?), (?, ?)", [
    room.insertId,
    seniorId,
    room.insertId,
    juniorId,
  ]);
  return pairing.insertId;
}

// ลบคู่ที่ "ยังไม่เคยคุยกัน" พร้อมของที่ผูกอยู่ · ลบลูกก่อนแม่เอง ไม่พึ่ง cascade
// ตั้งใจไม่มีคำสั่งลบข้อความ: ถ้ามีข้อความหลงเหลือ ฐานข้อมูล (FOREIGN KEY) จะไม่ยอมให้ลบห้อง ประวัติจึงไม่มีทางหายเงียบๆ
async function deletePairing(conn, pairingId) {
  const rooms = "(SELECT id FROM chat_rooms WHERE pairing_id = ?)";
  await conn.query(`DELETE FROM chat_room_members WHERE room_id IN ${rooms}`, [pairingId]);
  await conn.query("DELETE FROM chat_rooms WHERE pairing_id = ?", [pairingId]);
  await conn.query("DELETE FROM hints WHERE pairing_id = ?", [pairingId]);
  await conn.query("DELETE FROM impersonation_grants WHERE pairing_id = ?", [pairingId]);
  await conn.query("DELETE FROM pairings WHERE id = ?", [pairingId]);
}

// ปิดคู่ (ทุกทางที่คู่จบต้องผ่านที่นี่): มีประวัติต้องเก็บ = ห้องอ่านได้อย่างเดียว สิทธิ์สวมรอยจบ · ไม่มี = ลบทิ้ง
async function closePairing(conn, pairingId, phase, now) {
  // ล็อกห้องก่อนนับข้อความ: การส่งข้อความก็ล็อกแถวเดียวกันนี้ จึงไม่มีข้อความแทรกเข้ามาระหว่าง "นับได้ 0" กับ "ลบ"
  await conn.query("SELECT id FROM chat_rooms WHERE pairing_id = ? FOR UPDATE", [pairingId]);
  const [chat] = await conn.query(
    "SELECT id FROM messages WHERE room_id IN (SELECT id FROM chat_rooms WHERE pairing_id = ?) LIMIT 1",
    [pairingId],
  );
  if (!rules.keepsPairHistory(phase, chat.length > 0)) return deletePairing(conn, pairingId);
  await conn.query("UPDATE pairings SET ended_at = ?, active_junior_id = NULL WHERE id = ?", [now, pairingId]);
  await conn.query("UPDATE chat_rooms SET closed_at = ? WHERE pairing_id = ?", [now, pairingId]);
  await conn.query(
    `UPDATE impersonation_grants SET status = 'ENDED', end_reason = 'PAIR_CHANGED', ended_at = ?, active_pairing_id = NULL
      WHERE pairing_id = ? AND status IN ('PENDING', 'ACTIVE')`,
    [now, pairingId],
  );
  if (phase === "UPCOMING") return; // ก่อนเริ่ม คนไม่มีคู่ยังมีสิทธิ์ตามบทบาท
  // พี่ของคู่นี้ไม่เหลือคู่แล้ว (หลังเริ่ม = เหลือสิทธิ์ผู้สังเกตการณ์) → สิทธิ์สวมรอยที่ "เขาเป็นคนสวม" จบด้วย
  // ไม่ปล่อยค้างไว้: พี่เจ้าของจะเห็นว่ายังใช้งานอยู่ และช่องสวมรอยของน้องคนนั้นจะไม่ว่าง
  await conn.query(
    `UPDATE impersonation_grants SET status = 'ENDED', end_reason = 'STOPPED', ended_at = ?, active_pairing_id = NULL
      WHERE status IN ('PENDING', 'ACTIVE')
        AND impersonator_id = (SELECT senior_id FROM pairings WHERE id = ?)
        AND NOT EXISTS (SELECT 1 FROM pairings pa
                         WHERE pa.senior_id = impersonation_grants.impersonator_id AND pa.active_junior_id IS NOT NULL)`,
    [now, pairingId],
  );
}

// คู่ที่ยังใช้งานของบ้าน
async function activePairs(conn, poolId) {
  const [rows] = await conn.query(
    `SELECT p.id, p.senior_id AS seniorId, p.junior_id AS juniorId, r.id AS roomId
       FROM pairings p LEFT JOIN chat_rooms r ON r.pairing_id = p.id
      WHERE p.pool_id = ? AND p.active_junior_id IS NOT NULL ORDER BY p.id`,
    [poolId],
  );
  return rows;
}

async function pairingTable(pool, viewer, now) {
  const revealed = rules.isRevealed(pool, now);
  const pairs = await activePairs(db, pool.id);
  const members = await findMembers(db, "m.pool_id = ?", [pool.id]);
  const byId = new Map(members.map((m) => [m.id, m]));
  const view = (m) => rules.memberView(m, viewer, revealed);
  const unpaired = (role, key) => {
    const paired = new Set(pairs.map((p) => p[key]));
    return members.filter((m) => m.role === role && !paired.has(m.id)).map(view);
  };
  return {
    pairings: pairs.map((p) => ({
      id: p.id,
      roomId: p.roomId,
      senior: view(byId.get(p.seniorId)),
      junior: view(byId.get(p.juniorId)),
    })),
    unpairedSeniors: unpaired("SENIOR", "seniorId"),
    unpairedJuniors: unpaired("JUNIOR", "juniorId"),
    observers: members.filter((m) => m.role === "OBSERVER").map(view), // แต่ละคนมี baseRole บอกบทบาทเดิม
  };
}

function assertCanChangePairs(pool, now) {
  if (rules.isRevealed(pool, now)) throw apiError(409, "POOL_REVEALED", "เฉลยแล้ว จับคู่ไม่ได้อีก");
}

router.get("/pools/:poolId/pairings", requireLogin, requireMember, async (req, res) => {
  const now = new Date();
  if (!rules.canSeePairingTable(req.member, rules.isRevealed(req.pool, now))) {
    throw apiError(403, "PAIRING_HIDDEN", "ดูตารางคู่ได้หลังวันเฉลยเท่านั้น");
  }
  res.json(await pairingTable(req.pool, req.member, now));
});

// จับ/ย้ายด้วยมือ
router.post("/pools/:poolId/pairings", requireLogin, requireAdmin, async (req, res) => {
  const now = new Date();
  const input = checkInput(readJson(req));
  const seniorId = input.id("seniorId");
  const juniorId = input.id("juniorId");
  input.done();
  assertCanChangePairs(req.pool, now);
  const poolId = req.pool.id;
  const phase = rules.poolPhase(req.pool, now);

  let pairingId;
  try {
    pairingId = await withTransaction(async (conn) => {
      await lockPool(conn, poolId);
      const [senior] = await findMembers(conn, "m.id = ? AND m.pool_id = ?", [seniorId, poolId]);
      const [junior] = await findMembers(conn, "m.id = ? AND m.pool_id = ?", [juniorId, poolId]);
      if (!senior || !junior) throw apiError(404, "MEMBER_NOT_FOUND", "ไม่พบสมาชิกในบ้านนี้");
      if (senior.role !== "SENIOR") throw apiError(400, "NOT_A_SENIOR", "คนที่เลือกเป็นพี่ต้องมีบทบาทพี่เทค");
      if (junior.role !== "JUNIOR") throw apiError(400, "NOT_A_JUNIOR", "คนที่เลือกเป็นน้องต้องมีบทบาทน้องเทค");

      const [current] = await conn.query(
        "SELECT id, senior_id AS seniorId FROM pairings WHERE active_junior_id = ? FOR UPDATE",
        [juniorId],
      );
      if (current[0]) {
        if (current[0].seniorId === seniorId) throw apiError(409, "ALREADY_PAIRED", "คู่นี้จับกันอยู่แล้ว");
        await closePairing(conn, current[0].id, phase, now);
      }
      return createPairing(conn, poolId, seniorId, juniorId);
    });
  } catch (error) {
    // จับน้องคนเดียวกันพร้อมกัน: UNIQUE active_junior_id ยอมแค่คนแรก
    if (error.code === "ER_DUP_ENTRY" || error.code === "ER_LOCK_DEADLOCK") {
      throw apiError(409, "PAIRING_CONFLICT", "น้องคนนี้เพิ่งถูกจับคู่ ลองใหม่อีกครั้ง");
    }
    throw error;
  }
  const table = await pairingTable(req.pool, req.member, now);
  res.status(201).json({ pairing: table.pairings.find((p) => p.id === pairingId) });
});

// สุ่มเฉพาะน้องที่ยังไม่มีคู่ (คู่เดิมอยู่ต่อ) · ก่อนเริ่มเท่านั้น
router.post("/pools/:poolId/pairings/random", requireLogin, requireAdmin, async (req, res) => {
  const now = new Date();
  // สุ่มได้จนถึงวันเฉลย เหมือนจับคู่ด้วยมือ (เจ้าของ 2026-12-06: "กดสุ่มได้ตลอดเวลาแม้เริ่มไปแล้ว")
  // ปลอดภัยหลังเริ่ม เพราะสุ่มแค่น้องที่ยังไม่มีคู่: คู่เดิม แชทเดิม และสิทธิ์สวมรอยไม่ถูกแตะ
  assertCanChangePairs(req.pool, now);
  await withTransaction(async (conn) => {
    await lockPool(conn, req.pool.id);
    const members = await findMembers(conn, "m.pool_id = ?", [req.pool.id]);
    const active = await activePairs(conn, req.pool.id);
    const paired = new Set(active.map((p) => p.juniorId));
    const load = new Map(); // พี่แต่ละคนมีน้องอยู่แล้วกี่คน
    for (const p of active) load.set(p.seniorId, (load.get(p.seniorId) ?? 0) + 1);

    const plan = rules.randomPairing(
      members.filter((m) => m.role === "SENIOR").map((m) => m.id),
      members.filter((m) => m.role === "JUNIOR" && !paired.has(m.id)).map((m) => m.id),
      undefined,
      load,
    );
    for (const pair of plan.pairs) await createPairing(conn, req.pool.id, pair.seniorId, pair.juniorId);
  });
  res.json(await pairingTable(req.pool, req.member, now));
});

router.delete("/pools/:poolId/pairings/:pairingId", requireLogin, requireAdmin, async (req, res) => {
  const now = new Date();
  const pairingId = parseId(req.params.pairingId, "pairing");
  assertCanChangePairs(req.pool, now);

  await withTransaction(async (conn) => {
    await lockPool(conn, req.pool.id);
    const [rows] = await conn.query(
      "SELECT id, ended_at AS endedAt FROM pairings WHERE id = ? AND pool_id = ? FOR UPDATE",
      [pairingId, req.pool.id],
    );
    if (!rows[0]) throw apiError(404, "PAIRING_NOT_FOUND", "ไม่พบคู่นี้");
    if (rows[0].endedAt) throw apiError(409, "PAIRING_ENDED", "คู่นี้จบไปแล้ว");
    await closePairing(conn, pairingId, rules.poolPhase(req.pool, now), now);
  });
  res.status(204).end();
});

module.exports = router;
module.exports.findMembers = findMembers;
module.exports.closePairing = closePairing;
module.exports.lockPool = lockPool;
