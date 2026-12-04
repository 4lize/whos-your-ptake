// ข้อมูลเดโม (spec ขั้น 11) — บ้านกำลังเล่น 1 บ้าน + บ้านที่เฉลยแล้ว 1 บ้าน
// ใช้กับบัญชีเดโมเท่านั้น (อีเมล @demo.test) · เรียกจาก prisma/seed.ts และ tests/seed.test.ts
// เวลาทุกอย่างนับย้อนจาก `now` ที่ส่งเข้ามา และแต้มให้ผ่าน award() ตัวจริง (กฎเดียวกับตอนเล่น)
import { hashPassword } from "@/lib/auth/password";
import type { db as appDb } from "@/lib/db";
import type { KarmaType, MemberRole, MissionStatus, MissionTag } from "@/lib/generated/prisma/client";
import { KARMA_RULES } from "@/lib/rules/karma";
import { bangkokDayKey, HOUR_MS } from "@/lib/rules/time";
import { generateJoinCode } from "@/lib/services/pools";
import { award } from "@/lib/services/karma";

type Client = typeof appDb;

/** รหัสผ่านของบัญชีเดโมทุกบัญชี (ตั้งทับได้ด้วยตัวแปร SEED_DEMO_PASSWORD ตอนรัน seed) */
export const DEMO_PASSWORD = "demo1234";
export const DEMO_DOMAIN = "demo.test";
export const RUNNING_POOL = "บ้านดาวตก (เดโม)";
export const REVEALED_POOL = "บ้านไม้หอม (เดโม เฉลยแล้ว)";

const PEOPLE = {
  ton: { realName: "ธนกฤต ใจดี", nickname: "ต้น" },
  mew: { realName: "มนัสวี สายลม", nickname: "มิว" },
  ploy: { realName: "พิมพ์พลอย นาคทอง", nickname: "พลอย" },
  fah: { realName: "ฟ้าใส เรืองชัย", nickname: "ฟ้า" },
  boss: { realName: "ปิยะวัฒน์ วงศ์ดี", nickname: "บอส" },
  noey: { realName: "ณัฐธิดา ทองคำ", nickname: "เนย" },
  kwang: { realName: "กัลยรัตน์ ภูผา", nickname: "กวาง" },
  sun: { realName: "ศุภกร คงมั่น", nickname: "ซัน" },
  fon: { realName: "ฝนทิพย์ พรหมมา", nickname: "ฝน" },
} as const;
type Who = keyof typeof PEOPLE;
export const demoEmail = (who: Who) => `${who}@${DEMO_DOMAIN}`;

/** บัญชีที่ใช้โชว์ได้ (พิมพ์ออกตอนรัน seed) */
export const DEMO_ACCOUNTS: { who: Who; note: string }[] = [
  { who: "ton", note: "พี่ + ผู้ดูแลบ้าน (กดเฉลย, ดูตารางคู่, มีคนสนใจภารกิจรอตอบรับ)" },
  { who: "mew", note: "พี่ของฟ้าและบอส (เห็นป้ายสวมรอยในห้องของฟ้า)" },
  { who: "ploy", note: "พี่ที่กำลังสวมรอยห้องฟ้า + มีคำขอสวมรอยรอตอบ + ภารกิจรอกดยืนยัน" },
  { who: "fah", note: "น้อง 48 แต้ม ส่งข้อความ 2 ครั้ง → ปลดคำใบ้ 1" },
  { who: "boss", note: "น้องที่ทายพี่เทคไว้แล้ว" },
  { who: "noey", note: "น้อง (อยู่บ้านที่เฉลยแล้วด้วย)" },
  { who: "kwang", note: "น้อง (อยู่บ้านที่เฉลยแล้วด้วย)" },
  { who: "sun", note: "น้องของต้น" },
  { who: "fon", note: "ผู้ชม" },
];

export type SeedResult =
  | { skipped: true }
  | { skipped: false; pools: { name: string; poolId: number; seniorCode: string; juniorCode: string }[] };

