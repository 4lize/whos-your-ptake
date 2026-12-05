// กฎของเกมทั้งหมด อยู่ไฟล์นี้ไฟล์เดียว
// ฟังก์ชันล้วน: ไม่แตะฐานข้อมูล ไม่รู้จัก req/res รับ `now` เข้ามาเสมอ (เทสจำลอง "ครบ 24 ชม." ได้ทันที)
// กติกา: กฎหนึ่งข้ออยู่ที่นี่ที่เดียว route เรียกใช้ ห้ามเขียนเงื่อนไขซ้ำใน route
// (เช่นถ้าลอก "เฉลยหรือยัง" ไปหลายที่ แล้วแก้ไม่ครบ ข้อมูลที่ต้องซ่อนจะรั่ว)
//
// สารบัญ: 1 เวลา/วันเฉลย · 2 แก้วันของบ้าน · 3 สวมรอย · 4 ใครเห็นอะไร · 5 ที่นั่งในห้องแชท
//         6 ซ่อนผู้ส่งจริง · 7 คะแนน คำใบ้ อันดับ · 8 ภารกิจ · 9 จับคู่ · (บทบาท/สิทธิ์อยู่หัวข้อ 4)
const { randomInt } = require("node:crypto");

// ============================================================
// 1) เวลาและวันเฉลย
// ============================================================
const HOUR_MS = 3_600_000;
const BANGKOK_OFFSET_MS = 7 * HOUR_MS; // ไทยเป็น UTC+7 ตลอดปี ไม่มี DST

const addHours = (date, hours) => new Date(date.getTime() + hours * HOUR_MS);

// วันเฉลยตัดสินด้วยวันที่อย่างเดียว คือเวลาสิ้นสุดบ้าน (end_at)
// กด "เฉลยเลย" = เลื่อน end_at มาเป็นตอนนี้ · ยกเลิกเฉลย = เลื่อน end_at ออกไปในอนาคต
const revealTime = (pool) => pool.endAt;

// เฉลยแล้ว = ถึงเวลาสิ้นสุด (คิดตอนอ่าน จึงไม่ต้องมี cron)
const isRevealed = (pool, now) => now.getTime() >= pool.endAt.getTime();

// UPCOMING → RUNNING → REVEALED · เฉลยชนะทุกอย่าง แม้ยังไม่ถึงเวลาเริ่ม
function poolPhase(pool, now) {
  if (isRevealed(pool, now)) return "REVEALED";
  return now.getTime() < pool.startAt.getTime() ? "UPCOMING" : "RUNNING";
}

