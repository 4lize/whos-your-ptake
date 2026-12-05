// ข้อมูลเดโม: บ้านที่กำลังเล่น 1 บ้าน + บ้านที่เฉลยแล้ว 1 บ้าน (บัญชีอีเมล @demo.test เท่านั้น)
//   npm run seed                 สร้าง (มีอยู่แล้ว = ข้าม)
//   npm run seed -- --reset      ลบบ้านเดโมแล้วสร้างใหม่ (ข้อมูลของคนอื่นไม่ถูกแตะ)
//   SEED_DEMO_PASSWORD=... npm run seed   ตั้งรหัสผ่านเอง (ควรทำถ้าเว็บเปิดสาธารณะ)
// เวลาทุกอย่างนับย้อนจากตอนรัน และแต้มให้ผ่าน awardKarma ตัวจริง (กฎเดียวกับตอนเล่น)
require("dotenv").config({ quiet: true });

const bcrypt = require("bcryptjs");
const { pool: db, withTransaction } = require("./db");
const rules = require("./rules");
const { awardKarma } = require("./routes/karma");
const { ensureDirectRoom } = require("./routes/chat");
const { recordInterest } = require("./routes/missions");
const { generateJoinCode } = require("./routes/pools");

const DEMO_PASSWORD = "demo1234";
const DEMO_DOMAIN = "demo.test";
const RUNNING_POOL = "บ้านดาวตก (เดโม)";
const REVEALED_POOL = "บ้านไม้หอม (เดโม เฉลยแล้ว)";

// [ชื่อจริง, ชื่อเล่น, ใช้โชว์อะไร]
const PEOPLE = {
  ton: ["ธนกฤต ใจดี", "ต้น", "พี่ + ผู้ดูแลบ้าน (กดเฉลย, ดูตารางคู่, มีคนสนใจภารกิจรอตอบรับ)"],
  mew: ["มนัสวี สายลม", "มิว", "พี่ของฟ้าและบอส (เห็นป้ายสวมรอยในห้องของฟ้า)"],
  ploy: ["พิมพ์พลอย นาคทอง", "พลอย", "พี่ที่กำลังสวมรอยห้องฟ้า + มีคำขอสวมรอยรอตอบ + ภารกิจรอกดยืนยัน"],
  fah: ["ฟ้าใส เรืองชัย", "ฟ้า", "น้อง 48 แต้ม ส่งข้อความ 2 ครั้ง → ปลดคำใบ้ 1"],
  boss: ["ปิยะวัฒน์ วงศ์ดี", "บอส", "น้องที่ทายพี่เทคไว้แล้ว"],
  noey: ["ณัฐธิดา ทองคำ", "เนย", "น้อง (อยู่บ้านที่เฉลยแล้วด้วย)"],
  kwang: ["กัลยรัตน์ ภูผา", "กวาง", "น้อง (อยู่บ้านที่เฉลยแล้วด้วย)"],
  sun: ["ศุภกร คงมั่น", "ซัน", "น้องของต้น"],
  fon: ["ฝนทิพย์ พรหมมา", "ฝน", "ผู้ชม"],
};
const demoEmail = (who) => `${who}@${DEMO_DOMAIN}`;

const HOUR = rules.HOUR_MS;
const DAY = 24; // หน่วยเป็นชั่วโมง

// ---------- ตัวช่วย (ทุกตัวรับ conn = อยู่ใน transaction เดียวกัน) ----------

// INSERT แล้วคืน id ที่เพิ่งได้ · table/คอลัมน์เขียนในโค้ดเรา ค่าส่งผ่าน ?
async function insert(conn, table, row) {
  const [result] = await conn.query(`INSERT INTO ${table} SET ?`, [row]);
  return result.insertId;
}