export async function seedDemo(
  client: Client,
  opts: { now?: Date; reset?: boolean; password?: string } = {},
): Promise<SeedResult> {
  const now = opts.now ?? new Date();
  const password = opts.password ?? DEMO_PASSWORD;
  if (password.length < 8) throw new Error("รหัสผ่านเดโมต้องยาวอย่างน้อย 8 ตัวอักษร");

  const existing = await client.pool.findMany({
    where: {
      name: { in: [RUNNING_POOL, REVEALED_POOL] },
      createdBy: { email: { endsWith: `@${DEMO_DOMAIN}` } },
    },
    select: { id: true },
  });
  if (existing.length > 0) {
    if (!opts.reset) return { skipped: true };
    await deletePools(client, existing.map((p) => p.id));
  }

  const passwordHash = await hashPassword(password);
  const users = {} as Record<Who, number>;
  for (const who of Object.keys(PEOPLE) as Who[]) {
    const data = { ...PEOPLE[who], passwordHash };
    const u = await client.user.upsert({
      where: { email: demoEmail(who) },
      create: { email: demoEmail(who), contact1: `IG: ${who}.demo`, ...data },
      update: data,
      select: { id: true },
    });
    users[who] = u.id;
  }

  const running = await seedRunningPool(client, users, now);
  const revealed = await seedRevealedPool(client, users, now);
  return { skipped: false, pools: [running, revealed] };
}

/** ลบเฉพาะบ้านเดโม — ลบจากตารางลูกขึ้นมาหาแม่ (บาง FK เป็น Restrict จึงพึ่ง cascade อย่างเดียวไม่ได้) */
async function deletePools(client: Client, poolIds: number[]) {
  const pool = { poolId: { in: poolIds } };
  await client.$transaction([
    client.karmaEvent.deleteMany({ where: pool }),
    client.guess.deleteMany({ where: { junior: pool } }),
    client.hint.deleteMany({ where: { pairing: pool } }),
    client.message.deleteMany({ where: { room: pool } }),
    client.chatRoomMember.deleteMany({ where: { room: pool } }),
    client.chatRoom.deleteMany({ where: pool }),
    client.impersonationGrant.deleteMany({ where: pool }),
    client.missionInterest.deleteMany({ where: { mission: { post: pool } } }),
    client.mission.deleteMany({ where: { post: pool } }),
    client.postLike.deleteMany({ where: { post: pool } }),
    client.post.deleteMany({ where: pool }),
    client.pairing.deleteMany({ where: pool }),
    client.joinCode.deleteMany({ where: pool }),
    client.poolMember.deleteMany({ where: pool }),
    client.pool.deleteMany({ where: { id: { in: poolIds } } }),
  ]);
}

// ---------- ตัวช่วยสร้างบ้าน ----------

type MemberSpec = { who: Who; role: MemberRole; isAdmin?: boolean; avatar?: [name: string, key: string] };

async function createDemoPool(
  client: Client,
  users: Record<Who, number>,
  spec: { name: string; description: string; startAt: Date; endAt: Date; members: MemberSpec[] },
) {
  const admin = spec.members.find((m) => m.isAdmin)!;
  const pool = await client.pool.create({
    data: {
      name: spec.name,
      description: spec.description,
      startAt: spec.startAt,
      endAt: spec.endAt,
      createdById: users[admin.who],
      createdAt: spec.startAt,
    },
  });
  const seniorCode = generateJoinCode();
  const juniorCode = generateJoinCode();
  await client.joinCode.createMany({
    data: [
      { poolId: pool.id, role: "SENIOR", code: seniorCode },
      { poolId: pool.id, role: "JUNIOR", code: juniorCode },
    ],
  });
  const ids = {} as Record<Who, number>;
  for (const m of spec.members) {
    const row = await client.poolMember.create({
      data: {
        poolId: pool.id,
        userId: users[m.who],
        role: m.role,
        isAdmin: m.isAdmin ?? false,
        avatarName: m.avatar?.[0] ?? null,
        avatarKey: m.avatar?.[1] ?? null,
        joinedAt: spec.startAt,
      },
    });
    ids[m.who] = row.id;
  }
  return { poolId: pool.id, ids, info: { name: spec.name, poolId: pool.id, seniorCode, juniorCode } };
}

async function pairUp(client: Client, poolId: number, seniorId: number, juniorId: number, at: Date) {
  const pairing = await client.pairing.create({
    data: { poolId, seniorId, juniorId, activeJuniorId: juniorId, createdAt: at },
  });
  const room = await client.chatRoom.create({
    data: {
      poolId,
      type: "PAIR",
      pairingId: pairing.id,
      createdAt: at,
      members: { create: [{ memberId: seniorId }, { memberId: juniorId }] },
    },
  });
  return { pairingId: pairing.id, roomId: room.id, seniorId, juniorId };
}
type Pair = Awaited<ReturnType<typeof pairUp>>;

