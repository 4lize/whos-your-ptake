# Backend ของ Who's Your P'take (Express + MySQL)

Express 5 + mysql2 (SQL ตรงๆ ใช้ `?`) + express-session เก็บใน MySQL + bcryptjs · JavaScript แบบ CommonJS
URL, รูปร่าง JSON และรหัส error ยึดตาม backend เดิม (Next + Prisma ลบออกแล้ว 2026-12-05 · ดูย้อนหลังได้ใน git)
บนเว็บจริงไม่มี project backend แยก: หน้าเว็บ `web/` ส่งทุก `/api/*` มาที่ `app.js` ผ่านไฟล์ `web/pages/api/[...path].js` (deploy เดียว URL เดียว)
ส่วนที่เพิ่มตามกติกาใหม่ (คุยก่อนเริ่ม ย้ายกล่อง เตะออกจากบ้าน) อยู่ท้ายไฟล์นี้และมีเฉพาะที่นี่

## อ่านโค้ดตามลำดับนี้

| ไฟล์ | ทำอะไร |
|---|---|
| `app.js` | จุดเริ่ม: session → routes → ตัวจัดการ error ตัวเดียว |
| `db.js` | pool ต่อฐานข้อมูล + `withTransaction` |
| `guards.js` | ด่านตรวจ: ล็อกอินไหม เป็นสมาชิกบ้านไหม ข้อมูลที่ส่งมาถูกไหม |
| `rules.js` | **กฎของเกมทั้งหมด** (ใครเห็นอะไร สวมรอย คะแนน ภารกิจ) ไม่แตะฐานข้อมูล |
| `avatars.js` | บันทึกอวตารพี่โดยเติมช่องที่ว่างให้ (สุ่มชื่อ/รูป กันชื่อชน) |
| `routes/*.js` | แต่ละ URL: ตรวจ → SQL → ถามกฎ → ตอบ |
| `schema.sql` | ตารางทั้งหมด สร้างได้ด้วยคำสั่งเดียว |
| `seed.js` | ข้อมูลเดโม |

กติกาของโค้ด: กฎหนึ่งข้อเขียนใน `rules.js` ที่เดียว route แค่เรียกใช้

## รันในเครื่อง

```bash
npm install
```

**ทางที่ 1: ฐานข้อมูลแยกด้วย MariaDB ของ XAMPP** (ไม่แตะข้อมูลเดิมของ XAMPP ข้อมูลอยู่ใน `server/.db/dev/`)

```bash
npm run db:room -- dev start
```

คำสั่งนี้เขียนค่าต่อฐานข้อมูลลง `.env.dev` ให้ จากนั้นโหลดค่าเข้า terminal:

```bash
set -a && . ./.env.dev && set +a
```

```bash
npm run seed
```

```bash
npm start
```

เลิกใช้แล้วปิดฐานข้อมูล: `npm run db:room -- dev stop`

**ทางที่ 2: MySQL ของตัวเอง** คัดลอก `.env.example` เป็น `.env` ใส่ค่า แล้วสร้างตาราง:

```bash
mysql -h <host> -P <port> -u <user> -p <database> < schema.sql
```

เช็กว่าใช้ได้: เปิด http://localhost:4000/api/health ต้องได้ `{"ok":true,"db":true}`

### รันหน้าเว็บพร้อม backend (คำสั่งเดียว)

หน้าเว็บเรียก `app.js` นี้เองที่ `/api/*` จึงไม่ต้องเปิด backend แยก แค่ให้ terminal มีค่าฐานข้อมูลก่อน (ทำในโฟลเดอร์ `server/`):

```bash
set -a && . ./.env.dev && set +a
```

```bash
cd ../web && npm run dev
```

เปิด http://localhost:3000 ได้ทั้งหน้าเว็บและ API · ดูว่าใครตอบ: DevTools → Network → response header ต้องมี `X-Backend: express`
(หรือใส่ค่าเดียวกันไว้ใน `web/.env.local` ตาม `web/.env.example` แล้วรัน `npm run dev` ใน `web/` ได้เลย)