// ลบเฉพาะบ้านเดโม จากตารางลูกขึ้นไปหาแม่ (ไม่พึ่ง cascade)
async function deletePools(conn, poolIds) {
  const members = "(SELECT id FROM pool_members WHERE pool_id IN (?))";
  const pairings = "(SELECT id FROM pairings WHERE pool_id IN (?))";
  const rooms = "(SELECT id FROM chat_rooms WHERE pool_id IN (?))";
  const posts = "(SELECT id FROM posts WHERE pool_id IN (?))";
  const statements = [
    "DELETE FROM karma_events WHERE pool_id IN (?)",
    `DELETE FROM guesses WHERE junior_id IN ${members}`,
    `DELETE FROM hints WHERE pairing_id IN ${pairings}`,
    `DELETE FROM messages WHERE room_id IN ${rooms}`,
    `DELETE FROM chat_room_members WHERE room_id IN ${rooms}`,
    "DELETE FROM chat_rooms WHERE pool_id IN (?)",
    "DELETE FROM impersonation_grants WHERE pool_id IN (?)",
    `DELETE FROM mission_interests WHERE mission_id IN (SELECT id FROM missions WHERE post_id IN ${posts})`,
    `DELETE FROM missions WHERE post_id IN ${posts}`,
    `DELETE FROM post_likes WHERE post_id IN ${posts}`,
    "DELETE FROM posts WHERE pool_id IN (?)",
    "DELETE FROM pairings WHERE pool_id IN (?)",
    "DELETE FROM join_codes WHERE pool_id IN (?)",
    "DELETE FROM pool_members WHERE pool_id IN (?)",
    "DELETE FROM pools WHERE id IN (?)",
  ];
  for (const statement of statements) await conn.query(statement, [poolIds]);
}

// members = [[ใคร, บทบาท, { isAdmin, avatar: [ชื่อ, รูป] }]]
async function createDemoPool(conn, users, { name, description, startAt, endAt, members }) {
  const admin = members.find(([, , extra]) => extra?.isAdmin);
  const poolId = await insert(conn, "pools", {
    name,
    description,
    start_at: startAt,
    end_at: endAt,
    created_by_id: users[admin[0]],
    created_at: startAt,
  });
  const codes = { SENIOR: generateJoinCode(), JUNIOR: generateJoinCode() };
  for (const [role, code] of Object.entries(codes)) await insert(conn, "join_codes", { pool_id: poolId, role, code });

  const ids = {};
  for (const [who, role, { isAdmin = false, avatar = [null, null] } = {}] of members) {
    ids[who] = await insert(conn, "pool_members", {
      pool_id: poolId,
      user_id: users[who],
      role,
      is_admin: isAdmin,
      avatar_name: avatar[0],
      avatar_key: avatar[1],
      joined_at: startAt,
    });
  }
  return { poolId, ids, info: { name, poolId, seniorCode: codes.SENIOR, juniorCode: codes.JUNIOR } };
}

async function pairUp(conn, poolId, seniorId, juniorId, at) {
  const pairingId = await insert(conn, "pairings", {
    pool_id: poolId,
    senior_id: seniorId,
    junior_id: juniorId,
    active_junior_id: juniorId,
    created_at: at,
  });
  const roomId = await insert(conn, "chat_rooms", { pool_id: poolId, type: "PAIR", pairing_id: pairingId, created_at: at });
  for (const memberId of [seniorId, juniorId]) await insert(conn, "chat_room_members", { room_id: roomId, member_id: memberId });
  return { pairingId, roomId, seniorId, juniorId };
}

// lines = [[ใครพูด, กี่ชั่วโมงก่อน, ข้อความ, กระซิบ?]] · ใครพูด: "senior" | "junior" | "impersonator"
// ใส่เรียงตามเวลา id จึงเรียงตามเวลาด้วย (หน้าแชทดึงข้อความใหม่ด้วย id) + ให้แต้มแบบเดียวกับตอนส่งจริง
async function chat(conn, poolId, pair, now, lines, grant) {
  let firstImpersonated = true;
  for (const [from, hoursAgo, body, isWhisper = false] of [...lines].sort((a, b) => b[1] - a[1])) {
    const at = new Date(now.getTime() - hoursAgo * HOUR);
    const impersonated = from === "impersonator";
    const senderId = from === "junior" ? pair.juniorId : impersonated ? grant.impersonatorId : pair.seniorId;
    const messageId = await insert(conn, "messages", {
      room_id: pair.roomId,
      sender_id: senderId,
      grant_id: impersonated ? grant.id : null,
      is_whisper: isWhisper,
      body,
      created_at: at,
    });
    const event = { poolId, now: at };
    await awardKarma(conn, { ...event, memberId: senderId, type: "MESSAGE", sourceId: messageId, isWhisper });
    if (impersonated && firstImpersonated) {
      firstImpersonated = false;
      await conn.query("UPDATE impersonation_grants SET first_used_at = ? WHERE id = ?", [at, grant.id]);
      await awardKarma(conn, { ...event, memberId: senderId, type: "IMPERSONATOR", sourceId: grant.id });
      await awardKarma(conn, { ...event, memberId: pair.seniorId, type: "GRANTER", sourceId: grant.id });
    }
  }
}