type Line = {
  from: "senior" | "junior" | "impersonator";
  body: string;
  /** ส่งเมื่อกี่ชั่วโมงก่อน */
  hoursAgo: number;
  whisper?: boolean;
};

/** ใส่ข้อความเรียงตามเวลา (id จึงเรียงตามเวลาด้วย — polling ใช้ id) + ให้แต้มแบบเดียวกับตอนส่งจริง */
async function chat(
  client: Client,
  poolId: number,
  pair: Pair,
  now: Date,
  lines: Line[],
  grant?: { id: number; impersonatorId: number },
) {
  let first = true;
  for (const line of [...lines].sort((a, b) => b.hoursAgo - a.hoursAgo)) {
    const at = new Date(now.getTime() - line.hoursAgo * HOUR_MS);
    const impersonated = line.from === "impersonator";
    const senderId =
      line.from === "junior" ? pair.juniorId : impersonated ? grant!.impersonatorId : pair.seniorId;
    const message = await client.message.create({
      data: {
        roomId: pair.roomId,
        senderId,
        grantId: impersonated ? grant!.id : null,
        isWhisper: line.whisper ?? false,
        body: line.body,
        createdAt: at,
      },
    });
    if (!line.whisper) {
      await award(client, { poolId, memberId: senderId, type: "MESSAGE", sourceId: message.id, now: at });
    }
    if (impersonated && first) {
      first = false;
      await client.impersonationGrant.update({ where: { id: grant!.id }, data: { firstUsedAt: at } });
      await award(client, { poolId, memberId: senderId, type: "IMPERSONATOR", sourceId: grant!.id, now: at });
      await award(client, { poolId, memberId: pair.seniorId, type: "GRANTER", sourceId: grant!.id, now: at });
    }
  }
}

async function post(client: Client, poolId: number, authorId: number, body: string, at: Date) {
  const row = await client.post.create({ data: { poolId, authorId, body, createdAt: at } });
  await award(client, { poolId, memberId: authorId, type: "POST", sourceId: row.id, now: at });
}

async function mission(
  client: Client,
  poolId: number,
  spec: {
    ownerId: number;
    title: string;
    body: string;
    tag: MissionTag;
    status: MissionStatus;
    at: Date;
    interested?: number[];
    doerId?: number;
  },
) {
  const later = (hours: number) => new Date(spec.at.getTime() + hours * HOUR_MS);
  const done = spec.status;
  const row = await client.post.create({
    data: {
      poolId,
      authorId: spec.ownerId,
      kind: "MISSION",
      body: spec.body,
      createdAt: spec.at,
      mission: {
        create: {
          title: spec.title,
          tag: spec.tag,
          status: spec.status,
          doerId: spec.doerId ?? null,
          acceptedAt: spec.doerId ? later(1) : null,
          submittedAt: done === "SUBMITTED" || done === "CONFIRMED" ? later(2) : null,
          confirmedAt: done === "CONFIRMED" ? later(3) : null,
          cancelledAt: done === "CANCELLED" ? later(2) : null,
          cancelledById: done === "CANCELLED" ? spec.ownerId : null,
        },
      },
    },
    select: { id: true, mission: { select: { id: true } } },
  });
  await award(client, { poolId, memberId: spec.ownerId, type: "POST", sourceId: row.id, now: spec.at });
  const missionId = row.mission!.id;
  for (const memberId of spec.interested ?? []) {
    await client.missionInterest.create({ data: { missionId, memberId, createdAt: later(0.5) } });
  }
  if (done === "CONFIRMED") {
    const at = later(3);
    await award(client, { poolId, memberId: spec.ownerId, type: "MISSION_GIVER", sourceId: missionId, now: at });
    await award(client, { poolId, memberId: spec.doerId!, type: "MISSION_DOER", sourceId: missionId, now: at });
  }
}

/**
 * เติมแต้ม "ประวัติย้อนหลัง" ให้ถึงเป้า โดยใส่เป็นข้อความละ 1 แต้มในวันเก่าๆ ไม่เกินเพดานต่อวัน
 * sourceId ติดลบ = ไม่ชนกับ id ข้อความจริง (ไม่งั้นข้อความที่ส่งใหม่อาจถูกนับว่า "ซ้ำ" แล้วไม่ได้แต้ม)
 */