`npm start` ใน `server/` ยังใช้ได้ ถ้าอยากรัน backend อย่างเดียวที่พอร์ต 4000

## ค่าตั้ง (environment variables)

| ชื่อ | ความหมาย |
|---|---|
| `DB_HOST` `DB_PORT` `DB_USER` `DB_PASSWORD` `DB_NAME` | ที่อยู่ฐานข้อมูล |
| `DB_SSL` | `true` เมื่อต่อ TiDB Cloud |
| `SESSION_SECRET` | ยาวอย่างน้อย 32 ตัว ไม่มี = เซิร์ฟเวอร์ไม่ยอมเปิด |
| `PORT` | พอร์ตตอนรันในเครื่อง (ตั้งต้น 4000) |
| `NODE_ENV` | `production` = cookie ส่งผ่าน HTTPS เท่านั้น (Vercel ตั้งให้เอง) |
| `BLOB_STORE_ID` หรือ `BLOB_READ_WRITE_TOKEN` | Vercel ใส่ให้ตอน Connect Blob store · แบบใหม่ได้ `BLOB_STORE_ID` (+ `BLOB_WEBHOOK_PUBLIC_KEY`) แล้ว Vercel ยืนยันตัวให้เองตอนรัน (OIDC) · แบบเดิมได้ token (ความลับ) · ไม่มีทั้งคู่ = เก็บรูปใน `server/.uploads/` ซึ่งใช้ได้เฉพาะในเครื่อง |
| `SEED_DEMO_PASSWORD` | รหัสผ่านบัญชีเดโม (ตั้งต้น `demo1234`) |

## ทดสอบ

```bash
set -a && . ./.env.dev && set +a && npm test
```

- **เทสลบข้อมูลทุกตาราง** จึงยอมรันกับฐานข้อมูลในเครื่องเท่านั้น (`DB_HOST` เป็น 127.0.0.1 หรือ localhost) หลังเทสให้ `npm run seed` ใหม่
- เทสใช้สัญญาข้อมูลจาก `web/lib/contracts` จึงต้องเคย `npm install` ใน `web/` แล้ว

## ข้อมูลเดโม

`npm run seed` สร้างบ้านที่กำลังเล่น 1 บ้าน + บ้านที่เฉลยแล้ว 1 บ้าน แล้วพิมพ์รายชื่อบัญชี (`ton@demo.test`, `fah@demo.test`, …)
`npm run seed -- --reset` ลบบ้านเดโมแล้วสร้างใหม่ ข้อมูลของคนอื่นไม่ถูกแตะ
ถ้าเว็บเปิดสาธารณะ ให้ตั้ง `SEED_DEMO_PASSWORD` เป็นรหัสของตัวเอง

## กติกาคุยก่อนเริ่ม และการเก็บประวัติ (เจ้าของ 2026-12-05)
- ห้องคู่ (รวมกระซิบ) และห้องตัวจริง **ส่งข้อความได้ตั้งแต่ก่อนเริ่มกิจกรรม** · ไม่มี error `CHAT_NOT_STARTED` แล้ว
- ข้อความก่อนเริ่ม **ไม่ได้แต้ม** (แต้มนับเฉพาะช่วงกิจกรรมดำเนินอยู่)
- คู่ที่จบ (ผู้ดูแลยกเลิก/ย้าย หรือมีคนออก): ถ้าห้องมีข้อความแล้ว **ไม่ลบ** ห้องเป็นอ่านอย่างเดียว · ถ้าก่อนเริ่มและยังไม่เคยคุยกันเลย จึงลบทิ้ง
- พี่ที่ออกก่อนเริ่ม: ชื่ออวตารว่างให้คนอื่นใช้ เฉพาะเมื่อไม่มีห้องประวัติที่ยังแสดงอวตารนั้นอยู่
- การปลอมตัว/สวมรอยยังทำได้เฉพาะช่วงกิจกรรม (ก่อนเริ่มได้ `NOT_RUNNING`)

