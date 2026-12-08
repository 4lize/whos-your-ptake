// อวตารอัตโนมัติ: ผู้สร้างบ้านและคนที่เข้าด้วยรหัสพี่ได้อวตารครบเสมอ · พี่รุ่นเก่าที่ยังไม่มีอวตารถูกเติมตอนเปิดบ้าน (fillMemberAvatar) · กฎการเติมอยู่ใน rules.fillAvatar
const { randomInt } = require("node:crypto");
const rules = require("./rules");

const MAX_ATTEMPTS = 5;

/**
 * เติมช่องที่ว่างของ avatar แล้วให้ write(อวตารที่ครบแล้ว) บันทึกลงฐานข้อมูล · คืนอวตารที่บันทึกจริง
 * avatar = null → ไม่ใช่พี่ เรียก write(null) เฉยๆ
 * ชื่อที่สุ่มให้เลี่ยงชื่อที่มีในบ้านแล้ว (รวมคนที่ออกไป) · ถ้าชนเพราะมีคนบันทึกพร้อมกัน (UNIQUE) สุ่มใหม่
 * ชื่อที่ผู้ใช้เลือกเองแล้วซ้ำ → โยน error ต่อให้ route ตอบ AVATAR_NAME_TAKEN
 */
async function writeWithAvatar(conn, poolId, avatar, write, random = randomInt) {
  if (!avatar || rules.isAvatarComplete(avatar)) {
    await write(avatar);
    return avatar;
  }
  const taken = new Set();
  if (!avatar.avatarName) {
    const [rows] = await conn.query(
      "SELECT avatar_name_lower AS name FROM pool_members WHERE pool_id = ? AND avatar_name IS NOT NULL",
      [poolId],
    );
    for (const row of rows) taken.add(row.name);
  }
  for (let attempt = 1; ; attempt++) {
    const filled = rules.fillAvatar(avatar, taken, random);
    try {
      await write(filled);
      return filled;
    } catch (error) {
      const nameClash = error.code === "ER_DUP_ENTRY" && error.message.includes("uq_members_pool_avatar");
      if (!nameClash || avatar.avatarName || attempt >= MAX_ATTEMPTS) throw error;
      taken.add(filled.avatarName);
    }
  }
}

/**
 * พี่ (role SENIOR) ที่เปิดบ้านแล้วอวตารยังไม่ครบ (ข้อมูลเก่า) → เติมเฉพาะช่องที่ว่าง · เรียกจาก guards.requireMember
 * - อวตารครบแล้ว / ไม่ใช่พี่ = ไม่ทำอะไรเลย (ไม่มี query เพิ่ม)
 * - เขียนแบบ "เทียบแล้วสลับ": UPDATE เฉพาะเมื่อแถวยังเหมือนที่อ่านมา ถ้ามีคนแก้ไปแล้ว (0 แถว) อ่านแถวใหม่แล้วใช้ค่าที่บันทึกจริง
 *   → ไม่ทับอวตารที่ครบแล้ว หรือที่สมาชิกเพิ่งเลือกเอง · ยิงหลายคำขอพร้อมกันได้อวตารเดียวกันหมด
 * - เติมแล้วแก้ member (อ่านจาก findMembership) ให้ถืออวตารที่บันทึกจริง · คืนอวตารนั้น (null = ไม่ได้เติม)
 */
async function fillMemberAvatar(conn, member, random = randomInt) {
  if (member.role !== "SENIOR" || rules.isAvatarComplete(member)) return null;
  const seen = { avatarName: member.avatarName ?? null, avatarKey: member.avatarKey ?? null, avatarUrl: member.avatarUrl ?? null };
  let lost = false;
  const filled = await writeWithAvatar(
    conn,
    member.poolId,
    seen,
    async (avatar) => {
      const [result] = await conn.query(
        `UPDATE pool_members SET avatar_name = ?, avatar_key = ?, avatar_url = ?
          WHERE id = ? AND status = 'ACTIVE' AND role = 'SENIOR'
            AND avatar_name <=> ? AND avatar_key <=> ? AND avatar_url <=> ?`,
        [avatar.avatarName, avatar.avatarKey, avatar.avatarUrl, member.id, seen.avatarName, seen.avatarKey, seen.avatarUrl],
      );
      lost = result.affectedRows === 0;
    },
    random,
  );
  let stored = filled;
  if (lost) {
    const [rows] = await conn.query(
      "SELECT avatar_name AS avatarName, avatar_key AS avatarKey, avatar_url AS avatarUrl FROM pool_members WHERE id = ?",
      [member.id],
    );
    if (rows.length === 0) return null;
    stored = rows[0];
  }
  Object.assign(member, { avatarName: stored.avatarName, avatarKey: stored.avatarKey, avatarUrl: stored.avatarUrl });
  return stored;
}

// ชื่อคอลัมน์ในตาราง pool_members (ใช้กับ UPDATE ... SET ?)
const avatarColumns = (a) => ({ avatar_name: a.avatarName, avatar_key: a.avatarKey, avatar_url: a.avatarUrl });

module.exports = { writeWithAvatar, fillMemberAvatar, avatarColumns };