async function topUpScore(client: Client, poolId: number, memberId: number, target: number, now: Date) {
  const type: KarmaType = "MESSAGE";
  const current =
    (await client.karmaEvent.aggregate({ where: { memberId }, _sum: { points: true } }))._sum.points ?? 0;
  let need = target - current;
  if (need < 0) throw new Error(`seed: แต้มจริงเกินเป้า (${current} > ${target})`);
  const data = [];
  let seq = 1;
  for (let daysAgo = 4; need > 0; daysAgo++) {
    if (daysAgo > 9) throw new Error("seed: เป้าแต้มสูงเกินกว่าที่เติมได้ใน 6 วัน");
    const at = new Date(now.getTime() - daysAgo * 24 * HOUR_MS);
    const dayKey = bangkokDayKey(at);
    const used = await client.karmaEvent.count({ where: { memberId, type, dayKey } });
    for (let i = used; i < KARMA_RULES[type].dailyCap && need > 0; i++, need--) {
      data.push({
        poolId,
        memberId,
        type,
        points: KARMA_RULES[type].points,
        sourceId: -(memberId * 1000 + seq++),
        dayKey,
        createdAt: at,
      });
    }
  }
  await client.karmaEvent.createMany({ data });
}

// ---------- บ้านที่กำลังเล่น ----------