## กล่อง "ยังไม่จับคู่" / "ผู้สังเกตการณ์" และการเตะออก (เจ้าของ 2026-12-05)

**3 คำที่ต้องแยกให้ออก** (อยู่ใน `rules.js` หัวข้อ 4)
- `role` = กล่องที่อยู่ตอนนี้ (SENIOR / JUNIOR / OBSERVER)
- `baseRole` = บทบาทเดิม ผู้สังเกตการณ์ย้ายกลับเป็นบทบาทนี้
- `effectiveRole` = สิทธิ์จริงตอนนี้ **เริ่มกิจกรรมแล้ว (รวมเฉลยแล้ว) คนไม่มีคู่ = OBSERVER** ก่อนเริ่มยังใช้ตามบทบาท

| URL | ใคร | ผล |
|---|---|---|
| `POST /api/pools/:poolId/members/me/move` `{ to, avatarName?, avatarKey?, avatarUrl? }` | ตัวเอง ทุกช่วง | `200 { member }` · `409 PAIRED` · `400 AVATAR_REQUIRED` · `409 JUNIOR_ADMIN` · ชื่อซ้ำ/ตรงชื่อจริง 409 |
| `POST /api/pools/:poolId/members/:memberId/move` `{ to }` | ผู้ดูแล | คู่ของคนนั้นจบก่อน แล้วย้าย · error เดียวกัน ยกเว้น `PAIRED` · `404 MEMBER_NOT_FOUND` |
| `DELETE /api/pools/:poolId/members/:memberId` | ผู้ดูแล | เตะออก `200 { ok: true }` · `400 CANNOT_KICK_SELF` · `409 LAST_ADMIN` · คนถูกเตะ**กลับเข้าด้วยรหัสได้** |

`to` = `"UNPAIRED"` หรือ `"OBSERVER"` · อยู่กล่องนั้นแล้วตอบ 200 โดยไม่เปลี่ยนอะไร

**สิทธิ์ผู้สังเกตการณ์ (รวมคนไม่มีคู่หลังเริ่ม)**
- ทำไม่ได้: โพสต์ภารกิจ · เห็น/ทำภารกิจ · กระซิบ · สวมรอย (สิทธิ์ที่มีอยู่จบทันที) · ถูกทาย (น้องเลือกไม่ได้ → `400 NOT_A_SENIOR`) · คำใบ้ · ทายพี่เทค · แก้อวตาร
- ยังทำได้: โพสต์ธรรมดา · ห้องตัวจริง (ทักใครก็ได้) · ได้แต้มจากโพสต์และข้อความห้องตัวจริง (เพดานเดิม) · ดูคะแนนตัวเอง · กดไลก์ ดูกระดานอันดับ อ่านห้องคู่เก่า ดูคำตอบที่เคยทาย
- โพสต์ ข้อความ คะแนนเดิมยังอยู่ครบ · ได้คู่ใหม่แล้วสิทธิ์กลับมาเอง

ทุกคำสั่งที่เปลี่ยนคู่หรือกล่อง (จับคู่ สุ่ม ยกเลิก ย้าย ออก เตะ) ล็อกแถวบ้านก่อน จึงเข้าคิวกันทีละคำสั่ง

- กระดานอันดับ = พี่ที่อยู่กล่องพี่ (รวมคนยังไม่จับคู่) · คนในกล่องผู้สังเกตการณ์ไม่ขึ้นตาราง และได้ `me: null`
- `GET /members` และ `GET /members/:memberId` มี `effectiveRole` ให้หน้าเว็บกรองรายชื่อที่น้องทายได้

## ห้องตัวจริง และคนที่ออกจากบ้าน (เจ้าของ 2026-12-05)