async function createPost(conn, poolId, authorId, body, at, kind = "NORMAL") {
  const postId = await insert(conn, "posts", { pool_id: poolId, author_id: authorId, kind, body, created_at: at });
  await awardKarma(conn, { poolId, memberId: authorId, type: "POST", sourceId: postId, now: at });
  return postId;
}

async function createMission(conn, poolId, { ownerId, title, body, tag, status, at, interested = [], doerId = null }) {
  const later = (hours) => new Date(at.getTime() + hours * HOUR);
  const postId = await createPost(conn, poolId, ownerId, body, at, "MISSION");
  const missionId = await insert(conn, "missions", {
    post_id: postId,
    title,
    tag,
    status,
    doer_id: doerId,
    accepted_at: doerId ? later(1) : null,
    submitted_at: status === "SUBMITTED" || status === "CONFIRMED" ? later(2) : null,
    confirmed_at: status === "CONFIRMED" ? later(3) : null,
    cancelled_at: status === "CANCELLED" ? later(2) : null,
    cancelled_by_id: status === "CANCELLED" ? ownerId : null,
  });
  if (status === "CONFIRMED") {
    const event = { poolId, sourceId: missionId, now: later(3) };
    await awardKarma(conn, { ...event, memberId: ownerId, type: "MISSION_GIVER" });
    await awardKarma(conn, { ...event, memberId: doerId, type: "MISSION_DOER" });
  }
  // ความสนใจยังไม่บันทึกตรงนี้: คืนไปให้ sendInterests ใส่เรียงตามเวลาทีหลัง
  const mission = { id: missionId, title, tag };
  return interested.map((memberId) => ({ mission, ownerId, memberId, now: later(0.5) }));
}

// กด "สนใจ" แบบเดียวกับ POST /missions/:id/interest → เปิดห้องตัวจริง + การ์ด ให้เจ้าของกดตอบรับได้
// เรียงเก่าก่อน: id ข้อความในห้องเดียวกันต้องไล่ตามเวลา
async function sendInterests(conn, poolId, interests) {
  for (const interest of [...interests].sort((a, b) => a.now - b.now)) {
    const { roomId } = await ensureDirectRoom(poolId, interest.memberId, interest.ownerId, conn);
    await recordInterest(conn, { ...interest, roomId });
  }
}

// เติมแต้ม "ประวัติย้อนหลัง" ให้ถึงเป้า เป็นข้อความละ 1 แต้มในวันเก่าๆ ไม่เกินเพดานต่อวัน
// source_id ติดลบ = ไม่ชนกับ id ข้อความจริง (ไม่งั้นข้อความใหม่อาจถูกนับว่า "ซ้ำ" แล้วไม่ได้แต้ม)
async function topUpScore(conn, poolId, memberId, target, now) {
  const [[{ total }]] = await conn.query("SELECT COALESCE(SUM(points), 0) AS total FROM karma_events WHERE member_id = ?", [
    memberId,
  ]);
  let need = target - total;
  if (need < 0) throw new Error(`seed: แต้มจริงเกินเป้า (${total} > ${target})`);
  const { points, dailyCap } = rules.KARMA_RULES.MESSAGE;
  let seq = 1;
  for (let daysAgo = 4; need > 0; daysAgo++) {
    if (daysAgo > 9) throw new Error("seed: เป้าแต้มสูงเกินกว่าที่เติมได้ใน 6 วัน");
    const at = new Date(now.getTime() - daysAgo * DAY * HOUR);
    const dayKey = rules.bangkokDayKey(at);
    const [[{ used }]] = await conn.query(
      "SELECT COUNT(*) AS used FROM karma_events WHERE member_id = ? AND type = 'MESSAGE' AND day_key = ?",
      [memberId, dayKey],
    );
    for (let i = used; i < dailyCap && need > 0; i++, need--) {
      await insert(conn, "karma_events", {
        pool_id: poolId,
        member_id: memberId,
        type: "MESSAGE",
        points,
        source_id: -(memberId * 1000 + seq++),
        day_key: dayKey,
        created_at: at,
      });
    }
  }
}

const addHint = (conn, pairingId, level, body) => insert(conn, "hints", { pairing_id: pairingId, level, body });
const addGuess = (conn, juniorId, seniorId) => insert(conn, "guesses", { junior_id: juniorId, guessed_senior_id: seniorId });