async function seedRunningPool(client: Client, users: Record<Who, number>, now: Date) {
  const ago = (hours: number) => new Date(now.getTime() - hours * HOUR_MS);
  const DAY = 24;
  const startAt = ago(10 * DAY);
  const { poolId, ids, info } = await createDemoPool(client, users, {
    name: RUNNING_POOL,
    description: "บ้านตัวอย่างสำหรับลองเล่น: คุยกับพี่เทคผ่านอวตาร ทำภารกิจ และสะสมคะแนนวิบากกรรมก่อนวันเฉลย",
    startAt,
    endAt: new Date(now.getTime() + 20 * DAY * HOUR_MS),
    members: [
      { who: "ton", role: "SENIOR", isAdmin: true, avatar: ["ขนมปังปิ้ง", "bee"] },
      { who: "mew", role: "SENIOR", avatar: ["เมฆน้อย", "whale"] },
      { who: "ploy", role: "SENIOR", avatar: ["ปิ่นโต", "rabbit"] },
      { who: "fah", role: "JUNIOR" },
      { who: "boss", role: "JUNIOR" },
      { who: "noey", role: "JUNIOR" },
      { who: "kwang", role: "JUNIOR" },
      { who: "sun", role: "JUNIOR" },
      { who: "fon", role: "OBSERVER" },
    ],
  });

  const fah = await pairUp(client, poolId, ids.mew, ids.fah, startAt);
  const boss = await pairUp(client, poolId, ids.mew, ids.boss, startAt);
  const noey = await pairUp(client, poolId, ids.ploy, ids.noey, startAt);
  const kwang = await pairUp(client, poolId, ids.ploy, ids.kwang, startAt);
  const sun = await pairUp(client, poolId, ids.ton, ids.sun, startAt);

  // สิทธิ์สวมรอย 3 แบบ: ใช้งานอยู่ / หมดอายุแล้ว / รอตอบ
  const active = await client.impersonationGrant.create({
    data: {
      poolId,
      pairingId: fah.pairingId,
      impersonatorId: ids.ploy,
      status: "ACTIVE",
      activePairingId: fah.pairingId,
      requestedAt: ago(3),
      respondedAt: ago(2),
      acceptedAt: ago(2),
      expiresAt: new Date(ago(2).getTime() + DAY * HOUR_MS),
    },
  });
  // หมดอายุแบบเดียวกับของจริง: แถวยังเป็น ACTIVE แต่เลยเวลาแล้ว (ระบบตัดสินตอนอ่าน ไม่มีงานเบื้องหลัง)
  const expired = await client.impersonationGrant.create({
    data: {
      poolId,
      pairingId: boss.pairingId,
      impersonatorId: ids.ton,
      status: "ACTIVE",
      activePairingId: boss.pairingId,
      requestedAt: ago(3 * DAY + 1),
      respondedAt: ago(3 * DAY),
      acceptedAt: ago(3 * DAY),
      expiresAt: ago(2 * DAY),
    },
  });
  await client.impersonationGrant.create({
    data: { poolId, pairingId: noey.pairingId, impersonatorId: ids.ton, requestedAt: ago(1) },
  });

  await chat(
    client,
    poolId,
    fah,
    now,
    [
      { from: "senior", hoursAgo: 30, body: "สวัสดีจ้าน้องเทค พี่คือเมฆน้อยนะ ยินดีที่ได้ดูแลกัน" },
      { from: "junior", hoursAgo: 29, body: "สวัสดีค่ะพี่เมฆ หนูตื่นเต้นมาก อยากรู้แล้วว่าพี่เป็นใคร" },
      { from: "senior", hoursAgo: 28, body: "ยังบอกไม่ได้หรอก เก็บแต้มให้ถึงแล้วจะได้คำใบ้นะ" },
      { from: "junior", hoursAgo: 27, whisper: true, body: "ขอกระซิบนะคะ ช่วงนี้หนูเครียดเรื่องสอบกลางภาคมากเลย" },
      { from: "senior", hoursAgo: 26, whisper: true, body: "ไม่เป็นไรนะ มีอะไรเล่าได้ตลอด ข้อความกระซิบมีแค่เราสองคนที่เห็น" },
      { from: "impersonator", hoursAgo: 1.5, body: "วันนี้กินข้าวแล้วหรือยัง อย่าลืมพักบ้างนะ" },
      { from: "junior", hoursAgo: 1, body: "กินแล้วค่ะ ข้าวมันไก่หน้าคณะ อร่อยมาก" },
      { from: "impersonator", hoursAgo: 0.5, body: "ดีเลย ไว้มีของอร่อยจะฝากไปให้" },
    ],
    { id: active.id, impersonatorId: ids.ploy },
  );
  await chat(
    client,
    poolId,
    boss,
    now,
    [
      { from: "junior", hoursAgo: 5 * DAY, body: "พี่ครับ พี่อยู่คณะเดียวกับผมไหม" },
      { from: "senior", hoursAgo: 5 * DAY - 1, body: "ความลับ ลองเดาดูก่อน" },
      { from: "impersonator", hoursAgo: 3 * DAY - 2, body: "เมื่อวานเห็นเดินผ่านโรงอาหารนะ โบกมือให้ในใจแล้ว" },
      { from: "junior", hoursAgo: 3 * DAY - 3, body: "เฮ้ย พี่เห็นผมด้วย ตอนกี่โมงครับ" },
      { from: "impersonator", hoursAgo: 3 * DAY - 4, body: "บอกเวลาก็รู้กันพอดีสิ" },
    ],
    { id: expired.id, impersonatorId: ids.ton },
  );
  await chat(client, poolId, noey, now, [
    { from: "senior", hoursAgo: 4 * DAY, body: "น้องเทคจ๋า ชอบชานมหรือโกโก้" },
    { from: "junior", hoursAgo: 4 * DAY - 1, body: "โกโก้ค่ะ หวานน้อย" },
    { from: "senior", hoursAgo: 2 * DAY, body: "รับทราบ จดไว้แล้ว" },
  ]);
  await chat(client, poolId, kwang, now, [
    { from: "junior", hoursAgo: 2 * DAY, body: "พี่ปิ่นโตคะ มีเทคนิคอ่านหนังสือสอบไหมคะ" },
    { from: "senior", hoursAgo: 2 * DAY - 2, body: "อ่านทีละบท แล้วลองสอนเพื่อนดู จำได้ดีกว่ามาก" },
  ]);
  await chat(client, poolId, sun, now, [
    { from: "senior", hoursAgo: DAY, body: "ซัน สู้ๆ กับงานกลุ่มนะ" },
    { from: "junior", hoursAgo: DAY - 1, body: "ขอบคุณครับพี่ เดี๋ยวส่งรูปผลงานให้ดู" },
  ]);

  // โพสต์ธรรมดา
  await post(client, poolId, ids.fah, "ร้านข้าวหลังมอเปิดใหม่ ใครไปลองแล้วมารีวิวหน่อยนะคะ", ago(3 * DAY));
  await post(client, poolId, ids.ton, "คืนนี้อย่าลืมเช็กงานกลุ่มก่อนนอนนะทุกคน", ago(2 * DAY + 3));
  await post(client, poolId, ids.boss, "มีใครมีสรุปบทที่ 3 ไหมครับ ผมจดไม่ทัน", ago(DAY + 6));
  await post(client, poolId, ids.mew, "พรุ่งนี้มีกิจกรรมรวมหน้าตึกหลัก ใส่รองเท้าที่เดินสบายและพกน้ำมาด้วยนะ", ago(20));

  // ภารกิจครบทุกสถานะ (พี่เท่านั้นที่เห็น)
  await mission(client, poolId, {
    ownerId: ids.ton,
    title: "ฝากน้ำเย็นให้น้องซัน",
    body: "บ่ายนี้ซันมีกิจกรรมกลางแจ้ง ใครอยู่แถวสนามช่วยเอาน้ำเปล่าไปฝากหน่อย",
    tag: "DELIVERY",
    status: "OPEN",
    at: ago(6),
    interested: [ids.mew],
  });
  await mission(client, poolId, {
    ownerId: ids.mew,
    title: "ฝากโน้ตให้กำลังใจฟ้า",
    body: "เขียนโน้ตสั้นๆ ให้กำลังใจก่อนสอบ แล้ววางไว้ที่โต๊ะกลางห้องกิจกรรม",
    tag: "DELIVERY",
    status: "ACCEPTED",
    at: ago(DAY + 2),
    interested: [ids.ploy],
    doerId: ids.ploy,
  });
  await mission(client, poolId, {
    ownerId: ids.ploy,
    title: "ฝากโกโก้ให้น้องเนย",
    body: "ช่วยซื้อโกโก้หวานน้อยไปให้เนยหน้าห้องเรียนตอนพักเที่ยง",
    tag: "DELIVERY",
    status: "SUBMITTED",
    at: ago(DAY + 5),
    interested: [ids.mew],
    doerId: ids.mew,
  });
  await mission(client, poolId, {
    ownerId: ids.ton,
    title: "ช่วยจัดซองขนมวันเฉลย",
    body: "ต้องการคนช่วยแพ็กซองขนมสำหรับวันเฉลย ใช้เวลาประมาณครึ่งชั่วโมง",
    tag: "OTHER",
    status: "CONFIRMED",
    at: ago(4 * DAY),
    interested: [ids.ploy],
    doerId: ids.ploy,
  });
  await mission(client, poolId, {
    ownerId: ids.mew,
    title: "หาคนสวมรอยคืนวันศุกร์",
    body: "คืนวันศุกร์ติดซ้อมดนตรี อยากหาคนช่วยคุยกับน้องแทน (ยกเลิกแล้วเพราะซ้อมเลื่อน)",
    tag: "IMPERSONATE",
    status: "CANCELLED",
    at: ago(5 * DAY),
  });

  // คำใบ้ (น้องเห็นเมื่อแต้มถึง) — กวางยังได้แค่ระดับ 1
  const hints: [Pair, string, string?][] = [
    [fah, "พี่ชอบนั่งอ่านหนังสือริมหน้าต่างชั้นสองของห้องสมุด", "พี่เล่นเครื่องดนตรีอยู่ในชมรมของคณะ"],
    [boss, "พี่ดื่มกาแฟดำทุกเช้า", "พี่เคยเป็นสตาฟค่ายอาสาเมื่อปีที่แล้ว"],
    [noey, "พี่พกพวงกุญแจรูปกระต่ายติดกระเป๋า", "พี่วาดป้ายต้อนรับน้องใหม่ปีนี้"],
    [kwang, "พี่เป็นคนจดสรุปเป็นสีๆ"],
    [sun, "พี่ตื่นเช้ามาวิ่งที่สนามกีฬา", "พี่เป็นคนเปิดกิจกรรมวันแรก"],
  ];
  for (const [pair, one, two] of hints) {
    await client.hint.create({ data: { pairingId: pair.pairingId, level: 1, body: one } });
    if (two) await client.hint.create({ data: { pairingId: pair.pairingId, level: 2, body: two } });
  }

  await client.guess.create({ data: { juniorId: ids.boss, guessedSeniorId: ids.ploy } });
  await client.guess.create({ data: { juniorId: ids.noey, guessedSeniorId: ids.ploy } });

  // แต้มย้อนหลัง — ฟ้า = 48 พอดี (ส่งข้อความอีก 2 ครั้ง = ปลดคำใบ้ 1)
  await topUpScore(client, poolId, ids.fah, 48, now);
  await topUpScore(client, poolId, ids.boss, 33, now);
  await topUpScore(client, poolId, ids.noey, 21, now);
  await topUpScore(client, poolId, ids.mew, 64, now);

  return info;
}