- `POST /api/pools/:poolId/dm` ทักสมาชิกคนไหนก็ได้ **รวมถึงพี่เริ่มทักน้องก่อน** · ทักตัวเอง `403 DM_NOT_ALLOWED`
- ห้องตัวจริงมี `counterpart.effectiveRole` = สิทธิ์ตอนนี้ของอีกฝ่าย · ปุ่มภารกิจใช้ได้เมื่อทั้งสองฝ่ายเป็น `SENIOR` (การ์ดภารกิจ `canAccept` ฝั่งเซิร์ฟเวอร์ใช้กติกาเดียวกัน)
- `GET /api/pools/:poolId/members?includeLeft=true` ได้คนที่ออกแล้ว/โดนเตะด้วย ทุกแถวมี `left` · แถว `left: true` มี `effectiveRole: "OBSERVER"` และใช้กติกาซ่อนอวตารเดิม · ไม่ส่งค่านี้ = เหมือนเดิม (ไม่มีคนที่ออก และไม่มีช่อง `left`)
- คนที่ออกแล้วยังเปิดโปรไฟล์ (`GET /members/:memberId`) ไม่ได้ (`404`)

## อัปโหลดรูป (เจ้าของ 2026-12-05 · รูปโปรไฟล์ อวตาร โพสต์ คำใบ้)

1. `POST /api/uploads` ต้องล็อกอิน · body = ตัวไฟล์ดิบ ๆ (ไม่ใช่ form) · `Content-Type: image/jpeg | image/png | image/webp` → `201 { url }`
2. เอา `url` ไปบันทึกที่ใดที่หนึ่ง

| ที่เก็บ | ส่งอย่างไร | หมายเหตุ |
|---|---|---|
| รูปโปรไฟล์ | `PATCH /api/auth/me { photoUrl }` | `null` = ลบรูป |
| อวตารของพี่ | `avatarUrl` ใน `POST /pools/join`, `PATCH /pools/:poolId/members/me`, `POST /pools/:poolId/members/me/move` | ใช้แทน `avatarKey` ได้ · ส่ง `avatarKey` โดยไม่ส่ง `avatarUrl` = ถอดรูปอัป · ไม่ส่งทั้งคู่ = ใช้รูปเดิม · แก้อวตาร/ย้ายกล่อง: ต้องมีชื่อ + รูปอย่างน้อยหนึ่ง ไม่งั้น `400 AVATAR_REQUIRED` · เข้าบ้าน: ช่องที่ว่างระบบสุ่มให้ |
| โพสต์ | `POST /pools/:poolId/posts { kind, body, imageUrl? }` | ยังต้องมี `body` |
| คำใบ้ | `PUT /pairings/:pairingId/hints/:level { body?, imageUrl? }` | ต้องมีอย่างน้อยหนึ่ง · แทนทั้งอัน (ไม่ส่ง `imageUrl` = ลบรูป) · คำใบ้รูปล้วนได้ `body: null` |

**ใครเห็นรูป** = เท่ากับของที่มันอยู่คู่ด้วยเสมอ: `avatarUrl` ตาม `avatarKey` · `imageUrl` ของโพสต์ (ในฟีด ภารกิจ และการ์ดภารกิจ) ตาม `body` · คำใบ้ที่ยังล็อกไม่มี key `imageUrl` เลย

| ตอบ | เมื่อ |
|---|---|
| `400 BAD_IMAGE` | ชนิดไม่ใช่ 3 แบบนี้ หรือไบต์ต้นไฟล์ไม่ตรงกับชนิดที่บอก |
| `413 IMAGE_TOO_LARGE` | เกิน 4.5 MB (เพดานต่อคำขอของ Vercel · เราไม่จำกัดเพิ่ม) |
| `503 UPLOAD_UNAVAILABLE` | อยู่บน Vercel แต่ยังไม่ได้ต่อ Blob store (ไม่มีทั้ง `BLOB_STORE_ID` และ `BLOB_READ_WRITE_TOKEN`) |
| `400 BAD_IMAGE_URL` (ตอนบันทึก) | url ไม่ใช่รูปที่ตัวเองอัป |

