// "ด่านตรวจ" ที่ทุก route ใช้ร่วมกัน: ใครผ่านได้ และข้อมูลที่ส่งมาใช้ได้ไหม
// (กฎของเกม เช่น ใครเห็นอะไร อยู่ใน rules.js ไม่ใช่ที่นี่)
const { pool } = require("./db");
const rules = require("./rules");
const { fillMemberAvatar } = require("./avatars");

// ---------- error ----------
// ทุก error ตอบหน้าตาเดียวกัน: { error: { code, message, details? } } (app.js เป็นคนแปลง)
class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

// ใช้แบบ:  throw apiError(404, "ROOM_NOT_FOUND", "ไม่พบห้องแชท")
// ที่ใช้ throw แทน res.status() เพราะโยนจากกลาง transaction ได้ แล้วฐานข้อมูล rollback ให้เอง
const apiError = (status, code, message, details) => new ApiError(status, code, message, details);

// ---------- ข้อมูลขาเข้า ----------

// id ใน URL ต้องเป็นเลขจำนวนเต็มบวก ไม่งั้นตอบ 404 (ไม่บอกว่ามีอะไรอยู่)
function parseId(value, label = "id") {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw apiError(404, "NOT_FOUND", `ไม่พบ ${label}`);
  return id;
}

// body เป็น JSON เท่านั้น · อ่านใน route (หลังตรวจล็อกอิน) คนไม่ล็อกอินจึงได้ 401 ก่อนเสมอ
function readJson(req) {
  try {
    return JSON.parse(req.body);
  } catch {
    throw apiError(400, "INVALID_JSON", "body ต้องเป็น JSON");
  }
}

const typeName = (value) => (value === null ? "null" : Array.isArray(value) ? "array" : typeof value);
const invalidInput = (details) => apiError(400, "VALIDATION_ERROR", "ข้อมูลที่ส่งมาไม่ถูกต้อง", details);