// ---------- บ้านที่กำลังเล่น ----------

async function seedRunningPool(conn, users, now) {
  const ago = (hours) => new Date(now.getTime() - hours * HOUR);
  const startAt = ago(10 * DAY);
  const { poolId, ids, info } = await createDemoPool(conn, users, {
    name: RUNNING_POOL,
    description: "บ้านตัวอย่างสำหรับลองเล่น: คุยกับพี่เทคผ่านอวตาร ทำภารกิจ และสะสมคะแนนวิบากกรรมก่อนวันเฉลย",
    startAt,
    endAt: ago(-20 * DAY),
    members: [
      ["ton", "SENIOR", { isAdmin: true, avatar: ["ขนมปังปิ้ง", "bee"] }],
      ["mew", "SENIOR", { avatar: ["เมฆน้อย", "whale"] }],
      ["ploy", "SENIOR", { avatar: ["ปิ่นโต", "rabbit"] }],
      ["fah", "JUNIOR"],
      ["boss", "JUNIOR"],
      ["noey", "JUNIOR"],
      ["kwang", "JUNIOR"],
      ["sun", "JUNIOR"],
      ["fon", "OBSERVER"],
    ],
  });

  const fah = await pairUp(conn, poolId, ids.mew, ids.fah, startAt);
  const boss = await pairUp(conn, poolId, ids.mew, ids.boss, startAt);
  const noey = await pairUp(conn, poolId, ids.ploy, ids.noey, startAt);
  const kwang = await pairUp(conn, poolId, ids.ploy, ids.kwang, startAt);
  const sun = await pairUp(conn, poolId, ids.ton, ids.sun, startAt);

  // สิทธิ์สวมรอย 3 แบบ: ใช้งานอยู่ / หมดอายุแล้ว / รอตอบ
  const grant = (pairingId, impersonatorId, fields) =>
    insert(conn, "impersonation_grants", { pool_id: poolId, pairing_id: pairingId, impersonator_id: impersonatorId, ...fields });
  const accepted = (pairingId, requested, acceptedAgo, expiresAgo) => ({
    status: "ACTIVE",
    active_pairing_id: pairingId,
    requested_at: ago(requested),
    responded_at: ago(acceptedAgo),
    accepted_at: ago(acceptedAgo),
    expires_at: ago(expiresAgo),
  });
  const activeId = await grant(fah.pairingId, ids.ploy, accepted(fah.pairingId, 3, 2, 2 - DAY));
  // หมดอายุแบบของจริง: แถวยังเป็น ACTIVE แต่เลยเวลาแล้ว (ระบบตัดสินตอนอ่าน ไม่มีงานเบื้องหลัง)
  const expiredId = await grant(boss.pairingId, ids.ton, accepted(boss.pairingId, 3 * DAY + 1, 3 * DAY, 2 * DAY));
  await grant(noey.pairingId, ids.ton, { requested_at: ago(1) });

  await chat(conn, poolId, fah, now, [
    ["senior", 30, "สวัสดีจ้าน้องเทค พี่คือเมฆน้อยนะ ยินดีที่ได้ดูแลกัน"],
    ["junior", 29, "สวัสดีค่ะพี่เมฆ หนูตื่นเต้นมาก อยากรู้แล้วว่าพี่เป็นใคร"],
    ["senior", 28, "ยังบอกไม่ได้หรอก เก็บแต้มให้ถึงแล้วจะได้คำใบ้นะ"],
    ["junior", 27, "ขอกระซิบนะคะ ช่วงนี้หนูเครียดเรื่องสอบกลางภาคมากเลย", true],
    ["senior", 26, "ไม่เป็นไรนะ มีอะไรเล่าได้ตลอด ข้อความกระซิบมีแค่เราสองคนที่เห็น", true],
    ["impersonator", 1.5, "วันนี้กินข้าวแล้วหรือยัง อย่าลืมพักบ้างนะ"],
    ["junior", 1, "กินแล้วค่ะ ข้าวมันไก่หน้าคณะ อร่อยมาก"],
    ["impersonator", 0.5, "ดีเลย ไว้มีของอร่อยจะฝากไปให้"],
  ], { id: activeId, impersonatorId: ids.ploy });
  await chat(conn, poolId, boss, now, [
    ["junior", 5 * DAY, "พี่ครับ พี่อยู่คณะเดียวกับผมไหม"],
    ["senior", 5 * DAY - 1, "ความลับ ลองเดาดูก่อน"],
    ["impersonator", 3 * DAY - 2, "เมื่อวานเห็นเดินผ่านโรงอาหารนะ โบกมือให้ในใจแล้ว"],
    ["junior", 3 * DAY - 3, "เฮ้ย พี่เห็นผมด้วย ตอนกี่โมงครับ"],
    ["impersonator", 3 * DAY - 4, "บอกเวลาก็รู้กันพอดีสิ"],
  ], { id: expiredId, impersonatorId: ids.ton });
  await chat(conn, poolId, noey, now, [
    ["senior", 4 * DAY, "น้องเทคจ๋า ชอบชานมหรือโกโก้"],
    ["junior", 4 * DAY - 1, "โกโก้ค่ะ หวานน้อย"],
    ["senior", 2 * DAY, "รับทราบ จดไว้แล้ว"],
  ]);
  await chat(conn, poolId, kwang, now, [
    ["junior", 2 * DAY, "พี่ปิ่นโตคะ มีเทคนิคอ่านหนังสือสอบไหมคะ"],
    ["senior", 2 * DAY - 2, "อ่านทีละบท แล้วลองสอนเพื่อนดู จำได้ดีกว่ามาก"],
  ]);
  await chat(conn, poolId, sun, now, [
    ["senior", DAY, "ซัน สู้ๆ กับงานกลุ่มนะ"],
    ["junior", DAY - 1, "ขอบคุณครับพี่ เดี๋ยวส่งรูปผลงานให้ดู"],
  ]);

  // โพสต์ธรรมดา
  await createPost(conn, poolId, ids.fah, "ร้านข้าวหลังมอเปิดใหม่ ใครไปลองแล้วมารีวิวหน่อยนะคะ", ago(3 * DAY));
  await createPost(conn, poolId, ids.ton, "คืนนี้อย่าลืมเช็กงานกลุ่มก่อนนอนนะทุกคน", ago(2 * DAY + 3));
  await createPost(conn, poolId, ids.boss, "มีใครมีสรุปบทที่ 3 ไหมครับ ผมจดไม่ทัน", ago(DAY + 6));
  await createPost(conn, poolId, ids.mew, "พรุ่งนี้มีกิจกรรมรวมหน้าตึกหลัก ใส่รองเท้าที่เดินสบายและพกน้ำมาด้วยนะ", ago(20));

  // ภารกิจครบทุกสถานะ (พี่เท่านั้นที่เห็น)
  const interests = [];
  const mission = async (data) => interests.push(...(await createMission(conn, poolId, data)));
  await mission({
    ownerId: ids.ton,
    title: "ฝากน้ำเย็นให้น้องซัน",
    body: "บ่ายนี้ซันมีกิจกรรมกลางแจ้ง ใครอยู่แถวสนามช่วยเอาน้ำเปล่าไปฝากหน่อย",
    tag: "DELIVERY",
    status: "OPEN",
    at: ago(6),
    interested: [ids.mew],
  });
  await mission({
    ownerId: ids.mew,
    title: "ฝากโน้ตให้กำลังใจฟ้า",
    body: "เขียนโน้ตสั้นๆ ให้กำลังใจก่อนสอบ แล้ววางไว้ที่โต๊ะกลางห้องกิจกรรม",
    tag: "DELIVERY",
    status: "ACCEPTED",
    at: ago(DAY + 2),
    interested: [ids.ploy],
    doerId: ids.ploy,
  });
  await mission({
    ownerId: ids.ploy,
    title: "ฝากโกโก้ให้น้องเนย",
    body: "ช่วยซื้อโกโก้หวานน้อยไปให้เนยหน้าห้องเรียนตอนพักเที่ยง",
    tag: "DELIVERY",
    status: "SUBMITTED",
    at: ago(DAY + 5),
    interested: [ids.mew],
    doerId: ids.mew,
  });
  await mission({
    ownerId: ids.ton,
    title: "ช่วยจัดซองขนมวันเฉลย",
    body: "ต้องการคนช่วยแพ็กซองขนมสำหรับวันเฉลย ใช้เวลาประมาณครึ่งชั่วโมง",
    tag: "OTHER",
    status: "CONFIRMED",
    at: ago(4 * DAY),
    interested: [ids.ploy],
    doerId: ids.ploy,
  });
  await mission({
    ownerId: ids.mew,
    title: "หาคนสวมรอยคืนวันศุกร์",
    body: "คืนวันศุกร์ติดซ้อมดนตรี อยากหาคนช่วยคุยกับน้องแทน (ยกเลิกแล้วเพราะซ้อมเลื่อน)",
    tag: "IMPERSONATE",
    status: "CANCELLED",
    at: ago(5 * DAY),
  });
  await sendInterests(conn, poolId, interests);

  // คำใบ้ (น้องเห็นเมื่อแต้มถึง) — กวางมีแค่ระดับ 1
  const hints = [
    [fah, "พี่ชอบนั่งอ่านหนังสือริมหน้าต่างชั้นสองของห้องสมุด", "พี่เล่นเครื่องดนตรีอยู่ในชมรมของคณะ"],
    [boss, "พี่ดื่มกาแฟดำทุกเช้า", "พี่เคยเป็นสตาฟค่ายอาสาเมื่อปีที่แล้ว"],
    [noey, "พี่พกพวงกุญแจรูปกระต่ายติดกระเป๋า", "พี่วาดป้ายต้อนรับน้องใหม่ปีนี้"],
    [kwang, "พี่เป็นคนจดสรุปเป็นสีๆ"],
    [sun, "พี่ตื่นเช้ามาวิ่งที่สนามกีฬา", "พี่เป็นคนเปิดกิจกรรมวันแรก"],
  ];
  for (const [pair, one, two] of hints) {
    await addHint(conn, pair.pairingId, 1, one);
    if (two) await addHint(conn, pair.pairingId, 2, two);
  }
  await addGuess(conn, ids.boss, ids.ploy);
  await addGuess(conn, ids.noey, ids.ploy);

  // แต้มย้อนหลัง — ฟ้า = 48 พอดี (ส่งข้อความอีก 2 ครั้ง = ปลดคำใบ้ 1)
  await topUpScore(conn, poolId, ids.fah, 48, now);
  await topUpScore(conn, poolId, ids.boss, 33, now);
  await topUpScore(conn, poolId, ids.noey, 21, now);
  await topUpScore(conn, poolId, ids.mew, 64, now);
  return info;
}