- **ไม่จำกัดจำนวนรูป และไฟล์เดียวใช้หลายที่ได้** (เจ้าของ 2026-12-05) · ⚠️ พี่ที่ใช้ไฟล์เดียวกันเป็นรูปโปรไฟล์และรูปอวตาร น้องเทียบ url แล้วรู้ตัวได้
- `photoUrl` ส่งออกคู่กับ `photoKey` ทุกที่ · มีค่า = หน้าเว็บใช้รูปนี้แทนรูปจากชุด · ส่ง `photoKey` มาโดยไม่มี `photoUrl` = ถอดรูปที่อัปไว้
- เซิร์ฟเวอร์ไม่ได้ลบข้อมูลแฝงในรูป (เช่นพิกัด GPS) หน้าเว็บควรย่อรูปผ่าน canvas ก่อนอัป
- รูปในเครื่องเปิดที่ `/uploads/...` บน backend · หน้าเว็บตอนพัฒนาต้อง rewrite `/uploads/:path*` ไปที่ backend เหมือน `/api` (บน Vercel Blob เป็น url เต็ม ไม่ต้องทำ)

## หลังจบกิจกรรม (เจ้าของ 2026-12-05)

- จบแล้ว (`REVEALED` ไม่ว่าจากหมดเวลาหรือกดเฉลย) ผู้ดูแลออกได้ไม่มีเงื่อนไข รวมคนสุดท้าย · ก่อนจบยังได้ `409 LAST_ADMIN`
- ผู้ดูแลที่ออกหลังจบยังขึ้นใน `admins` ของ `GET /api/pools/:poolId`: `[{ memberId, realName, nickname, photoKey, left }]` แต่ไม่มีอำนาจใดๆ
- หน้าเฉลยแบบเรียงคู่ใช้ `pairs` จาก `GET /api/pools/:poolId/reveal` (`senior` ตัวจริง+อวตาร · `junior` · `guess: { guessed, correct } | null`)

## ฐานข้อมูลที่สร้างไว้ก่อนมีกล่องผู้สังเกตการณ์ (ก่อน 2026-12-05)

ฐานในเครื่องที่ล้างได้ ใช้ `node scripts/room-db.mjs <ชื่อ> reset` · ถ้าต้องเก็บข้อมูลไว้ รัน 2 คำสั่งนี้ **ก่อน** เปิดแอปรุ่นใหม่

```sql
ALTER TABLE pool_members ADD COLUMN base_role ENUM('SENIOR', 'JUNIOR') NULL AFTER avatar_key;
ALTER TABLE pool_members ADD COLUMN kicked_at DATETIME(3) NULL AFTER base_role;
```

## ฐานข้อมูลที่สร้างไว้ก่อนมีอัปโหลดรูป

ฐานในเครื่องที่ล้างได้ ใช้ `node scripts/room-db.mjs <ชื่อ> reset` · ถ้าต้องเก็บข้อมูลไว้ **ก่อน** เปิดแอปรุ่นใหม่ให้รันคำสั่งเหล่านี้ (คอลัมน์ไหนมีแล้วข้ามบรรทัดนั้น) แล้วรัน `schema.sql` ทั้งไฟล์อีกรอบ (สร้างเฉพาะตาราง `uploads` ที่ยังไม่มี)

```sql
ALTER TABLE users ADD COLUMN photo_url VARCHAR(500) NULL AFTER photo_key;
ALTER TABLE pool_members ADD COLUMN avatar_url VARCHAR(500) NULL AFTER avatar_key;
ALTER TABLE posts ADD COLUMN image_url VARCHAR(500) NULL AFTER body;
ALTER TABLE hints MODIFY body VARCHAR(500) NULL;
ALTER TABLE hints ADD COLUMN image_url VARCHAR(500) NULL AFTER body;
```

## อวตารอัตโนมัติ (เจ้าของ 2026-12-06)