// รูปแบบอีเมลเดียวกับที่ backend เดิม (zod) ใช้
const EMAIL = /^(?!\.)(?!.*\.\.)([A-Za-z0-9_'+\-.]*)[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;

/**
 * ตรวจ body/query ทีละช่อง เก็บช่องที่ผิดไว้ครบก่อนค่อยตอบ (หน้าเว็บโชว์ error ใต้ช่องได้)
 *   const input = checkInput(readJson(req));
 *   const name = input.text("name", { min: 1, minMessage: "กรุณาตั้งชื่อบ้าน", max: 100 });
 *   input.done();   // มีช่องผิด = 400 VALIDATION_ERROR + details [{ path, message }]
 * optional = ไม่ส่งก็ได้ (ได้ undefined) · nullable = ส่ง null ได้
 * ข้อความ error ตั้งต้นเป็นภาษาอังกฤษแบบเดียวกับของเดิม
 */
function checkInput(body, errors = [], prefix = "") {
  if (typeName(body) !== "object") {
    throw invalidInput([{ path: "", message: `Invalid input: expected object, received ${typeName(body)}` }]);
  }
  const bad = (path, message) => {
    errors.push({ path: prefix + path, message });
    return undefined;
  };
  const skip = (value, { optional, nullable }) => (value === undefined && optional) || (value === null && nullable);

  return {
    body,
    bad,

    text(key, options = {}) {
      const { path = key, trim = true, lower, min, max, pattern, email } = options;
      let value = body[key];
      if (skip(value, options)) return value;
      if (typeof value !== "string") return bad(path, `Invalid input: expected string, received ${typeName(value)}`);
      if (trim) value = value.trim();
      if (lower) value = value.toLowerCase();
      if (min !== undefined && value.length < min) {
        return bad(path, options.minMessage || `Too small: expected string to have >=${min} characters`);
      }
      if (max !== undefined && value.length > max) {
        return bad(path, options.maxMessage || `Too big: expected string to have <=${max} characters`);
      }
      if (pattern && !pattern.test(value)) return bad(path, options.patternMessage);
      // 254 = ความยาวอีเมลสูงสุดตามมาตรฐาน และพอดีกับช่อง VARCHAR(255)
      if (email && (value.length > 254 || !EMAIL.test(value))) return bad(path, "อีเมลไม่ถูกต้อง");
      return value;
    },

    // จำนวนเต็มบวก (ใช้กับ id ที่ส่งมาใน body)
    id(key, options = {}) {
      const value = body[key];
      if (skip(value, options)) return value;
      if (typeof value !== "number") return bad(key, `Invalid input: expected number, received ${typeName(value)}`);
      if (!Number.isInteger(value)) return bad(key, "Invalid input: expected int, received number");
      if (value <= 0) return bad(key, "Too small: expected number to be >0");
      return value;
    },

    boolean(key, options = {}) {
      const value = body[key];
      if (skip(value, options)) return value;
      if (typeof value !== "boolean") return bad(key, `Invalid input: expected boolean, received ${typeName(value)}`);
      return value;
    },

    oneOf(key, choices, options = {}) {
      const value = body[key];
      if (skip(value, options)) return value;
      if (!choices.includes(value)) {
        return bad(key, `Invalid option: expected one of ${choices.map((c) => `"${c}"`).join("|")}`);
      }
      return value;
    },

    // เวลาแบบ ISO UTC เช่น 2026-12-04T01:00:00.000Z → คืนเป็น Date
    isoDate(key, message, options = {}) {
      const value = body[key];
      if (skip(value, options)) return value;
      const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/;
      const date = typeof value === "string" && iso.test(value) ? new Date(value) : null;
      // เทียบกลับ: กันวันที่ไม่มีจริง เช่น 30 ก.พ. ที่ JS เลื่อนเป็น มี.ค. ให้เอง
      if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value.slice(0, 10)) {
        return bad(key, message);
      }
      return date;
    },

    // ตัวเลขจาก query string (?limit=20) ซึ่งมาเป็นข้อความเสมอ · ไม่ส่งมา = undefined
    // positive = ต้องมากกว่า 0
    queryInt(key, { positive, min, max } = {}) {
      if (body[key] === undefined) return undefined;
      const value = Number(body[key]);
      if (Number.isNaN(value)) return bad(key, "Invalid input: expected number, received NaN");
      if (!Number.isInteger(value)) return bad(key, "Invalid input: expected int, received number");
      if (positive && value <= 0) return bad(key, "Too small: expected number to be >0");
      if (min !== undefined && value < min) return bad(key, `Too small: expected number to be >=${min}`);
      if (max !== undefined && value > max) return bad(key, `Too big: expected number to be <=${max}`);
      return value;
    },

    // ช่องที่เป็น object ซ้อน เช่น mission.title · คืนตัวตรวจของข้างใน (error รวมกับของข้างนอก)
    child(key) {
      const value = body[key];
      if (typeName(value) !== "object") return bad(key, `Invalid input: expected object, received ${typeName(value)}`);
      return checkInput(value, errors, `${prefix}${key}.`);
    },

    // ห้ามมีช่องอื่นนอกจากที่กำหนด
    onlyKeys(...allowed) {
      const extra = Object.keys(body).filter((key) => !allowed.includes(key));
      if (extra.length > 0) {
        bad("", `Unrecognized key${extra.length > 1 ? "s" : ""}: ${extra.map((k) => `"${k}"`).join(", ")}`);
      }
    },

    done() {
      if (errors.length > 0) throw invalidInput(errors);
    },
  };
}

// ---------- ใครผ่านได้ ----------

// ช่องของผู้ใช้ที่ส่งออกได้ — ไม่มี password_hash
const USER_COLUMNS = `id, email, real_name AS realName, nickname, photo_key AS photoKey,
  photo_url AS photoUrl, contact1, contact2, created_at AS createdAt`;

async function findUser(userId) {
  const [rows] = await pool.query(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, [userId]);
  return rows[0] || null;
}

// โปรไฟล์ของสมาชิกตาม id (รวมคนที่ออกจากบ้านแล้ว เพราะประวัติยังอ้างถึง) → Map id → ข้อมูล
async function findPeople(memberIds) {
  const ids = [...new Set(memberIds.filter(Boolean))];
  if (ids.length === 0) return new Map();
  const [rows] = await pool.query(
    `SELECT m.id AS memberId, m.role, m.base_role AS baseRole, ${HAS_PAIR}, m.status,
            m.avatar_name AS avatarName, m.avatar_key AS avatarKey, m.avatar_url AS avatarUrl,
            u.real_name AS realName, u.nickname, u.photo_key AS photoKey, u.photo_url AS photoUrl
       FROM pool_members m JOIN users u ON u.id = m.user_id
      WHERE m.id IN (?)`,
    [ids],
  );
  return new Map(rows.map((row) => [row.memberId, row]));
}

// "ตอนนี้มีคู่ที่ยังใช้งานไหม" แปะเป็นคอลัมน์ในคำสั่งที่ตั้งชื่อตาราง pool_members ว่า m
const HAS_PAIR = `EXISTS (SELECT 1 FROM pairings pa
  WHERE pa.active_junior_id IS NOT NULL AND (pa.senior_id = m.id OR pa.junior_id = m.id)) AS hasPair`;

// ยามหน้าประตู (requireLogin ของคลาส) · ผ่านแล้วได้ req.user
async function requireLogin(req, res, next) {
  const user = req.session.userId ? await findUser(req.session.userId) : null;
  if (!user) throw apiError(401, "UNAUTHORIZED", "กรุณาเข้าสู่ระบบ");
  req.user = user;
  next();
}

// สมาชิกที่ยังอยู่ในบ้าน + ข้อมูลบ้าน · ไม่ใช่สมาชิก = null
// member.rights = สิทธิ์จริงตอนนี้ (rules.effectiveRole) ทุก route ที่ใช้ req.member ได้กติกาเดียวกันจากที่นี่
async function findMembership(userId, poolId) {
  const [members] = await pool.query(
    `SELECT m.id, m.pool_id AS poolId, m.user_id AS userId, m.role, m.base_role AS baseRole, ${HAS_PAIR},
            m.is_admin AS isAdmin, m.status, m.avatar_name AS avatarName, m.avatar_key AS avatarKey, m.avatar_url AS avatarUrl,
            m.joined_at AS joinedAt
       FROM pool_members m WHERE m.pool_id = ? AND m.user_id = ? AND m.status = 'ACTIVE'`,
    [poolId, userId],
  );
  if (members.length === 0) return null;
  const [pools] = await pool.query(
    `SELECT id, name, description, start_at AS startAt, end_at AS endAt,
            created_at AS createdAt
       FROM pools WHERE id = ?`,
    [poolId],
  );
  const member = rules.withRights({ ...members[0], isAdmin: Boolean(members[0].isAdmin) }, pools[0], new Date());
  return { member, pool: pools[0] };
}

// ต้องเป็นสมาชิกบ้านใน :poolId · ไม่ใช่ = 404 (ไม่บอกว่าบ้านมีอยู่) · ได้ req.member และ req.pool
async function requireMember(req, res, next) {
  const membership = await findMembership(req.user.id, parseId(req.params.poolId));
  if (!membership) throw apiError(404, "POOL_NOT_FOUND", "ไม่พบบ้านนี้");
  req.member = membership.member;
  req.pool = membership.pool;
  // พี่รุ่นเก่าที่ยังไม่มีอวตาร: เติมให้ตอนเปิดบ้าน (เจ้าของ 2026-12-06 · ไม่ต้องรัน SQL) · ล้มเหลวไม่กระทบคำขอ รอบหน้าลองใหม่
  try {
    await fillMemberAvatar(pool, req.member);
  } catch (error) {
    console.error("เติมอวตารให้พี่ไม่สำเร็จ", error);
  }
  next();
}

// ต้องเป็นผู้ดูแลบ้าน · สมาชิกธรรมดา = 403
const requireAdmin = [
  requireMember,
  (req, res, next) => {
    if (!req.member.isAdmin) throw apiError(403, "ADMIN_ONLY", "เฉพาะผู้ดูแลบ้านเท่านั้น");
    next();
  },
];

module.exports = {
  ApiError,
  apiError,
  parseId,
  readJson,
  checkInput,
  findUser,
  findMembership,
  findPeople,
  HAS_PAIR,
  requireLogin,
  requireMember,
  requireAdmin,
};