// ---------- บ้านที่เฉลยแล้ว ----------

async function seedRevealedPool(conn, users, now) {
  const ago = (hours) => new Date(now.getTime() - hours * HOUR);
  const startAt = ago(40 * DAY);
  const { poolId, ids, info } = await createDemoPool(conn, users, {
    name: REVEALED_POOL,
    description: "บ้านตัวอย่างที่เฉลยแล้ว: ดูได้ว่าใครเป็นพี่เทคของใคร ใครสวมรอย และใครทายถูก",
    startAt,
    endAt: ago(2 * DAY),
    members: [
      ["ton", "SENIOR", { isAdmin: true, avatar: ["หมาป่าใจดี", "fox"] }],
      ["mew", "SENIOR", { avatar: ["ดาวเหนือ", "owl"] }],
      ["noey", "JUNIOR"],
      ["kwang", "JUNIOR"],
      ["fon", "OBSERVER"],
    ],
  });
  const noey = await pairUp(conn, poolId, ids.ton, ids.noey, startAt);
  const kwang = await pairUp(conn, poolId, ids.mew, ids.kwang, startAt);

  const grantId = await insert(conn, "impersonation_grants", {
    pool_id: poolId,
    pairing_id: noey.pairingId,
    impersonator_id: ids.mew,
    status: "ENDED",
    end_reason: "EXPIRED",
    requested_at: ago(10 * DAY + 1),
    responded_at: ago(10 * DAY),
    accepted_at: ago(10 * DAY),
    expires_at: ago(9 * DAY),
    ended_at: ago(9 * DAY),
  });
  await chat(conn, poolId, noey, now, [
    ["senior", 20 * DAY, "สวัสดีน้องเทค ฝากตัวด้วยนะ"],
    ["junior", 20 * DAY - 1, "ฝากตัวด้วยเช่นกันค่ะพี่"],
    ["impersonator", 10 * DAY - 1, "คืนนี้ท้องฟ้าสวยมาก ออกไปดูหรือยัง"],
    ["junior", 10 * DAY - 2, "ดูแล้วค่ะ วันนี้พี่พูดเพราะผิดปกตินะคะ"],
    ["impersonator", 10 * DAY - 3, "พี่ก็มีหลายมุมแบบนี้แหละ"],
  ], { id: grantId, impersonatorId: ids.mew });
  await chat(conn, poolId, kwang, now, [
    ["junior", 15 * DAY, "พี่คะ หนูเดาว่าพี่อยู่ชมรมถ่ายภาพ"],
    ["senior", 15 * DAY - 1, "ใกล้แล้ว แต่ยังไม่ถูก"],
  ]);
  await createPost(conn, poolId, ids.noey, "ใกล้วันเฉลยแล้ว ตื่นเต้นมากค่ะ", ago(4 * DAY));

  await addHint(conn, noey.pairingId, 1, "พี่ใส่แว่นกรอบกลม");
  await addHint(conn, kwang.pairingId, 1, "พี่ชอบถ่ายรูปท้องฟ้า");
  await addGuess(conn, ids.noey, ids.ton); // ถูก
  await addGuess(conn, ids.kwang, ids.ton); // ผิด

  // เฉลยเป็นขั้นสุดท้าย (เหมือนกดปุ่ม = เลื่อนเวลาสิ้นสุดเข้ามา): ถ้าตั้งตั้งแต่แรก จะไม่ได้แต้มของข้อความย้อนหลัง
  await conn.query("UPDATE pools SET end_at = ? WHERE id = ?", [ago(3 * DAY), poolId]);
  return info;
}

