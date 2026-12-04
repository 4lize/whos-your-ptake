// คะแนนวิบากกรรม: ให้แต้ม (กติกาว่าได้เท่าไร/กี่ครั้ง อยู่ใน rules.js)
const rules = require("../rules");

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
    `SELECT m.role, p.start_at AS startAt, p.end_at AS endAt, p.revealed_at AS revealedAt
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
  const verdict = rules.canEarn({ type, countedToday: today.n, phase: rules.poolPhase(member, now), role: member.role });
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

module.exports = { awardKarma };
