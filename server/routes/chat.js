// ห้องแชท + ข้อความ · หน้าเว็บดึงข้อความใหม่ทุก ~3 วินาทีด้วย ?after=<id ล่าสุดที่มี>
// ใครเข้าห้องได้ / นั่งตรงไหน / เห็นอะไร = rules.js หัวข้อ 5-6 ไฟล์นี้แค่ดึงข้อมูลส่งให้กฎ
const express = require("express");
const { pool: db, withTransaction } = require("../db");
const { apiError, parseId, readJson, checkInput, findMembership, HAS_PAIR, requireLogin, requireMember } = require("../guards");
const rules = require("../rules");
const { findLiveGrants } = require("./impersonation");
const { awardKarma } = require("./karma");

const router = express.Router();

const LATEST_LIMIT = 30; // เปิดห้อง = 30 ข้อความล่าสุด
const POLL_LIMIT = 100; // ดึงต่อ = ทีละไม่เกินนี้ (รอบถัดไปได้ที่เหลือ)

const roomNotFound = () => apiError(404, "ROOM_NOT_FOUND", "ไม่พบห้องแชทนี้");
const grantExpired = () => apiError(403, "GRANT_EXPIRED", "สิทธิ์สวมรอยหมดแล้ว ขอใหม่ได้");
const roomClosed = () => apiError(409, "ROOM_CLOSED", "ห้องนี้ปิดแล้ว (มีการเปลี่ยนคู่) อ่านได้อย่างเดียว");

// ---------- ห้อง ----------

// ข้อมูลห้อง รูปร่างตามที่ rules.seatFor ต้องการ
async function findRooms(roomIds) {
  if (roomIds.length === 0) return [];
  const [rooms] = await db.query(
    `SELECT r.id, r.pool_id AS poolId, r.type, r.closed_at AS closedAt,
            p.start_at AS startAt, p.end_at AS endAt, p.revealed_at AS revealedAt,
            pr.id AS pairingId, pr.senior_id AS seniorId, pr.junior_id AS juniorId
       FROM chat_rooms r
       JOIN pools p ON p.id = r.pool_id
       LEFT JOIN pairings pr ON pr.id = r.pairing_id
      WHERE r.id IN (?)`,
    [roomIds],
  );
  // ไม่กรอง status: ห้องเก่ายังต้องแสดงชื่อคนที่ออกจากบ้านไปแล้ว
  const [members] = await db.query(
    `SELECT rm.room_id AS roomId, m.id AS memberId, m.role, m.base_role AS baseRole, ${HAS_PAIR}, m.status,
            m.avatar_name AS avatarName, m.avatar_key AS avatarKey,
            u.real_name AS realName, u.nickname, u.photo_key AS photoKey
       FROM chat_room_members rm
       JOIN pool_members m ON m.id = rm.member_id
       JOIN users u ON u.id = m.user_id
      WHERE rm.room_id IN (?)`,
    [roomIds],
  );
  return rooms.map((room) => {
    const inRoom = members.filter((m) => m.roomId === room.id);
    const byId = (id) => inRoom.find((m) => m.memberId === id);
    const { id, poolId, type, closedAt, startAt, endAt, revealedAt, pairingId, seniorId, juniorId } = room;
    return {
      id,
      poolId,
      type,
      closedAt,
      pool: { startAt, endAt, revealedAt },
      pairing: pairingId && { id: pairingId, seniorId, juniorId, senior: byId(seniorId), junior: byId(juniorId) },
      members: inRoom,
    };
  });
}

// ที่นั่งของผู้ใช้คนนี้ในห้องนี้ · null = ไม่มีห้อง หรือไม่มีสิทธิ์ (ตอบ 404 เหมือนกัน)
async function findAccess(roomId, userId, now) {
  const [room] = await findRooms([roomId]);
  if (!room) return null;
  const membership = await findMembership(userId, room.poolId);
  if (!membership) return null;
  const grants = await findLiveGrants(room.pairing ? [room.pairing.id] : [], now);
  return rules.seatFor(room, membership.member, grants, now);
}

// เคยได้รับอนุญาตให้สวมรอยห้องนี้ไหม (ใช้ตอบ "สิทธิ์หมดแล้ว" แทน "ไม่พบห้อง" ตอนกดส่ง)
async function hadGrantOnRoom(roomId, userId) {
  const [rows] = await db.query(
    `SELECT g.id FROM impersonation_grants g
       JOIN chat_rooms r ON r.pairing_id = g.pairing_id
       JOIN pool_members m ON m.id = g.impersonator_id
      WHERE r.id = ? AND m.user_id = ? AND m.status = 'ACTIVE' AND g.accepted_at IS NOT NULL
      LIMIT 1`,
    [roomId, userId],
  );
  return rows.length > 0;
}