// ---------- ตัวหลัก ----------

// ทั้งหมดอยู่ใน transaction เดียว: พังกลางทาง = ไม่มีข้อมูลครึ่งๆ กลางๆ ค้างไว้
async function seedDemo({ now = new Date(), reset = false, password = DEMO_PASSWORD } = {}) {
  if (password.length < 8) throw new Error("รหัสผ่านเดโมต้องยาวอย่างน้อย 8 ตัวอักษร");
  const passwordHash = await bcrypt.hash(password, 10);

  return withTransaction(async (conn) => {
    const [existing] = await conn.query(
      `SELECT p.id FROM pools p JOIN users u ON u.id = p.created_by_id
        WHERE p.name IN (?) AND u.email LIKE ?`,
      [[RUNNING_POOL, REVEALED_POOL], `%@${DEMO_DOMAIN}`],
    );
    if (existing.length > 0) {
      if (!reset) return { skipped: true };
      await deletePools(conn, existing.map((p) => p.id));
    }

    const users = {};
    for (const [who, [realName, nickname]] of Object.entries(PEOPLE)) {
      // มีบัญชีอยู่แล้ว = อัปเดตชื่อและรหัสผ่าน (id เดิม)
      await conn.query(
        `INSERT INTO users (email, password_hash, real_name, nickname, contact1) VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE password_hash = ?, real_name = ?, nickname = ?`,
        [demoEmail(who), passwordHash, realName, nickname, `IG: ${who}.demo`, passwordHash, realName, nickname],
      );
      const [[user]] = await conn.query("SELECT id FROM users WHERE email = ?", [demoEmail(who)]);
      users[who] = user.id;
    }

    const pools = [await seedRunningPool(conn, users, now), await seedRevealedPool(conn, users, now)];
    return { skipped: false, pools };
  });
}

if (require.main === module) {
  const password = process.env.SEED_DEMO_PASSWORD || DEMO_PASSWORD;
  seedDemo({ reset: process.argv.includes("--reset"), password })
    .then((result) => {
      if (result.skipped) return console.log("มีบ้านเดโมอยู่แล้ว ไม่ได้แก้อะไร (สร้างใหม่: npm run seed -- --reset)");
      for (const pool of result.pools) {
        console.log(`${pool.name} · รหัสพี่ ${pool.seniorCode} · รหัสน้อง ${pool.juniorCode}`);
      }
      const shown = process.env.SEED_DEMO_PASSWORD ? "(ค่าจาก SEED_DEMO_PASSWORD)" : DEMO_PASSWORD;
      console.log(`บัญชีเดโม (รหัสผ่าน ${shown}):`);
      for (const [who, [, nickname, note]] of Object.entries(PEOPLE)) console.log(`  ${demoEmail(who)}  ${nickname} · ${note}`);
    })
    .catch((error) => {
      console.error("seed ไม่สำเร็จ:", error.message);
      process.exitCode = 1;
    })
    .finally(() => db.end());
}

module.exports = { seedDemo, demoEmail, DEMO_PASSWORD, RUNNING_POOL, REVEALED_POOL };