ตอนสร้างบ้าน (ผู้สร้าง) และตอนเข้าหรือกลับเข้าด้วยรหัสพี่ ช่องอวตารที่ว่างได้ชื่อ `พี่` + เลข 4 หลัก (ไม่ซ้ำในบ้าน) และรูปสุ่มจากชุด · การย้ายกล่องและตั้งผู้ดูแลไม่เติมให้ (กติกาเดิม)

- `POST /api/pools/join` รับ `askAvatar: true` เพิ่ม: ถ้าเป็นรหัสพี่และอวตารยังไม่ครบ ตอบ `400 AVATAR_REQUIRED` ก่อน (หน้าเว็บใช้เปิดขั้นตั้งอวตาร) ไม่ส่ง = เข้าบ้านเลยและสุ่มให้
- พี่ (กล่องพี่) ที่อยู่ในบ้านมาก่อนและอวตารยังไม่ครบ: ระบบเติมให้ตอนเปิดบ้านครั้งแรกหลัง deploy (ทุกคำขอที่ผ่าน `requireMember` · `guards.js` → `avatars.fillMemberAvatar`) ไม่ต้องรัน SQL · เติมเฉพาะช่องที่ว่าง ของที่มีไม่แตะ · เฉพาะ `role = SENIOR` ที่ยังอยู่ (น้อง ผู้สังเกตการณ์ และคนที่ออกไปแล้วไม่แตะ) · ถ้าเติมไม่สำเร็จ คำขอยังไปต่อและรอบหน้าลองใหม่

## ฐานข้อมูลที่สร้างไว้ก่อนมีกฎ "ชื่ออวตารไม่สนตัวพิมพ์"

`schema.sql` ไม่แก้ตารางที่มีอยู่แล้ว ถ้าเป็นฐานในเครื่องที่ล้างได้ ใช้ `node scripts/room-db.mjs <ชื่อ> reset`
ถ้าต้องเก็บข้อมูลไว้ รัน 3 คำสั่งนี้ (ถ้ามีชื่อที่ต่างกันแค่ตัวพิมพ์ในบ้านเดียวกันอยู่แล้ว คำสั่งสุดท้ายจะ error ต้องเปลี่ยนชื่อก่อน)

```sql
ALTER TABLE pool_members ADD COLUMN avatar_name_lower VARCHAR(40) AS (LOWER(avatar_name)) VIRTUAL AFTER avatar_key;
ALTER TABLE pool_members DROP INDEX uq_members_pool_avatar;
ALTER TABLE pool_members ADD UNIQUE KEY uq_members_pool_avatar (pool_id, avatar_name_lower);
```

## ขั้นตอน deploy (เจ้าของโปรเจกต์ทำเอง)

### 1. ฐานข้อมูล: TiDB Cloud

1. สมัครและสร้าง cluster (แบบฟรี) เลือก region ใกล้สิงคโปร์
2. กด Connect จด host, port, user, password
3. สร้าง database (เช่น `ptake`) แล้วรันไฟล์ `schema.sql` ทั้งไฟล์ (ผ่าน SQL Editor บนเว็บ หรือคำสั่ง `mysql` ด้านบนพร้อม `--ssl`)

### 2. Vercel: โปรเจกต์เดียว (หน้าเว็บ + backend)

1. Import repo ตั้ง **Root Directory = `web`** และ Framework Preset = **Next.js**
   ต้องเปิด "Include files outside the root directory in the Build Step" ไว้ (ปกติเปิดอยู่แล้ว) เพราะหน้าเว็บดึงโค้ดจาก `../server`
   (ถ้ามีโปรเจกต์ที่เคยตั้ง Root Directory = `server` อยู่แล้ว เปลี่ยนเป็น `web` ในโปรเจกต์เดิมได้เลย ค่า env กับ Blob ที่ใส่ไว้ยังอยู่)