// ---------- ข้อความ ----------

// แถวจากฐานข้อมูล → รูปร่างที่ rules.messageView ต้องการ (ผู้ส่ง + การ์ดภารกิจถ้ามี)
function toMessageRow(row) {
  return {
    ...row,
    sender: { memberId: row.senderId, realName: row.realName, nickname: row.nickname, photoKey: row.photoKey },
    mission: row.missionId && {
      id: row.missionId,
      postId: row.postId,
      title: row.title,
      tag: row.tag,
      status: row.missionStatus,
      doerId: row.doerId,
      postBody: row.postBody,
      postCreatedAt: row.postCreatedAt,
      authorId: row.authorId,
      owner: {
        memberId: row.authorId,
        realName: row.ownerRealName,
        nickname: row.ownerNickname,
        photoKey: row.ownerPhotoKey,
      },
    },
  };
}

// ข้อความที่คนนี้ "ได้รับอนุญาตให้อ่าน" · คนสวมรอยไม่เคยได้กระซิบ: กรองตั้งแต่ใน SQL ข้อมูลไม่ออกจากฐานเลย
async function findMessages(access, { where = "", params = [], order = "ASC", limit }) {
  const noWhispers = rules.canReadWhispers(access) ? "" : "AND msg.is_whisper = 0";
  const [rows] = await db.query(
    `SELECT msg.id, msg.room_id AS roomId, msg.sender_id AS senderId, msg.grant_id AS grantId, msg.kind,
            msg.is_whisper AS isWhisper, msg.body, msg.created_at AS createdAt,
            su.real_name AS realName, su.nickname, su.photo_key AS photoKey,
            mi.id AS missionId, mi.post_id AS postId, mi.title, mi.tag, mi.status AS missionStatus,
            mi.doer_id AS doerId, po.body AS postBody, po.created_at AS postCreatedAt, po.author_id AS authorId,
            au.real_name AS ownerRealName, au.nickname AS ownerNickname, au.photo_key AS ownerPhotoKey
       FROM messages msg
       JOIN pool_members s ON s.id = msg.sender_id
       JOIN users su ON su.id = s.user_id
       LEFT JOIN missions mi ON mi.id = msg.mission_id
       LEFT JOIN posts po ON po.id = mi.post_id
       LEFT JOIN pool_members am ON am.id = po.author_id
       LEFT JOIN users au ON au.id = am.user_id
      WHERE msg.room_id = ? ${noWhispers} ${where}
      ORDER BY msg.id ${order === "DESC" ? "DESC" : "ASC"}
      LIMIT ?`,
    [access.room.id, ...params, limit],
  );
  return rows.map(toMessageRow);
}

// ---------- ห้องตัวจริง (DIRECT) ----------

// กุญแจของห้อง 2 คน: ใครเปิดก่อนก็ได้ค่าเดียวกัน และคอลัมน์ dm_key ห้ามซ้ำ
const dmKeyOf = (poolId, a, b) => `${poolId}:${Math.min(a, b)}:${Math.max(a, b)}`;

async function findDirectRoomId(poolId, a, b, conn = db) {
  const [[room]] = await conn.query("SELECT id FROM chat_rooms WHERE dm_key = ?", [dmKeyOf(poolId, a, b)]);
  return room?.id ?? null;
}

// ห้องใหม่ = แถวห้อง + สมาชิก 2 คน (ต้องอยู่ใน transaction)
async function createDirectRoom(conn, poolId, a, b) {
  const [room] = await conn.query("INSERT INTO chat_rooms (pool_id, type, dm_key) VALUES (?, 'DIRECT', ?)", [
    poolId,
    dmKeyOf(poolId, a, b),
  ]);
  await conn.query("INSERT INTO chat_room_members (room_id, member_id) VALUES (?, ?), (?, ?)", [
    room.insertId,
    a,
    room.insertId,
    b,
  ]);
  return room.insertId;
}

// หาห้องของ 2 คนนี้ ไม่มีก็สร้าง → { roomId, created } · ไม่ตรวจสิทธิ์ (ผู้เรียกต้องตรวจก่อน)
// outer = transaction ที่ผู้เรียกเปิดไว้แล้ว (ข้อมูลเดโม) · ไม่ส่งมา = เปิดของตัวเอง
async function ensureDirectRoom(poolId, a, b, outer) {
  const found = await findDirectRoomId(poolId, a, b, outer);
  if (found) return { roomId: found, created: false };
  try {
    const create = (conn) => createDirectRoom(conn, poolId, a, b);
    const roomId = outer ? await create(outer) : await withTransaction(create);
    return { roomId, created: true };
  } catch (error) {
    if (error.code !== "ER_DUP_ENTRY") throw error;
    return { roomId: await findDirectRoomId(poolId, a, b), created: false }; // อีกฝ่ายเปิดพร้อมกันพอดี
  }
}