// ---------- บ้านที่เฉลยแล้ว ----------

async function seedRevealedPool(client: Client, users: Record<Who, number>, now: Date) {
  const DAY = 24;
  const ago = (hours: number) => new Date(now.getTime() - hours * HOUR_MS);
  const startAt = ago(40 * DAY);
  const { poolId, ids, info } = await createDemoPool(client, users, {
    name: REVEALED_POOL,
    description: "บ้านตัวอย่างที่เฉลยแล้ว: ดูได้ว่าใครเป็นพี่เทคของใคร ใครสวมรอย และใครทายถูก",
    startAt,
    endAt: ago(2 * DAY),
    members: [
      { who: "ton", role: "SENIOR", isAdmin: true, avatar: ["หมาป่าใจดี", "fox"] },
      { who: "mew", role: "SENIOR", avatar: ["ดาวเหนือ", "owl"] },
      { who: "noey", role: "JUNIOR" },
      { who: "kwang", role: "JUNIOR" },
      { who: "fon", role: "OBSERVER" },
    ],
  });
  const noey = await pairUp(client, poolId, ids.ton, ids.noey, startAt);
  const kwang = await pairUp(client, poolId, ids.mew, ids.kwang, startAt);

  const grant = await client.impersonationGrant.create({
    data: {
      poolId,
      pairingId: noey.pairingId,
      impersonatorId: ids.mew,
      status: "ENDED",
      endReason: "EXPIRED",
      requestedAt: ago(10 * DAY + 1),
      respondedAt: ago(10 * DAY),
      acceptedAt: ago(10 * DAY),
      expiresAt: ago(9 * DAY),
      endedAt: ago(9 * DAY),
    },
  });
  await chat(
    client,
    poolId,
    noey,
    now,
    [
      { from: "senior", hoursAgo: 20 * DAY, body: "สวัสดีน้องเทค ฝากตัวด้วยนะ" },
      { from: "junior", hoursAgo: 20 * DAY - 1, body: "ฝากตัวด้วยเช่นกันค่ะพี่" },
      { from: "impersonator", hoursAgo: 10 * DAY - 1, body: "คืนนี้ท้องฟ้าสวยมาก ออกไปดูหรือยัง" },
      { from: "junior", hoursAgo: 10 * DAY - 2, body: "ดูแล้วค่ะ วันนี้พี่พูดเพราะผิดปกตินะคะ" },
      { from: "impersonator", hoursAgo: 10 * DAY - 3, body: "พี่ก็มีหลายมุมแบบนี้แหละ" },
    ],
    { id: grant.id, impersonatorId: ids.mew },
  );
  await chat(client, poolId, kwang, now, [
    { from: "junior", hoursAgo: 15 * DAY, body: "พี่คะ หนูเดาว่าพี่อยู่ชมรมถ่ายภาพ" },
    { from: "senior", hoursAgo: 15 * DAY - 1, body: "ใกล้แล้ว แต่ยังไม่ถูก" },
  ]);
  await post(client, poolId, ids.noey, "ใกล้วันเฉลยแล้ว ตื่นเต้นมากค่ะ", ago(4 * DAY));

  await client.hint.create({ data: { pairingId: noey.pairingId, level: 1, body: "พี่ใส่แว่นกรอบกลม" } });
  await client.hint.create({ data: { pairingId: kwang.pairingId, level: 1, body: "พี่ชอบถ่ายรูปท้องฟ้า" } });
  await client.guess.create({ data: { juniorId: ids.noey, guessedSeniorId: ids.ton } }); // ถูก
  await client.guess.create({ data: { juniorId: ids.kwang, guessedSeniorId: ids.ton } }); // ผิด

  // เฉลยเป็นขั้นสุดท้าย: ถ้าตั้ง revealedAt ตั้งแต่แรก award() จะไม่ให้แต้มข้อความย้อนหลัง
  await client.pool.update({ where: { id: poolId }, data: { revealedAt: ago(3 * DAY) } });
  return info;
}
