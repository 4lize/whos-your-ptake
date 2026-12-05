// อวตารอัตโนมัติ: พี่ทุกคนในบ้าน (รวมผู้ดูแล) ต้องมีชื่อ + รูปอวตารเสมอ · กฎการเติมอยู่ใน rules.fillAvatar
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

// ชื่อคอลัมน์ในตาราง pool_members (ใช้กับ UPDATE ... SET ?)
const avatarColumns = (a) => ({ avatar_name: a.avatarName, avatar_key: a.avatarKey, avatar_url: a.avatarUrl });

// สมาชิกที่เป็นพี่แต่อวตารยังไม่ครบ → เติมให้ · member = แถวที่มี id, role, baseRole, ช่องอวตาร
async function ensureAvatar(conn, poolId, member) {
  if (!rules.isSeniorMember(member) || rules.isAvatarComplete(member)) return;
  await writeWithAvatar(conn, poolId, rules.avatarOf(member), (filled) =>
    conn.query("UPDATE pool_members SET ? WHERE id = ?", [avatarColumns(filled), member.id]),
  );
}

module.exports = { writeWithAvatar, ensureAvatar, avatarColumns };