// ============================================================
// routes
// ============================================================

// ห้องทั้งหมดที่ฉันเข้าได้ในบ้านนี้ (ห้องของฉัน + ห้องที่กำลังสวมรอย)
router.get("/pools/:poolId/rooms", requireLogin, requireMember, async (req, res) => {
  const now = new Date();
  const me = req.member;
  const [ids] = await db.query(
    `SELECT r.id FROM chat_rooms r
      WHERE r.pool_id = ?
        AND (r.id IN (SELECT room_id FROM chat_room_members WHERE member_id = ?)
          OR r.pairing_id IN (SELECT pairing_id FROM impersonation_grants
                               WHERE impersonator_id = ? AND status = 'ACTIVE' AND expires_at > ?))`,
    [req.pool.id, me.id, me.id, now],
  );
  const rooms = await findRooms(ids.map((row) => row.id));
  const grants = await findLiveGrants(rooms.flatMap((room) => (room.pairing ? [room.pairing.id] : [])), now);

  const items = [];
  for (const room of rooms) {
    const access = rules.seatFor(room, me, grants, now);
    if (!access) continue;
    const [last] = await findMessages(access, { order: "DESC", limit: 1 });
    items.push({ ...rules.roomView(access, now), lastMessage: last ? rules.messageView(last, access, now) : null });
  }
  res.json({ rooms: items.sort(rules.compareRooms) });
});

router.get("/rooms/:roomId", requireLogin, async (req, res) => {
  const now = new Date();
  const access = await findAccess(parseId(req.params.roomId), req.user.id, now);
  if (!access) throw roomNotFound();
  res.json({ room: rules.roomView(access, now) });
});

// GET /api/rooms/:roomId/messages?after=<id>
router.get("/rooms/:roomId/messages", requireLogin, async (req, res) => {
  const now = new Date();
  const access = await findAccess(parseId(req.params.roomId), req.user.id, now);
  if (!access) throw roomNotFound();

  const query = checkInput(req.query);
  const after = query.queryInt("after", { min: 0 });
  query.done();

  const rows =
    after === undefined
      ? (await findMessages(access, { order: "DESC", limit: LATEST_LIMIT })).reverse() // ล่าสุด แล้วเรียงเก่า→ใหม่
      : await findMessages(access, { where: "AND msg.id > ?", params: [after], limit: POLL_LIMIT });
  res.json({ messages: rows.map((row) => rules.messageView(row, access, now)), serverTime: now.toISOString() });
});