// วันที่ตามเวลาไทย "2026-12-04" ใช้นับเพดานแต้มต่อวัน
function bangkokDayKey(now) {
  if (Number.isNaN(now.getTime())) throw new RangeError("Invalid date");
  return new Date(now.getTime() + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
}

// [เที่ยงคืนไทยวันนี้, เที่ยงคืนไทยพรุ่งนี้) เป็นเวลา UTC
function bangkokDayRange(now) {
  const start = new Date(new Date(`${bangkokDayKey(now)}T00:00:00.000Z`).getTime() - BANGKOK_OFFSET_MS);
  return { start, end: addHours(start, 24) };
}

// ============================================================
// 2) การแก้วันของบ้าน และยกเลิกเฉลย
// ============================================================

// ค่าที่ส่งมาเท่าเดิม = ไม่ได้แก้ (หน้าเว็บส่งทั้งฟอร์มกลับมาได้)
// เฉลยแล้วแก้ไม่ได้ · เวลาเริ่มแก้ได้ก่อนเริ่มเท่านั้น · เวลาจบต้องอยู่ในอนาคต (ไม่งั้นเท่ากับเฉลยโดยไม่ตั้งใจ)
function checkPoolDates(pool, wanted, now) {
  const changes = {};
  if (wanted.startAt && wanted.startAt.getTime() !== pool.startAt.getTime()) changes.startAt = wanted.startAt;
  if (wanted.endAt && wanted.endAt.getTime() !== pool.endAt.getTime()) changes.endAt = wanted.endAt;
  if (!changes.startAt && !changes.endAt) return { ok: true, changes };
  if (isRevealed(pool, now)) return { ok: false, reason: "REVEALED" };
  if (changes.startAt && now.getTime() >= pool.startAt.getTime()) return { ok: false, reason: "STARTED" };
  if (changes.endAt && changes.endAt.getTime() <= now.getTime()) return { ok: false, reason: "END_IN_PAST" };
  if ((changes.startAt ?? pool.startAt).getTime() >= (changes.endAt ?? pool.endAt).getTime()) {
    return { ok: false, reason: "BAD_RANGE" };
  }
  return { ok: true, changes };
}

// ยกเลิกเฉลย: ต้องเฉลยอยู่จริง และต้องส่งวันจบใหม่ที่อยู่ในอนาคต (และอยู่หลังเวลาเริ่ม)
function checkUnreveal(pool, endAt, now) {
  if (!isRevealed(pool, now)) return { ok: false, reason: "NOT_REVEALED" };
  if (!endAt) return { ok: false, reason: "END_REQUIRED" };
  if (endAt.getTime() <= now.getTime()) return { ok: false, reason: "END_IN_PAST" };
  if (endAt.getTime() <= pool.startAt.getTime()) return { ok: false, reason: "BAD_RANGE" };
  return { ok: true, endAt };
}

// ---------- อวตารของพี่ ----------
// อวตาร = ชื่อ + รูป · รูปมาจากชุด (avatarKey) หรืออัปเอง (avatarUrl: มีค่า = ใช้แทนรูปจากชุด)
// ส่งออกเป็นชุดเดียวกันทุกที่ ที่ไหนซ่อนรูปชุด url จึงถูกซ่อนไปด้วยโดยอัตโนมัติ
const avatarOf = (m) => ({ avatarName: m.avatarName, avatarKey: m.avatarKey, avatarUrl: m.avatarUrl });
const NO_AVATAR = Object.freeze({ avatarName: null, avatarKey: null, avatarUrl: null });

// อวตารครบ = มีชื่อ + รูปอย่างน้อยหนึ่ง
const isAvatarComplete = (a) => Boolean(a?.avatarName && (a.avatarKey || a.avatarUrl));

// รวมช่องที่ส่งมากับของเดิม (กติกาเดียวกันตอนเข้าบ้าน ย้ายกล่อง และแก้อวตาร) · undefined = ไม่ได้ส่งมา
// ส่งรูปชุดมาโดยไม่ส่ง url = เปลี่ยนใจไปใช้รูปชุด จึงถอดรูปที่อัปไว้ · ช่องที่ยังว่างเป็น null
const overlayAvatar = (sent, old) => ({
  avatarName: sent.avatarName ?? old?.avatarName ?? null,
  avatarKey: sent.avatarKey ?? old?.avatarKey ?? null,
  avatarUrl: sent.avatarUrl !== undefined ? sent.avatarUrl : sent.avatarKey !== undefined ? null : (old?.avatarUrl ?? null),
});

// แบบต้องครบ (หน้าแก้อวตาร) · คืน null = ยังไม่ครบ
function mergeAvatar(sent, old) {
  const next = overlayAvatar(sent, old);
  return isAvatarComplete(next) ? next : null;
}

// ---------- อวตารอัตโนมัติ (เจ้าของ 2026-12-06: พี่ทุกคนในบ้าน รวมผู้ดูแล ต้องมีอวตารเสมอ) ----------
// รูปชุดของอวตาร: ต้องตรงกับ avatarPresets ใน web/lib/client/avatars.ts (มีเทสคุม)
// และตรงกับรายการใน backfill-avatars.sql
const AVATAR_PRESET_KEYS = Object.freeze([
  "fox", "panda", "tiger", "frog", "octopus", "owl", "whale", "unicorn", "bee", "turtle", "penguin", "rabbit",
]);

// "พี่1000" … "พี่9999"
const AUTO_AVATAR_NAMES = Object.freeze(Array.from({ length: 9000 }, (_, i) => `พี่${1000 + i}`));

// เติมเฉพาะช่องที่ว่าง ของที่เลือกไว้แล้วไม่แตะ · taken = ชื่อที่มีคนใช้ในบ้าน (ตัวพิมพ์เล็ก)
// random(n) = จำนวนเต็ม 0 ถึง n-1 (ส่งเข้ามาเพื่อให้เทสกำหนดผลได้)
function fillAvatar(avatar, taken, random) {
  const next = { ...avatar };
  if (!next.avatarKey && !next.avatarUrl) next.avatarKey = AVATAR_PRESET_KEYS[random(AVATAR_PRESET_KEYS.length)];
  if (!next.avatarName) {
    const free = AUTO_AVATAR_NAMES.filter((name) => !taken.has(name));
    if (free.length === 0) throw new Error("ชื่ออวตารอัตโนมัติของบ้านนี้หมดแล้ว");
    next.avatarName = free[random(free.length)];
  }
  return next;
}

// ใครต้องมีอวตาร: พี่ทุกคนในบ้าน ไม่ว่าอยู่กล่องไหน (ผู้สังเกตการณ์ที่เดิมเป็นพี่ด้วย)
const isSeniorMember = (m) => baseRoleOf(m) === "SENIOR";

// ============================================================
// 3) สิทธิ์สวมรอย
// ============================================================
const GRANT_DURATION_MS = 24 * HOUR_MS; // ใช้ได้ 24 ชม. นับจากตอนพี่เจ้าของอนุญาต
const PENDING_TTL_MS = 48 * HOUR_MS; // คำขอที่ไม่มีคนตอบ หมดอายุใน 48 ชม.

const grantExpiresAt = (acceptedAt) => new Date(acceptedAt.getTime() + GRANT_DURATION_MS);

// ใช้ได้จริง "ตอนนี้": ACTIVE + ยังไม่ครบเวลา + ยังไม่เฉลย (ครบพอดี = หมด) ต้องเช็กทุกครั้งที่อ่าน/ส่ง
const isGrantActive = (grant, pool, now) =>
  grant.status === "ACTIVE" &&
  grant.expiresAt != null &&
  now.getTime() < grant.expiresAt.getTime() &&
  !isRevealed(pool, now);

const isPendingExpired = (grant, now) =>
  grant.status === "PENDING" && now.getTime() >= grant.requestedAt.getTime() + PENDING_TTL_MS;

// สถานะที่ใช้แสดง (ในฐานข้อมูลอาจยังเป็น ACTIVE ทั้งที่หมดแล้ว เพราะไม่มี job คอยลบ)
function grantComputedStatus(grant, pool, now) {
  switch (grant.status) {
    case "PENDING":
      if (isRevealed(pool, now)) return "ENDED_BY_REVEAL";
      return isPendingExpired(grant, now) ? "EXPIRED" : "PENDING";
    case "ACTIVE":
      if (isRevealed(pool, now)) return "ENDED_BY_REVEAL";
      return isGrantActive(grant, pool, now) ? "ACTIVE" : "EXPIRED";
    case "DECLINED":
      return "DECLINED";
    default:
      return "ENDED";
  }
}

// คำขอ/สิทธิ์ที่ส่งให้พี่ (เจ้าของคู่ หรือคนขอ) ดู
// row.senior / row.junior / row.impersonator = ข้อมูลคน (memberId, realName, nickname, photoKey, photoUrl)
function grantView(row, viewerId, pool, now) {
  const status = grantComputedStatus(row, pool, now);
  const isGranter = row.seniorId === viewerId;
  const endReason =
    row.endReason ?? (status === "EXPIRED" ? "EXPIRED" : status === "ENDED_BY_REVEAL" ? "REVEAL" : null);
  const iso = (date) => (date ? date.toISOString() : null);
  return {
    id: row.id,
    poolId: row.poolId,
    pairingId: row.pairingId,
    myPart: isGranter ? "GRANTER" : "IMPERSONATOR",
    status,
    endReason,
    requestedAt: iso(row.requestedAt),
    acceptedAt: iso(row.acceptedAt),
    expiresAt: iso(row.expiresAt),
    endedAt: iso(row.endedAt),
    // คนสวมรอยรู้เลขห้องเฉพาะตอนที่ใช้ได้จริง
    roomId: isGranter || status === "ACTIVE" ? row.roomId : null,
    avatar: avatarOf(row.senior),
    senior: person(row.senior),
    junior: person(row.junior),
    impersonator: person(row.impersonator),
  };
}

// ============================================================
// 4) ใครเห็นอะไร (ข้อมูลที่ห้ามเห็น "ไม่ถูกส่งออกเลย" ไม่ใช่แค่ซ่อนในหน้าเว็บ)
// ============================================================

// ---------- บทบาท กับ สิทธิ์ (เจ้าของ 2026-12-05) ----------
// role      = กล่องที่อยู่ตอนนี้: SENIOR / JUNIOR / OBSERVER (ใช้แสดงผล และใช้ตอนจับคู่)
// baseRole  = บทบาทเดิม (จากรหัสที่เข้าบ้าน) ผู้สังเกตการณ์ย้ายกลับกล่องยังไม่จับคู่ได้เป็นบทบาทนี้
// rights    = "สิทธิ์จริง" ตอนนี้ ใช้ตัดสินว่าทำอะไร/เห็นอะไรได้
const baseRoleOf = (m) => (m.role === "OBSERVER" ? (m.baseRole ?? "SENIOR") : m.role);

// เริ่มกิจกรรมแล้ว (รวมเฉลยแล้ว) คนที่ไม่มีคู่ = สิทธิ์เท่าผู้สังเกตการณ์ทุกอย่าง
// ไม่ได้ส่ง hasPair มา = ถือว่าไม่มีคู่ (พลาดไปทางปิดสิทธิ์ ดีกว่าเปิดเกิน)
const effectiveRole = (m, phase) => (phase !== "UPCOMING" && !m.hasPair ? "OBSERVER" : m.role);
const withRights = (m, pool, now) => ({ ...m, rights: effectiveRole(m, poolPhase(pool, now)) });

// ทุกด่านถามที่นี่ · ตัวที่โหลดมาจากฐานข้อมูลต้องผ่าน withRights ก่อนเสมอ (ดู guards.findMembership)
const rightsOf = (m) => m.rights ?? m.role;

// โพสต์/ภารกิจแบบ MISSION เห็นเฉพาะพี่ที่ยังอยู่ในบ้าน
const canSeeMissions = (member) => rightsOf(member) === "SENIOR" && (member.status ?? "ACTIVE") === "ACTIVE";

// เงื่อนไขชนิดโพสต์ที่ต้องใส่ใน WHERE ของฟีด
const postKindFilter = (member) => (canSeeMissions(member) ? {} : { kind: "NORMAL" });

// โพสต์ธรรมดาได้ทุกคน (ผู้สังเกตการณ์ด้วย เจ้าของ 2026-12-05) · โพสต์ภารกิจเฉพาะพี่
const canPost = (member, kind) => kind === "NORMAL" || rightsOf(member) === "SENIOR";

// ตัวเองเห็นเสมอ · น้องดูคะแนนพี่ก่อนเฉลยไม่ได้ ("??")
function canSeeScore(viewer, target, revealed) {
  if (viewer.id === target.id) return true;
  return rightsOf(viewer) === "JUNIOR" && target.role === "SENIOR" ? revealed : true;
}

// กระดานอันดับคือคะแนนของพี่ จึงใช้หลักเดียวกัน
const canSeeLeaderboard = (viewer, revealed) => rightsOf(viewer) !== "JUNIOR" || revealed;

// อวตารพี่คนอื่น: พี่ด้วยกันและผู้ดูแลเห็น · น้อง/ผู้ชมเห็นหลังเฉลย · ของตัวเองเห็นเสมอ
// ผู้ดูแลที่เดิมเป็นน้อง (ถูกตั้งตอนอยู่กล่องผู้ชม) ไม่นับ: น้องต้องไม่เห็นก่อนเฉลย
const canSeeAvatarOf = (viewer, target, revealed) =>
  viewer.id === target.id ||
  rightsOf(viewer) === "SENIOR" ||
  (Boolean(viewer.isAdmin) && baseRoleOf(viewer) !== "JUNIOR") ||
  revealed;

// ตารางคู่ทั้งบ้าน: ผู้ดูแลเท่านั้น จนกว่าจะเฉลย
const canSeePairingTable = (viewer, revealed) => Boolean(viewer.isAdmin) || revealed;

// "พี่คนนี้ดูแลน้องคนไหน": พี่ด้วยกันและผู้ดูแลเห็น · คนอื่นเห็นหลังเฉลย
const canSeeJuniorsOf = (viewer, revealed) => revealed || rightsOf(viewer) === "SENIOR" || Boolean(viewer.isAdmin);

// ชื่ออวตารห้ามตรงกับชื่อจริง/ชื่อเล่นของใครในบ้าน (ไม่งั้นน้องรู้ทันที) · people = [{ realName, nickname }]
function avatarNameReveals(avatarName, people) {
  const wanted = avatarName.trim().toLowerCase();
  return people.some((p) => [p.realName, p.nickname].some((name) => name.trim().toLowerCase() === wanted));
}

// โปรไฟล์จริงแบบย่อ
const person = (row) => ({
  memberId: row.memberId,
  realName: row.realName,
  nickname: row.nickname,
  photoKey: row.photoKey,
  photoUrl: row.photoUrl, // ตามกติกาเดียวกับ photoKey เสมอ: ส่งออกคู่กันทุกที่
});

// สมาชิกในรายชื่อ: row = { id, role, baseRole, isAdmin, avatarName, avatarKey, realName, nickname, photoKey }
function memberView(row, viewer, revealed) {
  const showAvatar = row.role === "SENIOR" && canSeeAvatarOf(viewer, row, revealed);
  return {
    id: row.id,
    role: row.role,
    baseRole: baseRoleOf(row),
    isAdmin: Boolean(row.isAdmin),
    isMe: row.id === viewer.id,
    // ใส่เมื่อ route ส่งแถวที่ผ่าน withRights มา · หน้าเว็บใช้กรองรายชื่อให้น้องทาย (พี่ที่เป็น OBSERVER ไม่เป็นเป้า)
    ...(row.rights ? { effectiveRole: row.rights } : {}),
    realName: row.realName,
    nickname: row.nickname,
    photoKey: row.photoKey,
    photoUrl: row.photoUrl,
    ...(showAvatar ? avatarOf(row) : NO_AVATAR),
  };
}

// "ตัวฉันในบ้านนี้" (อวตารเป็นของพี่เท่านั้น)
const myMemberView = (m) => ({
  id: m.id,
  poolId: m.poolId,
  role: m.role,
  baseRole: baseRoleOf(m),
  effectiveRole: rightsOf(m), // หน้าเว็บใช้ตัวนี้ตัดสินว่าจะโชว์ปุ่มอะไร
  isPaired: Boolean(m.hasPair), // มีคู่อยู่ = กดย้ายกล่องเองไม่ได้
  isAdmin: Boolean(m.isAdmin),
  ...(m.role === "SENIOR" ? avatarOf(m) : NO_AVATAR),
  joinedAt: m.joinedAt.toISOString(),
});

// พี่ที่ยังไม่ตั้งอวตาร ต้องตั้งก่อนใช้งาน (มีชื่อ = มีรูปแล้วเสมอ ดู mergeAvatar)
// ปกติไม่มีทางเกิดแล้วเพราะระบบเติมให้ (avatars.js) เก็บไว้กันข้อมูลเก่า
const needsAvatar = (m) => rightsOf(m) === "SENIOR" && !m.avatarName;

const poolView = (p, now) => ({
  id: p.id,
  name: p.name,
  description: p.description,
  startAt: p.startAt.toISOString(),
  endAt: p.endAt.toISOString(),
  phase: poolPhase(p, now),
  createdAt: p.createdAt.toISOString(),
});

// ============================================================
// 5) ใครนั่งตรงไหนในห้องแชท
// ============================================================
// room = { id, poolId, type: "PAIR"|"DIRECT"|"AVATAR", closedAt,
//          pool: { startAt, endAt },
//          pairing: { id, seniorId, juniorId, senior: {คน + อวตาร}, junior: {คน} } | null,
//          avatarDuo: { seniorId, juniorId, senior: {คน + อวตาร}, junior: {คน}, pairedNow } | null,  ← ห้อง AVATAR
//          members: [ {คน + role, status} ] }   ← สมาชิกห้อง (คนสวมรอยไม่อยู่ในนี้)
// grants = สิทธิ์ ACTIVE ของคู่ = [ { id, pairingId, impersonatorId, status, expiresAt, impersonator: {คน} } ]
//
// คืน null = เข้าไม่ได้ (route ตอบ 404 เหมือน "ไม่มีห้อง")
// ห้องคู่ (PAIR): น้อง = JUNIOR · พี่เจ้าของ = SENIOR · พี่ที่มีสิทธิ์สวมรอยใช้ได้ตอนนี้ = IMPERSONATOR
// ห้องตัวจริง (DIRECT): เฉพาะ 2 คนในห้อง และอีกฝ่ายต้องยังอยู่ในบ้าน
// สิทธิ์ผู้สังเกตการณ์: มีห้องตัวจริงได้ · ห้องคู่เหลือแค่ประวัติของคู่เก่าตัวเอง (อ่านอย่างเดียว) · สวมรอยไม่ได้
// ห้องอวตาร (AVATAR): พี่ใช้อวตารคุยกับน้องที่ไม่ใช่คู่ (เจ้าของ 2026-12-06) · ใครเป็นพี่/น้องดูจากกุญแจห้อง
// ไม่ดูบทบาทตอนนี้ (ออกแล้วกลับเข้าอีกบทบาทได้) · ไม่มีคนสวมรอย · ฝั่งน้องถูกซ่อนตัวจริงด้วยโค้ดชุดเดียวกับห้องคู่

// เปิดห้องอวตารได้ไหม (null = ได้) · target = { role } ของคนที่ยังอยู่ในบ้าน
// ผู้เปิด = พี่ที่มีสิทธิ์พี่ตอนนี้และตั้งอวตารแล้ว · เฉลยแล้ว = จบเกม · เป้า = คนที่อยู่ในบทบาทน้อง
function avatarOpenBlock(me, target, pool, now) {
  if (rightsOf(me) !== "SENIOR") return "NOT_SENIOR";
  if (!me.avatarName) return "NO_AVATAR";
  if (isRevealed(pool, now)) return "REVEALED";
  return target.role === "JUNIOR" ? null : "TARGET_NOT_JUNIOR";
}

// ทำไมห้องอวตารส่งไม่ได้ตอนนี้ (null = ส่งได้) คิดตอนอ่าน/ส่งทุกครั้ง
// ⚠️ ฝั่งน้องต้อง "ไม่เปลี่ยนตามสถานะของพี่" (พี่ออกจากบ้าน/ไม่มีคู่) ไม่งั้นน้องเอาไปเทียบกับรายชื่อแล้วรู้ว่าเป็นใคร
function avatarRoomBlock(room, seat, now) {
  const { senior, junior, pairedNow } = room.avatarDuo;
  if (pairedNow) return "NOW_PAIRED";
  if (junior.status !== "ACTIVE" || junior.role !== "JUNIOR") return "UNAVAILABLE";
  if (seat !== "SENIOR") return null;
  const phase = poolPhase(room.pool, now);
  return senior.status === "ACTIVE" && effectiveRole(senior, phase) === "SENIOR" ? null : "UNAVAILABLE";
}

function seatFor(room, member, grants, now) {
  const rights = rightsOf(member);
  const isRoomMember = room.members.some((m) => m.memberId === member.id);

  if (room.type === "DIRECT") {
    if (!isRoomMember) return null;
    const other = room.members.find((m) => m.memberId !== member.id);
    if (!other || other.status !== "ACTIVE") return null;
    return { kind: "DIRECT", room, meId: member.id, other };
  }

  if (room.type === "AVATAR") {
    const duo = room.avatarDuo;
    const seat = member.id === duo?.seniorId ? "SENIOR" : member.id === duo?.juniorId ? "JUNIOR" : null;
    if (!isRoomMember || !seat) return null;
    return { kind: "AVATAR", room, meId: member.id, seat, grant: null, block: avatarRoomBlock(room, seat, now) };
  }

  const { pairing } = room;
  if (!pairing) return null;
  const live = grants.filter((g) => g.pairingId === pairing.id && isGrantActive(g, room.pool, now));
  const base = { kind: "PAIR", room, meId: member.id };
  if (isRoomMember) {
    if (rights === "OBSERVER" && !room.closedAt) return null;
    // น้องไม่มีทางได้ข้อมูลสิทธิ์สวมรอย
    if (member.id === pairing.juniorId) return { ...base, seat: "JUNIOR", grant: null };
    return { ...base, seat: "SENIOR", grant: live[0] ?? null };
  }
  const mine = live.find((g) => g.impersonatorId === member.id);
  if (!mine || rights !== "SENIOR" || room.closedAt) return null;
  return { ...base, seat: "IMPERSONATOR", grant: mine };
}

// กระซิบ: คนสวมรอยไม่เคยได้เห็น (route ต้องกรองในคำสั่ง SQL)
const canReadWhispers = (access) => !(access.kind === "PAIR" && access.seat === "IMPERSONATOR");

// กระซิบส่งได้ไหม: มีเฉพาะห้องคู่ (ห้องตัวจริงและห้องอวตารไม่มี) · คนสวมรอยส่งกระซิบไม่ได้
const canWhisperIn = (access) => access.kind === "PAIR" && access.seat !== "IMPERSONATOR";

// ทำไมส่งข้อความไม่ได้ (null = ส่งได้) · คุยได้ตั้งแต่ก่อนเริ่มกิจกรรม (เจ้าของ 2026-12-05)
// ห้องของคู่ที่จบแล้ว อ่านได้อย่างเดียว · ห้องอวตารดู avatarRoomBlock
const sendBlock = (access) => (access.room.closedAt ? "ROOM_CLOSED" : (access.block ?? null));

// สองคนที่ห้องแบบ "อวตารพี่ ↔ น้อง" ผูกไว้: ห้องคู่ = คู่ · ห้องอวตาร = สองคนในกุญแจห้อง
const duoOf = (room) => room.pairing ?? room.avatarDuo;

// หัวห้อง: คุยกับใคร และทำอะไรได้ (access = ผลจาก seatFor)
function roomView(access, now) {
  const { room } = access;
  const canSend = sendBlock(access) === null;
  if (access.kind === "DIRECT") {
    return {
      id: room.id,
      poolId: room.poolId,
      type: "DIRECT",
      pairingId: null,
      mySeat: "SENIOR", // ของฉันอยู่ฝั่งขวาเสมอ (ดู directMessageView)
      counterpartRole: baseRoleOf(access.other),
      avatar: NO_AVATAR,
      // effectiveRole = สิทธิ์ตอนนี้ของอีกฝ่าย · หน้าเว็บซ่อนกระเป๋าภารกิจเมื่อฝ่ายใดไม่ใช่ SENIOR
      counterpart: { as: "MEMBER", ...person(access.other), effectiveRole: effectiveRole(access.other, poolPhase(room.pool, now)) },
      closed: false,
      canSend,
      canWhisper: false,
    };
  }

  const { seat, grant } = access;
  const { senior, junior } = duoOf(room);
  const avatar = avatarOf(senior);
  const isJunior = seat === "JUNIOR";
  return {
    ...(grant
      ? {
          grant: {
            id: grant.id,
            expiresAt: grant.expiresAt.toISOString(),
            ...(seat === "SENIOR" ? { impersonator: person(grant.impersonator) } : {}),
          },
        }
      : {}),
    id: room.id,
    poolId: room.poolId,
    type: access.kind, // PAIR หรือ AVATAR
    pairingId: isJunior ? null : (room.pairing?.id ?? null),
    mySeat: seat,
    avatar,
    // น้องคุยกับ "อวตาร" · ฝั่งพี่เห็นน้องตัวจริง
    counterpart: isJunior ? { as: "AVATAR", ...avatar } : { as: "MEMBER", ...person(junior) },
    // ตัวจริงของพี่ให้น้องเห็นหลังเฉลยเท่านั้น
    ...(isJunior && isRevealed(room.pool, now) ? { revealedSenior: person(senior) } : {}),
    closed: access.kind === "AVATAR" ? !canSend : room.closedAt !== null,
    ...(access.block ? { blocked: access.block } : {}),
    canSend,
    canWhisper: canSend && canWhisperIn(access),
  };
}

// รายการห้อง: ห้องที่ยังเปิดก่อน แล้วตามข้อความล่าสุด
const compareRooms = (a, b) =>
  Number(a.closed) - Number(b.closed) || (b.lastMessage?.id ?? 0) - (a.lastMessage?.id ?? 0) || a.id - b.id;

// ============================================================
// 6) ซ่อนผู้ส่งจริงก่อนวันเฉลย — ข้อความทุกอันที่ส่งออกต้องผ่าน messageView ที่นี่
// ============================================================
// row = { id, roomId, senderId, grantId, kind, isWhisper, body, createdAt,
//         sender: {คน}, mission: null | { ...ข้อมูลการ์ดภารกิจ, authorId, owner: {คน} } }
// ฐานข้อมูลเก็บผู้ส่งจริงเสมอ ที่นี่เป็นคนตัดสินว่าผู้อ่านคนนี้ได้รู้แค่ไหน
function messageView(row, access, now) {
  if (access.kind === "DIRECT") return directMessageView(row, access.meId, bothHaveSeniorRights(access.room, now));

  const { pool } = access.room;
  const duo = duoOf(access.room);
  const revealed = isRevealed(pool, now);
  const isMine = row.senderId === access.meId;
  const base = {
    id: row.id,
    roomId: row.roomId,
    kind: row.kind,
    body: row.body,
    isWhisper: Boolean(row.isWhisper),
    createdAt: row.createdAt.toISOString(),
    isMine,
  };
  // ฝั่งน้อง = น้องพิมพ์เอง · นอกนั้นคือฝั่งพี่ (พี่เจ้าของ หรือคนสวมรอย) ซึ่งแสดงเป็นอวตารเสมอ
  if (row.senderId === duo.juniorId && row.grantId === null) {
    return { ...base, side: "JUNIOR", sender: { as: "MEMBER", ...person(row.sender) } };
  }
  const view = { ...base, side: "SENIOR", sender: { as: "AVATAR", ...avatarOf(duo.senior) } };
  // ป้าย "สวมรอย": พี่เจ้าของเห็นเสมอ · คนสวมรอยเห็นเฉพาะของตัวเอง · น้องเห็นหลังเฉลย
  const mayKnow = access.seat === "SENIOR" || (access.seat === "IMPERSONATOR" && isMine) || revealed;
  if (row.grantId !== null && mayKnow) view.impersonatedBy = person(row.sender);
  if (access.seat === "JUNIOR" && revealed) view.realSender = person(row.sender);
  return view;
}

// ภารกิจทำกันได้เมื่อทั้งสองฝ่ายมีสิทธิ์พี่ตอนนี้ (ผู้สังเกตการณ์ไม่มีปุ่มภารกิจ เจ้าของ 2026-12-05)
const bothHaveSeniorRights = (room, now) =>
  room.members.every((m) => effectiveRole(m, poolPhase(room.pool, now)) === "SENIOR");

// ห้องตัวจริง: ไม่มีอะไรต้องซ่อน · ของฉัน = ฝั่ง "SENIOR" (ขวา) ของอีกฝ่าย = "JUNIOR"
function directMessageView(row, viewerId, missionsOpen) {
  const isMine = row.senderId === viewerId;
  const m = row.mission;
  const card =
    row.kind === "MISSION_CARD" && m
      ? {
          missionId: m.id,
          postId: m.postId,
          title: m.title,
          tag: m.tag,
          status: m.status,
          body: m.postBody,
          imageUrl: m.postImageUrl, // เห็นได้เท่ากับ body เสมอ
          createdAt: m.postCreatedAt.toISOString(),
          owner: person(m.owner),
          doerId: m.doerId,
          // ปุ่ม "ตอบรับ": เฉพาะเจ้าของ ตอนภารกิจยังว่าง (แท็กปลอมตัวใช้การขอสวมรอยแทน)
          canAccept: missionsOpen && viewerId === m.authorId && m.status === "OPEN" && m.tag !== "IMPERSONATE",
          acceptDoerId: row.senderId,
        }
      : undefined;
  return {
    id: row.id,
    roomId: row.roomId,
    kind: row.kind,
    body: row.body,
    isWhisper: false,
    createdAt: row.createdAt.toISOString(),
    isMine,
    side: isMine ? "SENIOR" : "JUNIOR",
    sender: { as: "MEMBER", ...person(row.sender) },
    ...(card ? { card } : {}),
  };
}

// ============================================================
// 7) คะแนนวิบากกรรม คำใบ้ อันดับ
// ============================================================
// ⚠️ ตารางแต้มเป็น "ร่าง" เจ้าของเป็นคนเคาะ แก้ที่นี่ที่เดียว (spec หัวข้อ 7)
// points = แต้มต่อครั้ง · dailyCap = จำนวนครั้งสูงสุดต่อวัน (วันตามเวลาไทย)
const KARMA_RULES = {
  MESSAGE: { points: 1, dailyCap: 10 }, // กระซิบไม่นับ
  POST: { points: 2, dailyCap: 3 },
  MISSION_GIVER: { points: 25, dailyCap: 2 },
  MISSION_DOER: { points: 25, dailyCap: 2 },
  IMPERSONATOR: { points: 10, dailyCap: 1 },
  GRANTER: { points: 10, dailyCap: 1 },
};
const KARMA_TYPES = Object.keys(KARMA_RULES);
const BASIC_TYPES = ["MESSAGE", "POST"]; // น้องกับผู้สังเกตการณ์ได้เฉพาะแชทกับโพสต์ · ภารกิจ/สวมรอยเป็นของพี่

const maxPerDay = (type) => KARMA_RULES[type].points * KARMA_RULES[type].dailyCap;

// countedToday = จำนวนครั้งของชนิดนี้ที่คนนี้ได้ไปแล้ววันนี้
function canEarn({ type, countedToday, phase, role, isWhisper }) {
  if (isWhisper) return { ok: false, reason: "WHISPER" };
  // ได้แต้มเฉพาะตอนกิจกรรมดำเนินอยู่ · ข้อความก่อนเริ่มส่งได้แต่ไม่นับ (เจ้าของ 2026-12-05)
  if (phase !== "RUNNING") return { ok: false, reason: "PHASE" };
  if (role !== "SENIOR" && !BASIC_TYPES.includes(type)) {
    return { ok: false, reason: "ROLE" };
  }
  if (countedToday >= KARMA_RULES[type].dailyCap) return { ok: false, reason: "CAP" };
  return { ok: true, points: KARMA_RULES[type].points };
}

// กันปั่นแต้มภารกิจ: เจ้าของ+คนทำคู่เดิม ได้วันละครั้ง
const missionPairAlreadyCounted = (todayPairs, pair) =>
  todayPairs.some((p) => p.giverId === pair.giverId && p.doerId === pair.doerId);

// คำใบ้ระดับ 1 ปลดที่ 50 แต้ม ระดับ 2 ที่ 100 (คะแนนของน้องเอง) · หลังเฉลยปลดหมด
const HINT_THRESHOLDS = { 1: 50, 2: 100 };
const hintUnlocked = (level, score, revealed) => revealed || score >= HINT_THRESHOLDS[level];

// คำใบ้ที่น้องได้รับ: ยังล็อกอยู่ = "ไม่มีข้อความและรูปในคำตอบเลย" (เปิด DevTools ก็ไม่เห็น)
// hint = { body, imageUrl } ที่พี่เขียน · null = ยังไม่เขียน
function juniorHintView(level, hint, score, revealed) {
  const unlocked = hintUnlocked(level, score, revealed);
  return {
    level,
    threshold: HINT_THRESHOLDS[level],
    written: hint !== null,
    unlocked,
    ...(unlocked && hint?.body != null ? { body: hint.body } : {}),
    ...(unlocked && hint?.imageUrl != null ? { imageUrl: hint.imageUrl } : {}),
  };
}

// ฝั่งพี่คนเขียน เห็นข้อความตัวเองเสมอ + รู้ว่าน้องเปิดอ่านได้แล้วหรือยัง
const seniorHintView = (level, hint, score, revealed) => ({
  level,
  threshold: HINT_THRESHOLDS[level],
  written: hint !== null,
  unlocked: hintUnlocked(level, score, revealed),
  body: hint?.body ?? null,
  imageUrl: hint?.imageUrl ?? null,
});

// คะแนนเท่ากันได้อันดับเดียวกัน อันดับถัดไปข้าม (1, 2, 2, 4) · ในกลุ่มเสมอเรียงตาม id
function rankByScore(rows) {
  const sorted = [...rows].sort((a, b) => b.score - a.score || a.id - b.id);
  let rank = 0;
  return sorted.map((row, i) => {
    if (i === 0 || row.score < sorted[i - 1].score) rank = i + 1;
    return { ...row, rank };
  });
}

// ============================================================
// 8) ขั้นตอนภารกิจ (state machine)
// ============================================================
const MISSION_STATUSES = ["OPEN", "ACCEPTED", "SUBMITTED", "CONFIRMED", "CANCELLED"];
const MISSION_COMMANDS = ["interest", "accept", "submit", "confirm", "cancel"];

// จากสถานะ → คำสั่ง → สถานะถัดไป (CONFIRMED / CANCELLED จบแล้ว)
const MISSION_TRANSITIONS = {
  OPEN: { interest: "OPEN", accept: "ACCEPTED", cancel: "CANCELLED" },
  ACCEPTED: { submit: "SUBMITTED", cancel: "CANCELLED" },
  SUBMITTED: { confirm: "CONFIRMED", cancel: "CANCELLED" },
  CONFIRMED: {},
  CANCELLED: {},
};
// OWNER = เจ้าของโพสต์ · DOER = คนที่ถูกเลือกทำ · OTHER = พี่คนอื่นในบ้าน
const MISSION_ACTORS = {
  interest: ["OTHER"],
  accept: ["OWNER"],
  submit: ["DOER"],
  confirm: ["OWNER"],
  cancel: ["OWNER", "DOER"],
};
const nextMissionStatus = (status, command) => MISSION_TRANSITIONS[status][command] ?? null;

// คนกดเป็นใครของภารกิจนี้ · mission = { authorId, doerId }
const missionActor = (mission, memberId) =>
  mission.authorId === memberId ? "OWNER" : mission.doerId === memberId ? "DOER" : "OTHER";

// ภารกิจตามผู้ดู: เฉพาะเจ้าของเห็นรายชื่อคนที่กดสนใจ (candidates)
// row = { ...คอลัมน์ภารกิจ, body, createdAt, authorId, owner: คน, doer: คน|null, interested: [คน] }
function missionView(row, viewerId) {
  const isOwner = row.authorId === viewerId;
  const iso = (date) => (date ? date.toISOString() : null);
  return {
    id: row.id,
    postId: row.postId,
    title: row.title,
    tag: row.tag,
    status: row.status,
    body: row.body,
    imageUrl: row.imageUrl,
    createdAt: row.createdAt.toISOString(),
    owner: person(row.owner),
    doer: row.doer ? person(row.doer) : null,
    isOwner,
    isDoer: row.doerId === viewerId,
    iAmInterested: row.interested.some((p) => p.memberId === viewerId),
    interestCount: row.interested.length,
    ...(isOwner ? { candidates: row.interested.map(person) } : {}),
    acceptedAt: iso(row.acceptedAt),
    submittedAt: iso(row.submittedAt),
    confirmedAt: iso(row.confirmedAt),
    cancelledAt: iso(row.cancelledAt),
  };
}
const canIssue = (command, actor) => MISSION_ACTORS[command].includes(actor);

// ============================================================
// 9) จับคู่
// ============================================================
// เลิกคู่แล้วต้องเก็บประวัติไหม: เริ่มกิจกรรมแล้ว = เก็บเสมอ · ก่อนเริ่ม = เก็บเมื่อเคยคุยกันแล้ว (เจ้าของ 2026-12-05)
// ไม่เก็บ = ลบคู่ทิ้งได้เพราะไม่มีอะไรหาย
const keepsPairHistory = (phase, hasMessages) => phase !== "UPCOMING" || hasMessages;

// พี่ออกจากบ้านแล้วชื่อ/รูปอวตารยังต้องเก็บไว้ไหม: ถ้ายังมีห้องคู่เก่าแสดงอวตารนี้อยู่ ต้องเก็บ
// (และชื่อนั้นต้องไม่ถูกคนอื่นเอาไปใช้ ไม่งั้นน้องเข้าใจว่าเป็นพี่คนเดิม)
const keepsAvatarOnLeave = (phase, hasPairRoom) => phase !== "UPCOMING" || hasPairRoom;

// สุ่มจับคู่ (รับตัวสุ่มเป็นพารามิเตอร์ ให้เทสใช้ seed ได้)
// Fisher–Yates · คืนอาร์เรย์ใหม่ ไม่แก้ของเดิม
function shuffle(items, rng = randomInt) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// สุ่มลำดับทั้งสองฝั่ง แล้วแจกน้องทีละคนให้พี่ที่มีน้องน้อยที่สุด
// juniorIds = เฉพาะน้องที่ยังไม่มีคู่ · load = จำนวนน้องที่พี่มีอยู่แล้ว (คู่เดิมไม่ถูกแตะ)
// unpairedSeniors = พี่ที่ยังไม่มีน้องเลย
function randomPairing(seniorIds, juniorIds, rng = randomInt, load = new Map()) {
  const seniors = shuffle(seniorIds, rng);
  const juniors = shuffle(juniorIds, rng);
  if (seniors.length === 0) return { pairs: [], unpairedSeniors: [] };
  const total = new Map(seniors.map((id) => [id, load.get(id) ?? 0]));
  const pairs = juniors.map((juniorId) => {
    const seniorId = seniors.reduce((best, id) => (total.get(id) < total.get(best) ? id : best));
    total.set(seniorId, total.get(seniorId) + 1);
    return { seniorId, juniorId };
  });
  return { pairs, unpairedSeniors: seniors.filter((id) => total.get(id) === 0) };
}

module.exports = {
  // 1
  HOUR_MS, addHours, revealTime, isRevealed, poolPhase, bangkokDayKey, bangkokDayRange,
  // 2
  checkPoolDates, checkUnreveal,
  // 3
  GRANT_DURATION_MS, PENDING_TTL_MS, grantExpiresAt, isGrantActive, isPendingExpired, grantComputedStatus, grantView,
  // 4
  canSeeMissions, postKindFilter, canPost, canSeeScore, canSeeLeaderboard, canSeeAvatarOf,
  canSeePairingTable, canSeeJuniorsOf, avatarNameReveals,
  person, avatarOf, NO_AVATAR, isAvatarComplete, overlayAvatar, mergeAvatar, AVATAR_PRESET_KEYS, fillAvatar, isSeniorMember, memberView, myMemberView, needsAvatar, poolView,
  baseRoleOf, effectiveRole, withRights, rightsOf,
  // 5
  seatFor, avatarOpenBlock, canReadWhispers, canWhisperIn, sendBlock, roomView, compareRooms,
  // 6
  messageView, directMessageView,
  // 7
  KARMA_RULES, KARMA_TYPES, maxPerDay, canEarn, missionPairAlreadyCounted, HINT_THRESHOLDS, hintUnlocked, juniorHintView, seniorHintView, rankByScore,
  // 8
  MISSION_STATUSES, MISSION_COMMANDS, nextMissionStatus, canIssue, missionActor, missionView,
  // 9
  keepsPairHistory, keepsAvatarOnLeave, shuffle, randomPairing,
};