2. `web/vercel.json` ตั้งไว้ให้แล้ว: ติดตั้ง package ของ `server/` ด้วย (`npm ci --prefix ../server`) และใช้ region สิงคโปร์ (`sin1`) ใกล้ TiDB
3. Environment Variables: `DB_HOST`, `DB_PORT` (TiDB = `4000`), `DB_USER` (TiDB มีคำนำหน้า เช่น `xxxx.root`), `DB_PASSWORD`, `DB_NAME`, `DB_SSL=true`, `SESSION_SECRET`
   และที่เก็บรูป: Storage → สร้าง Blob store แบบ public → Connect กับโปรเจกต์ (Vercel ใส่ `BLOB_STORE_ID` หรือ `BLOB_READ_WRITE_TOKEN` ให้เอง ห้ามก๊อปค่าไปวางที่อื่น)
   ใส่หรือแก้ env แล้วต้อง deploy ใหม่ ค่าใหม่จึงจะถูกใช้
4. Deploy แล้วเปิด `https://<project>.vercel.app/api/health` ต้องได้ `db:true` แล้วเปิด `https://<project>.vercel.app` เป็นหน้าเว็บ
   ถ้าได้ `db:false` ดู `dbError`: `ECONNREFUSED` = ยังไม่มีค่า DB · `ENOTFOUND` = host ผิด · `ER_ACCESS_DENIED_ERROR` = user/รหัสผ่านผิด · `ER_BAD_DB_ERROR` = ไม่มี database ชื่อนั้น · ข้อความเรื่อง SSL = `DB_SSL` ไม่ใช่ `true` (ข้อความเต็มอยู่ใน Runtime Logs)

## ต้องเช็กตอน deploy ครั้งแรก (ยังไม่ได้พิสูจน์บนของจริง)

1. **Cookie ล็อกอิน** สมัครสมาชิกแล้วดู DevTools → Application → Cookies ต้องมี `session` และรีเฟรชแล้วยังล็อกอินอยู่
   (หน้าเว็บกับ API อยู่โดเมนเดียวกันแล้ว ไม่ผ่าน rewrite) ถ้าสมัครได้ 200 แต่ไม่มี cookie แปลว่า Express ไม่รู้ว่าเป็น HTTPS: ดู `app.set("trust proxy", 1)` ใน `app.js`
2. **ลำดับ id บน TiDB** (แชทดึงข้อความใหม่ด้วย `id > ตัวล่าสุด`)
   รัน `SHOW CREATE TABLE messages` ต้องเห็น `AUTO_ID_CACHE=1` เอกสาร TiDB บอกว่าทำให้ id เรียงขึ้นเสมอ แต่ไม่ได้ระบุชัดว่าแพ็กเกจฟรีรองรับ
3. **คอลัมน์ `avatar_name_lower` บน TiDB** เอกสาร TiDB บอกว่าทำ index บนคอลัมน์คำนวณได้ แต่ไม่ได้พูดถึง unique กับ `LOWER()` ตรง ๆ
   ถ้ารัน `schema.sql` ผ่าน ให้ลองตั้งอวตาร "Fox" แล้วอีกบัญชีตั้ง "fox" ในบ้านเดียวกัน ต้องขึ้นว่าชื่อซ้ำ
4. **ภาษาไทยและเวลา** โพสต์ข้อความไทยแล้วอ่านกลับได้ และเวลาที่แสดงตรงกับนาฬิกา
5. **อัปโหลดรูป** ตั้งรูปโปรไฟล์ อวตาร และรูปในโพสต์ด้วยรูปจริง แล้วรีเฟรชต้องยังเห็น · url ต้องขึ้นต้นด้วย `https://` และมี `blob.vercel-storage.com`
6. **ตาราง `uploads` บน TiDB** รัน `schema.sql` ผ่าน (มี unique key บน `url` ยาว 500 ตัว ยังไม่ได้ลองกับ TiDB จริง)

## สิ่งที่ยังไม่มี

- ยังไม่จำกัดจำนวนครั้งที่ลองรหัสผ่านหรือรหัสเข้าบ้าน
- ส่งรูปในแชทไม่ได้
- ยังไม่ลบไฟล์รูปเก่าที่ไม่ได้ใช้แล้ว