// POST /api/rooms/:roomId/messages { body, isWhisper? }
router.post("/rooms/:roomId/messages", requireLogin, async (req, res) => {
  const roomId = parseId(req.params.roomId);
  const now = new Date();
  const access = await findAccess(roomId, req.user.id, now);
  if (!access) throw (await hadGrantOnRoom(roomId, req.user.id)) ? grantExpired() : roomNotFound();

  const input = checkInput(readJson(req));
  const body = input.text("body", { min: 1, minMessage: "กรุณาพิมพ์ข้อความ", max: 2000, maxMessage: "ยาวเกิน 2000 ตัวอักษร" });
  const isWhisper = input.boolean("isWhisper", { optional: true }) ?? false;
  input.done();

  const block = rules.sendBlock(access);
  if (block === "ROOM_CLOSED") throw roomClosed();
  if (block === "PARTNER_UNAVAILABLE") {
    throw apiError(403, "DM_NOT_ALLOWED", "อีกฝ่ายยังรับข้อความไม่ได้ (ไม่มีคู่ หรือเป็นผู้สังเกตการณ์)");
  }
  if (isWhisper && !rules.canWhisperIn(access)) {
    const why = access.kind === "DIRECT" ? "ห้องตัวจริงไม่มีกระซิบ" : "คนสวมรอยส่งกระซิบไม่ได้";
    throw apiError(403, "WHISPER_NOT_ALLOWED", why);
  }
  const grantId = access.kind === "PAIR" && access.seat === "IMPERSONATOR" ? access.grant.id : null;
  const poolId = access.room.poolId;

  // ข้อความ + แต้ม บันทึกพร้อมกันทั้งหมด หรือไม่บันทึกเลย
  const messageId = await withTransaction(async (conn) => {
    // ล็อกแถวห้องแล้วเช็กซ้ำ: คู่อาจถูกยกเลิก/ลบพอดีหลังตรวจสิทธิ์ข้างบน (ดู closePairing)
    const [[room]] = await conn.query("SELECT closed_at AS closedAt FROM chat_rooms WHERE id = ? FOR UPDATE", [roomId]);
    if (!room) throw roomNotFound();
    if (room.closedAt) throw roomClosed();
    if (grantId !== null) {
      // ล็อกแถวสิทธิ์แล้วเช็กซ้ำ: พี่เจ้าของกดยกเลิกพร้อมกัน ข้อความต้องไม่หลุดเข้าไปหลังยกเลิก
      const [live] = await conn.query(
        "SELECT id FROM impersonation_grants WHERE id = ? AND status = 'ACTIVE' AND expires_at > ? FOR UPDATE",
        [grantId, now],
      );
      if (live.length === 0) throw grantExpired();
    }
    const [message] = await conn.query(
      // sender_id = คนพิมพ์ "จริง" เสมอ การซ่อนทำตอนส่งออก (rules.messageView)
      "INSERT INTO messages (room_id, sender_id, grant_id, body, is_whisper, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      [roomId, access.meId, grantId, body, isWhisper, now],
    );
    await awardKarma(conn, { poolId, memberId: access.meId, type: "MESSAGE", sourceId: message.insertId, now, isWhisper });

    if (grantId !== null) {
      // ข้อความแรกของสิทธิ์นี้ → คนสวมรอยและพี่ที่อนุญาตได้แต้ม (ครั้งเดียวต่อสิทธิ์)
      const [first] = await conn.query(
        "UPDATE impersonation_grants SET first_used_at = ? WHERE id = ? AND first_used_at IS NULL",
        [now, grantId],
      );
      if (first.affectedRows === 1) {
        const event = { poolId, sourceId: grantId, now };
        await awardKarma(conn, { ...event, memberId: access.meId, type: "IMPERSONATOR" });
        await awardKarma(conn, { ...event, memberId: access.room.pairing.seniorId, type: "GRANTER" });
      }
    }
    return message.insertId;
  });

  const [row] = await findMessages(access, { where: "AND msg.id = ?", params: [messageId], limit: 1 });
  res.status(201).json({ message: rules.messageView(row, access, now) });
});

// เปิดห้องตัวจริง { targetMemberId } · 201 = สร้างใหม่, 200 = มีอยู่แล้ว
// พี่↔พี่ · น้อง↔น้อง · น้อง→พี่ · พี่เริ่มทักน้องเองไม่ได้ (ไม่งั้นน้องเดาได้ว่าใครเป็นพี่เทค)
router.post("/pools/:poolId/dm", requireLogin, requireMember, async (req, res) => {
  const input = checkInput(readJson(req));
  const targetMemberId = input.id("targetMemberId");
  input.done();
  const me = req.member;
  const poolId = req.pool.id;
  const notAllowed = (message) => apiError(403, "DM_NOT_ALLOWED", message);
  const memberNotFound = () => apiError(404, "MEMBER_NOT_FOUND", "ไม่พบสมาชิกคนนี้ในบ้าน");

  const myRights = rules.rightsOf(me);
  if (myRights === "OBSERVER") throw notAllowed("ผู้ชมแชทกับสมาชิกไม่ได้");
  if (targetMemberId === me.id) throw notAllowed("คุยกับตัวเองไม่ได้");
  const [[target]] = await db.query(
    `SELECT m.id, m.role, ${HAS_PAIR} FROM pool_members m WHERE m.id = ? AND m.pool_id = ? AND m.status = 'ACTIVE'`,
    [targetMemberId, poolId],
  );
  if (!target) throw memberNotFound();
  const targetRights = rules.rightsOf(rules.withRights(target, req.pool, new Date()));
  if (targetRights === "OBSERVER") throw notAllowed("ผู้ชมไม่มีห้องแชท");
  if (myRights === "SENIOR" && targetRights === "JUNIOR" && !(await findDirectRoomId(poolId, me.id, target.id))) {
    throw notAllowed("พี่เริ่มทักน้องเองไม่ได้ ต้องรอน้องทักก่อน"); // ห้องที่น้องเปิดไว้แล้ว ตอบได้
  }

  const { roomId, created } = await ensureDirectRoom(poolId, me.id, target.id);
  const [room] = await findRooms([roomId]);
  const now = new Date();
  const access = rules.seatFor(room, me, [], now);
  if (!access) throw memberNotFound();
  res.status(created ? 201 : 200).json({ room: rules.roomView(access, now) });
});

module.exports = router;
module.exports.ensureDirectRoom = ensureDirectRoom;
