-- ============================================================================
-- ข้อมูลเดโมสำหรับพรีเซนต์ 2 บ้าน
--   บ้านหลัก "บ้านพี่เทคน้องเทค รุ่น 69" สมาชิก 25 คน (กำลังเล่นอยู่)
--   บ้านรอจับคู่ "บ้านพี่เทคน้องเทค รุ่น 70" สมาชิก 11 คน (ยังไม่เริ่ม ยังไม่จับคู่ มีโพสต์ "ยินดีต้อนรับ" โพสต์เดียว)
-- บัญชีที่ใช้โชว์ 3 บัญชี: mew@demo.test (พี่หลัก + ผู้ดูแลทั้ง 2 บ้าน) · fah@demo.test (น้องหลัก) · ploy@demo.test (เพื่อนพี่ที่สวมรอย)
-- แบบที่ตกลงกันไว้: docs/demo-data-plan.md
-- ตรงกับ schema.sql ปัจจุบัน: pools ไม่มี revealed_at แล้ว (วันเฉลยดูจาก end_at อย่างเดียว)
--   และรันกับฐานที่ยังไม่ได้ลบคอลัมน์นั้นได้เหมือนกัน (ไฟล์นี้ไม่อ่านไม่เขียนคอลัมน์นั้นเลย)
-- ทดสอบแล้วบน MariaDB ในเครื่อง ทั้งโหมดปกติและโหมดเข้มแบบ TiDB · รันซ้ำได้ = ปุ่มรีเซ็ต
--
-- วิธีรัน (เลือกอย่างใดอย่างหนึ่ง)
--   1) TiDB Cloud → SQL Editor → วางทั้งไฟล์ → เลือกทั้งหมด (Cmd+A) → Run
--      ถ้ายังไม่ได้เลือกฐานข้อมูล: เพิ่มบรรทัด  USE ชื่อฐานข้อมูล;  ไว้บนสุด (ชื่อเดียวกับ DB_NAME ใน Vercel)
--      คำสั่งแรกโชว์ชื่อฐานข้อมูลที่ใช้อยู่ ถ้ายังไม่ได้เลือกหรือเลือกผิดฐาน ไฟล์จะหยุดตรงนั้นโดยยังไม่แก้อะไรเลย
--   2) คำสั่ง mysql:  mysql -h <host> -P 4000 -u <user> -p <database> < demo-presentation.sql  (TiDB ต้องเปิด SSL)
--   ถ้ามี error: แคปหน้าจอก่อนปิด แล้วรันใหม่ทั้งไฟล์ได้เลย ไฟล์จะลบของที่ค้างจากรอบที่พังให้เอง
--   รันสำเร็จจะเห็น 3 ตารางท้ายไฟล์: คะแนน (ok ต้องเป็น 1 ทุกแถว) · จำนวนแถว · จุดสำคัญของการโชว์ (ok ต้องเป็น 1 ทุกแถว)
--
-- รันซ้ำได้ทุกเมื่อ = รีเซ็ต: ส่วนที่ 0 ลบบ้านเดโม 2 หลังของรอบก่อนทั้งหลัง แล้วสร้างใหม่เหมือนรันครั้งแรก
--   → ของที่เกิดตอนซ้อมหายหมด: แชท โพสต์ ไลก์ ภารกิจ สวมรอย คำใบ้ คำทาย แต้ม การกดเฉลย การแก้ชื่อ/วันของบ้าน
--   → โปรไฟล์ 25 บัญชีกลับเป็นค่าเดโม: ชื่อ ชื่อเล่น รูป ช่องติดต่อทั้ง 2 ช่อง รหัสผ่าน
--   → หาบ้านเก่าเจอแม้ตอนซ้อมผู้ดูแลเปลี่ยนชื่อบ้าน หรือเปลี่ยนรหัสเข้าบ้าน (อย่างใดอย่างหนึ่ง)
--   → ไม่แตะข้อมูลของคนอื่น ไม่แตะบ้านเดโมของ seed.js และไม่แตะบ้านอื่นที่บัญชีเดโมสร้างเพิ่มตอนซ้อม
--   → เลขบ้านและเลขห้องแชทเปลี่ยนทุกครั้งที่รัน: หน้าเว็บที่เปิดค้างไว้ ให้กลับหน้าแรกแล้วกดเข้าบ้านใหม่
-- เวลาทุกอย่างนับจาก "ตอนรัน" และเก็บเป็น UTC ตามกติกาของ schema.sql
--   → รันวันพรีเซนต์หรือคืนก่อนหน้า (ภารกิจของมิวเขียนว่า "คืนนี้" และคำขอสวมรอยที่รอตอบมีอายุ 48 ชม.)
--   → ห้องมิว–ฟ้าไม่มีสิทธิ์สวมรอยค้างอยู่: พลอยขอใหม่สดตอนโชว์ได้
-- บัญชีทั้ง 25 คน: <ชื่อ>@demo.test เช่น fah@demo.test · รหัสผ่าน demo1234
--   อยากใช้รหัสอื่น: สร้าง bcrypt hash ในเครื่อง แล้วแทนค่าในส่วนที่ 1 (บรรทัดเดียว)
--
-- เทคนิคในไฟล์นี้
--   * ไม่ใช้ตัวแปร @ หรือ LAST_INSERT_ID() เพราะ SQL Editor บนเว็บอาจรันแต่ละคำสั่งคนละ session
--     → ใส่ข้อมูลดิบลง "ตารางพัก" (ชื่อขึ้นต้น demo_) และใช้ตาราง demo_keys จับคู่ "ชื่อเรียก" กับ id จริง
--     → ทุก INSERT จึงเป็นแบบ INSERT ... SELECT ... JOIN demo_keys · ตารางพักถูกลบทิ้งตอนจบ
--   * ข้อความใส่เรียงตามเวลา (ORDER BY) เพราะหน้าแชทดึงข้อความใหม่ด้วย "id > ตัวล่าสุด"
--   * คะแนนวิบากกรรมไม่ได้พิมพ์ตัวเลขเอง: ส่วนที่ 8 คำนวณจากข้อมูลที่ใส่จริง ด้วยกฎเดียวกับ server/rules.js
--     แล้วเติม "แต้มย้อนหลัง" ให้ถึงเป้า แบบเดียวกับ seed.js
-- ============================================================================

SET NAMES utf8mb4;

-- เช็กก่อนเริ่ม: โชว์ชื่อฐานข้อมูลที่ใช้อยู่และจำนวนบ้านตอนนี้
-- ยังไม่ได้เลือกฐานข้อมูล หรือเลือกผิดฐาน (ไม่มีตาราง pools) → error ตรงนี้ ก่อนจะแก้อะไรทั้งนั้น
SELECT DATABASE() AS database_in_use, COUNT(*) AS houses_now FROM pools;

-- ---------------------------------------------------------------------------
-- 0) ล้างของเก่า: ตารางพักของรอบก่อน + บ้านนี้ของรอบก่อน (ลบจากตารางลูกขึ้นไปหาแม่ ไม่พึ่ง cascade)
-- ---------------------------------------------------------------------------
DROP TABLE IF EXISTS demo_keys, demo_people, demo_pairs, demo_dms, demo_posts, demo_missions,
  demo_interests, demo_likes, demo_grants, demo_msgs, demo_hints, demo_guesses, demo_targets, demo_n, demo_photos, demo_h2;

CREATE TABLE demo_keys (
  k  VARCHAR(40) NOT NULL PRIMARY KEY, -- ชื่อเรียก เช่น 'pool', 'm:fah' (สมาชิก), 'r:fah' (ห้อง)
  id INT         NOT NULL              -- id จริงในตาราง
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- บ้านเก่า = บ้านที่บัญชี @demo.test สร้าง และ (ชื่อบ้านเดโม หรือถือรหัสเข้าบ้านของบ้านเดโม ทั้ง 2 หลัง)
--   ดูรหัสด้วย เพราะผู้ดูแลแก้ชื่อบ้านในเว็บได้: ถ้าหาด้วยชื่ออย่างเดียว บ้านที่ถูกแก้ชื่อจะค้าง
--   แล้วส่วนที่ 2 ใส่รหัสเดิมซ้ำไม่ได้ (รหัสห้ามซ้ำ) ไฟล์จะหยุดกลางทาง
INSERT INTO demo_keys (k, id)
SELECT CONCAT('old:', p.id), p.id
  FROM pools p JOIN users u ON u.id = p.created_by_id
 WHERE u.email LIKE '%@demo.test'
   AND (p.name IN ('บ้านพี่เทคน้องเทค รุ่น 69', 'บ้านพี่เทคน้องเทค รุ่น 70')
        OR EXISTS (SELECT 1 FROM join_codes jc
                    WHERE jc.pool_id = p.id AND jc.code IN ('PTAKEP69', 'PTAKEN69', 'PTAKEP70', 'PTAKEN70')));

DELETE FROM karma_events WHERE pool_id IN (SELECT id FROM demo_keys WHERE k LIKE 'old:%');
DELETE FROM guesses WHERE junior_id IN (SELECT m.id FROM pool_members m JOIN demo_keys o ON o.id = m.pool_id AND o.k LIKE 'old:%');
DELETE FROM hints WHERE pairing_id IN (SELECT pr.id FROM pairings pr JOIN demo_keys o ON o.id = pr.pool_id AND o.k LIKE 'old:%');
DELETE FROM messages WHERE room_id IN (SELECT r.id FROM chat_rooms r JOIN demo_keys o ON o.id = r.pool_id AND o.k LIKE 'old:%');
DELETE FROM chat_room_members WHERE room_id IN (SELECT r.id FROM chat_rooms r JOIN demo_keys o ON o.id = r.pool_id AND o.k LIKE 'old:%');
DELETE FROM chat_rooms WHERE pool_id IN (SELECT id FROM demo_keys WHERE k LIKE 'old:%');
DELETE FROM impersonation_grants WHERE pool_id IN (SELECT id FROM demo_keys WHERE k LIKE 'old:%');
DELETE FROM mission_interests WHERE mission_id IN (
  SELECT mi.id FROM missions mi JOIN posts po ON po.id = mi.post_id JOIN demo_keys o ON o.id = po.pool_id AND o.k LIKE 'old:%');
DELETE FROM missions WHERE post_id IN (SELECT po.id FROM posts po JOIN demo_keys o ON o.id = po.pool_id AND o.k LIKE 'old:%');
DELETE FROM post_likes WHERE post_id IN (SELECT po.id FROM posts po JOIN demo_keys o ON o.id = po.pool_id AND o.k LIKE 'old:%');
DELETE FROM posts WHERE pool_id IN (SELECT id FROM demo_keys WHERE k LIKE 'old:%');
DELETE FROM pairings WHERE pool_id IN (SELECT id FROM demo_keys WHERE k LIKE 'old:%');
DELETE FROM join_codes WHERE pool_id IN (SELECT id FROM demo_keys WHERE k LIKE 'old:%');
DELETE FROM pool_members WHERE pool_id IN (SELECT id FROM demo_keys WHERE k LIKE 'old:%');
DELETE FROM pools WHERE id IN (SELECT id FROM demo_keys WHERE k LIKE 'old:%');
DELETE FROM demo_keys;

-- ---------------------------------------------------------------------------
-- 1) คน 25 คน → บัญชีผู้ใช้ (มีอยู่แล้ว = อัปเดตชื่อ รูป และรหัสผ่าน · 9 คนใช้อีเมลเดียวกับ seed.js)
-- ---------------------------------------------------------------------------
CREATE TABLE demo_people (
  slug        VARCHAR(20)  NOT NULL PRIMARY KEY, -- ส่วนหน้าของอีเมล: fah → fah@demo.test
  real_name   VARCHAR(100) NOT NULL,
  nickname    VARCHAR(50)  NOT NULL,
  photo_key   VARCHAR(40)  NULL,                 -- รูปโปรไฟล์จริงจากชุดที่มีให้
  role        VARCHAR(10)  NOT NULL,             -- SENIOR / JUNIOR / OBSERVER
  is_admin    TINYINT      NOT NULL,
  avatar_name VARCHAR(40)  NULL,                 -- อวตาร: พี่ และผู้สังเกตการณ์ที่เดิมเป็นพี่ (ต้องมีทั้งชื่อและรูป)
  avatar_key  VARCHAR(40)  NULL,
  base_role   VARCHAR(10)  NULL,                 -- ผู้สังเกตการณ์จำบทบาทเดิมไว้ (ย้ายกลับได้ถูก)
  joined_mins INT          NOT NULL              -- เข้าบ้านกี่นาทีก่อนตอนรัน
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

INSERT INTO demo_people VALUES
  -- ผู้สังเกตการณ์ 2 คน · โอม = คนสร้างบ้าน + ผู้ดูแล (ย้ายตัวเองจากพี่ไปเป็นผู้สังเกตการณ์) · ฝน = ผู้ดูแลคนที่ 3
  ('om',      'โอฬาร เกียรติกุล',      'โอม',     'p-coffee',    'OBSERVER', 1, 'จิ้งจอกจิบชา',    'fox',     'SENIOR', 12960),
  ('fon',     'ฝนทิพย์ พรหมมา',        'ฝน',      'p-moon',      'OBSERVER', 1, 'ยูนิคอร์นสายรุ้ง', 'unicorn', 'SENIOR', 12900),
  -- พี่เทค 10 คน · ต้น = ผู้ดูแลคนที่ 2 · มิว = ผู้ดูแลคนที่ 4 (บัญชีหลักที่ใช้โชว์)
  ('ton',     'ธนกฤต ใจดี',            'ต้น',     'p-coffee',    'SENIOR',   1, 'ขนมปังปิ้ง',     'bee',     NULL,     12900),
  ('mew',     'มนัสวี สายลม',          'มิว',     'p-guitar',    'SENIOR',   1, 'เมฆน้อย',        'whale',   NULL,     12900),
  ('ploy',    'พิมพ์พลอย นาคทอง',      'พลอย',    'p-palette',   'SENIOR',   0, 'ปิ่นโต',          'rabbit',  NULL,     12900),
  ('prae',    'แพรวา จันทร์เพ็ญ',       'แพร',     'p-books',     'SENIOR',   0, 'แพนด้าขี้เซา',   'panda',   NULL,     12900),
  ('jay',     'เจษฎา ศรีสุข',          'เจ',      'p-moon',      'SENIOR',   0, 'นกฮูกยามดึก',    'owl',     NULL,     12900),
  ('poom',    'ภูมิพัฒน์ อินทร์แก้ว',   'ภูมิ',     'p-ball',      'SENIOR',   0, 'เสือยิ้ม',        'tiger',   NULL,     12900),
  ('bitoey',  'ใบเตย สุขประเสริฐ',     'ใบเตย',   'p-sunflower', 'SENIOR',   0, 'กบกระโดด',       'frog',    NULL,     12900),
  ('captain', 'ณัฐพล ทะเลทอง',         'กัปตัน',   'p-rocket',    'SENIOR',   0, 'หมึกแปดขา',      'octopus', NULL,     12900),
  ('new',     'นิวัฒน์ ศรีวงศ์',        'นิว',     'p-bike',      'SENIOR',   0, 'เพนกวินเดินช้า', 'penguin', NULL,     12900),
  ('aom',     'ออมสิน ชัยมงคล',        'ออม',     'p-cactus',    'SENIOR',   0, 'เต่าซิ่ง',        'turtle',  NULL,     12900),
  -- น้องเทค 13 คน · โอ๊ตเพิ่งเข้าบ้านวันนี้ ยังไม่จับคู่
  ('fah',     'ฟ้าใส เรืองชัย',        'ฟ้า',     'p-melon',     'JUNIOR',   0, NULL,             NULL,      NULL,     12900),
  ('boss',    'ปิยะวัฒน์ วงศ์ดี',      'บอส',     'p-ball',      'JUNIOR',   0, NULL,             NULL,      NULL,     12900),
  ('noey',    'ณัฐธิดา ทองคำ',         'เนย',     'p-donut',     'JUNIOR',   0, NULL,             NULL,      NULL,     12900),
  ('kwang',   'กัลยรัตน์ ภูผา',        'กวาง',    'p-sunflower', 'JUNIOR',   0, NULL,             NULL,      NULL,     12900),
  ('sun',     'ศุภกร คงมั่น',          'ซัน',     'p-bike',      'JUNIOR',   0, NULL,             NULL,      NULL,     12900),
  ('mind',    'ธันยพร มีสุข',          'มายด์',   'p-moon',      'JUNIOR',   0, NULL,             NULL,      NULL,     12900),
  ('tarn',    'ตาลตะวัน บุญมา',        'ตาล',     'p-books',     'JUNIOR',   0, NULL,             NULL,      NULL,     12900),
  ('pan',     'ปัณณวิชญ์ รุ่งเรือง',    'ปั้น',     'p-palette',   'JUNIOR',   0, NULL,             NULL,      NULL,     12900),
  ('namwan',  'กชกร หวานใจ',           'น้ำหวาน', 'p-melon',     'JUNIOR',   0, NULL,             NULL,      NULL,     12900),
  ('fern',    'ภัทราพร ใบไม้',         'เฟิร์น',   'p-cactus',    'JUNIOR',   0, NULL,             NULL,      NULL,     12900),
  ('bam',     'พิชญาภา ดวงดี',         'แบม',     'p-donut',     'JUNIOR',   0, NULL,             NULL,      NULL,     12900),
  ('ice',     'อิทธิพล แสงทอง',        'ไอซ์',    'p-rocket',    'JUNIOR',   0, NULL,             NULL,      NULL,     12900),
  ('oat',     'ธีรภัทร์ คำแสง',        'โอ๊ต',    NULL,          'JUNIOR',   0, NULL,             NULL,      NULL,     120);

-- รูปโปรไฟล์ตัวจริง: รูป 1–25 คนละรูป สุ่มครั้งเดียวตอนเขียนไฟล์ → รันซ้ำได้รูปเดิมทุกครั้ง
--   รูปอยู่ที่ https://hapau781naljawoc.public.blob.vercel-storage.com/img/<เลข>.png
--   อยากสลับรูปของใคร แก้ตัวเลขในตารางนี้ (เลขห้ามซ้ำ) · มีรูปนี้แล้วเว็บจะใช้แทนรูปจากชุด (photo_key)
CREATE TABLE demo_photos (
  slug VARCHAR(20) NOT NULL PRIMARY KEY,
  n    INT         NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

INSERT INTO demo_photos VALUES
  ('om', 8),
  ('fon', 16),
  ('ton', 19),
  ('mew', 13),
  ('ploy', 4),
  ('prae', 21),
  ('jay', 6),
  ('poom', 7),
  ('bitoey', 3),
  ('captain', 25),
  ('new', 1),
  ('aom', 15),
  ('fah', 20),
  ('boss', 24),
  ('noey', 23),
  ('kwang', 14),
  ('sun', 11),
  ('mind', 22),
  ('tarn', 10),
  ('pan', 17),
  ('namwan', 18),
  ('fern', 5),
  ('bam', 9),
  ('ice', 2),
  ('oat', 12);

INSERT INTO users (email, password_hash, real_name, nickname, photo_key, photo_url, contact1)
SELECT CONCAT(dp.slug, '@demo.test'),
       '$2b$10$qTPz5gbJiywpgDZFEYvhYezl0A32ljOAD9KsvbRu0NYSlnpjrhVrm', -- bcrypt ของ demo1234
       dp.real_name, dp.nickname, dp.photo_key,
       CONCAT('https://hapau781naljawoc.public.blob.vercel-storage.com/img/', ph.n, '.png'),
       CONCAT('IG: ', dp.slug, '.demo')
  FROM demo_people dp
  LEFT JOIN demo_photos ph ON ph.slug = dp.slug
ON DUPLICATE KEY UPDATE
  password_hash = VALUES(password_hash), real_name = VALUES(real_name), nickname = VALUES(nickname),
  photo_key = VALUES(photo_key), photo_url = VALUES(photo_url), contact1 = VALUES(contact1), contact2 = NULL;

-- ---------------------------------------------------------------------------
-- 2) บ้าน + รหัสเข้าบ้าน + สมาชิก
-- ---------------------------------------------------------------------------
INSERT INTO pools (name, description, start_at, end_at, created_by_id, created_at)
SELECT 'บ้านพี่เทคน้องเทค รุ่น 69',
       'พี่ดูแลน้องแบบลับ ๆ ผ่านอวตาร ทำภารกิจช่วยกัน สะสมคะแนนวิบากกรรม แล้วมาลุ้นกันในวันเฉลย 🎉',
       DATE_FORMAT(UTC_TIMESTAMP() - INTERVAL 7 DAY, '%Y-%m-%d %H:00:00'), -- เริ่มไปแล้ว 7 วัน (ปัดเป็นต้นชั่วโมง)
       DATE_FORMAT(UTC_TIMESTAMP() + INTERVAL 7 DAY, '%Y-%m-%d %H:00:00'), -- จบอีก 7 วัน → ยังไม่เฉลย
       u.id,
       UTC_TIMESTAMP(3) - INTERVAL 9 DAY
  FROM users u WHERE u.email = 'om@demo.test';

INSERT INTO demo_keys (k, id)
SELECT 'pool', p.id FROM pools p JOIN users u ON u.id = p.created_by_id
 WHERE p.name = 'บ้านพี่เทคน้องเทค รุ่น 69' AND u.email = 'om@demo.test';

-- พิมพ์ PTAKE-P69 / ptake-n69 ก็ได้ ระบบตัดขีดและแปลงเป็นตัวใหญ่ก่อนค้น
INSERT INTO join_codes (pool_id, role, code)
SELECT id, 'SENIOR', 'PTAKEP69' FROM demo_keys WHERE k = 'pool'
UNION ALL
SELECT id, 'JUNIOR', 'PTAKEN69' FROM demo_keys WHERE k = 'pool';

INSERT INTO pool_members (pool_id, user_id, role, is_admin, status, avatar_name, avatar_key, base_role, joined_at)
SELECT pk.id, u.id, dp.role, dp.is_admin, 'ACTIVE', dp.avatar_name, dp.avatar_key, dp.base_role,
       UTC_TIMESTAMP(3) - INTERVAL dp.joined_mins MINUTE
  FROM demo_people dp
  JOIN users u      ON u.email = CONCAT(dp.slug, '@demo.test')
  JOIN demo_keys pk ON pk.k = 'pool';

INSERT INTO demo_keys (k, id)
SELECT CONCAT('m:', dp.slug), m.id
  FROM demo_people dp
  JOIN users u        ON u.email = CONCAT(dp.slug, '@demo.test')
  JOIN demo_keys pk   ON pk.k = 'pool'
  JOIN pool_members m ON m.pool_id = pk.id AND m.user_id = u.id;

-- ---------------------------------------------------------------------------
-- 3) คู่ + ห้องคู่ (ห้องอวตาร) + ห้องตัวจริง
-- ---------------------------------------------------------------------------
CREATE TABLE demo_pairs (
  k            VARCHAR(20) NOT NULL PRIMARY KEY, -- ชื่อเรียกของคู่ = ชื่อน้อง (ice_old = คู่เก่าของไอซ์)
  senior       VARCHAR(20) NOT NULL,
  junior       VARCHAR(20) NOT NULL,
  created_mins INT         NOT NULL,
  ended_mins   INT         NULL                  -- มีค่า = คู่จบแล้ว (ย้ายคู่) ห้องกลายเป็นอ่านอย่างเดียว
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

INSERT INTO demo_pairs VALUES
  ('fah',     'mew',     'fah',    11520, NULL), -- สุ่มจับคู่ไว้ 8 วันก่อน (ก่อนเริ่ม)
  ('boss',    'mew',     'boss',   11520, NULL),
  ('noey',    'ploy',    'noey',   11520, NULL),
  ('kwang',   'ploy',    'kwang',  11520, NULL),
  ('sun',     'ton',     'sun',    11520, NULL),
  ('tarn',    'prae',    'tarn',   11520, NULL),
  ('mind',    'jay',     'mind',   11520, NULL),
  ('pan',     'poom',    'pan',    11520, NULL),
  ('namwan',  'bitoey',  'namwan', 11520, NULL),
  ('fern',    'captain', 'fern',   11520, NULL),
  ('bam',     'new',     'bam',    11520, NULL),
  ('ice_old', 'new',     'ice',    11520, 7200), -- ผู้ดูแลย้ายไอซ์ไปให้ออมเมื่อ 5 วันก่อน
  ('ice',     'aom',     'ice',    7200,  NULL);

INSERT INTO pairings (pool_id, senior_id, junior_id, active_junior_id, created_at, ended_at)
SELECT pk.id, s.id, j.id,
       IF(dp.ended_mins IS NULL, j.id, NULL), -- คู่ที่ยังใช้งาน: ล็อกน้องไว้ (น้องมีคู่ได้คู่เดียว)
       UTC_TIMESTAMP(3) - INTERVAL dp.created_mins MINUTE,
       UTC_TIMESTAMP(3) - INTERVAL dp.ended_mins MINUTE
  FROM demo_pairs dp
  JOIN demo_keys pk ON pk.k = 'pool'
  JOIN demo_keys s  ON s.k = CONCAT('m:', dp.senior)
  JOIN demo_keys j  ON j.k = CONCAT('m:', dp.junior)
 ORDER BY dp.created_mins DESC, dp.k;

INSERT INTO demo_keys (k, id)
SELECT CONCAT('p:', dp.k), pr.id
  FROM demo_pairs dp
  JOIN demo_keys s ON s.k = CONCAT('m:', dp.senior)
  JOIN demo_keys j ON j.k = CONCAT('m:', dp.junior)
  JOIN pairings pr ON pr.senior_id = s.id AND pr.junior_id = j.id;

INSERT INTO chat_rooms (pool_id, type, pairing_id, closed_at, created_at)
SELECT pk.id, 'PAIR', p.id,
       UTC_TIMESTAMP(3) - INTERVAL dp.ended_mins MINUTE,
       UTC_TIMESTAMP(3) - INTERVAL dp.created_mins MINUTE
  FROM demo_pairs dp
  JOIN demo_keys pk ON pk.k = 'pool'
  JOIN demo_keys p  ON p.k = CONCAT('p:', dp.k)
 ORDER BY dp.created_mins DESC, dp.k;

INSERT INTO demo_keys (k, id)
SELECT CONCAT('r:', dp.k), r.id
  FROM demo_pairs dp
  JOIN demo_keys p ON p.k = CONCAT('p:', dp.k)
  JOIN chat_rooms r ON r.pairing_id = p.id;

INSERT INTO chat_room_members (room_id, member_id)
SELECT r.id, s.id FROM demo_pairs dp
  JOIN demo_keys r ON r.k = CONCAT('r:', dp.k) JOIN demo_keys s ON s.k = CONCAT('m:', dp.senior)
UNION ALL
SELECT r.id, j.id FROM demo_pairs dp
  JOIN demo_keys r ON r.k = CONCAT('r:', dp.k) JOIN demo_keys j ON j.k = CONCAT('m:', dp.junior);

-- ห้องตัวจริง (DIRECT): คุยด้วยโปรไฟล์จริง · dm_key = "<poolId>:<memberId เล็ก>:<memberId ใหญ่>" แบบเดียวกับ chat.js
CREATE TABLE demo_dms (
  k            VARCHAR(30) NOT NULL PRIMARY KEY,
  a            VARCHAR(20) NOT NULL,
  b            VARCHAR(20) NOT NULL,
  created_mins INT         NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

INSERT INTO demo_dms VALUES
  -- พี่ ↔ พี่ จากภารกิจ (mew-ploy = คุยกันก่อน การ์ดภารกิจจะโผล่ตอนพลอยรับภารกิจสด · mew-fah = มิวทักฟ้าด้วยตัวจริง)
  ('mew-ploy',       'mew',     'ploy',    1600),
  ('mew-fah',        'mew',     'fah',     2000),
  ('ton-jay',        'ton',     'jay',     330),
  ('ton-poom',       'ton',     'poom',    320),
  ('ton-bitoey',     'ton',     'bitoey',  300),
  ('ploy-poom',      'ploy',    'poom',    1470),
  ('ploy-new',       'ploy',    'new',     1440),
  ('prae-jay',       'prae',    'jay',     6230),
  ('prae-aom',       'prae',    'aom',     4620),
  ('captain-aom',    'captain', 'aom',     5960),
  ('bitoey-captain', 'bitoey',  'captain', 1150),
  ('bitoey-new',     'bitoey',  'new',     1100),
  ('new-poom',       'new',     'poom',    3150),
  -- น้อง ↔ น้อง · น้อง → ตัวจริงของพี่ที่สงสัย · พี่ → น้อง · ผู้สังเกตการณ์ ↔ ผู้สังเกตการณ์
  ('fah-boss',       'fah',     'boss',    3600),
  ('noey-kwang',     'noey',    'kwang',   55),
  ('boss-ton',       'boss',    'ton',     3400),
  ('ton-fah',        'ton',     'fah',     2500),
  ('fon-om',         'fon',     'om',      4000);

INSERT INTO chat_rooms (pool_id, type, dm_key, created_at)
SELECT pk.id, 'DIRECT', CONCAT(pk.id, ':', LEAST(a.id, b.id), ':', GREATEST(a.id, b.id)),
       UTC_TIMESTAMP(3) - INTERVAL d.created_mins MINUTE
  FROM demo_dms d
  JOIN demo_keys pk ON pk.k = 'pool'
  JOIN demo_keys a  ON a.k = CONCAT('m:', d.a)
  JOIN demo_keys b  ON b.k = CONCAT('m:', d.b)
 ORDER BY d.created_mins DESC;

INSERT INTO demo_keys (k, id)
SELECT CONCAT('r:', d.k), r.id
  FROM demo_dms d
  JOIN demo_keys pk ON pk.k = 'pool'
  JOIN demo_keys a  ON a.k = CONCAT('m:', d.a)
  JOIN demo_keys b  ON b.k = CONCAT('m:', d.b)
  JOIN chat_rooms r ON r.dm_key = CONCAT(pk.id, ':', LEAST(a.id, b.id), ':', GREATEST(a.id, b.id));

INSERT INTO chat_room_members (room_id, member_id)
SELECT r.id, a.id FROM demo_dms d
  JOIN demo_keys r ON r.k = CONCAT('r:', d.k) JOIN demo_keys a ON a.k = CONCAT('m:', d.a)
UNION ALL
SELECT r.id, b.id FROM demo_dms d
  JOIN demo_keys r ON r.k = CONCAT('r:', d.k) JOIN demo_keys b ON b.k = CONCAT('m:', d.b);

-- ---------------------------------------------------------------------------
-- 4) โพสต์ธรรมดา 14 + โพสต์ภารกิจ 9 (พี่เท่านั้นที่เห็น) + คนกดสนใจ + ไลก์
-- ---------------------------------------------------------------------------
CREATE TABLE demo_posts (
  k      VARCHAR(10) NOT NULL PRIMARY KEY, -- p01..p14 = โพสต์ธรรมดา · m1..m9 = โพสต์ภารกิจ
  author VARCHAR(20) NOT NULL,
  kind   VARCHAR(10) NOT NULL,
  body   TEXT        NOT NULL,
  mins   INT         NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

INSERT INTO demo_posts VALUES
  ('p01', 'om',      'NORMAL',  'ยินดีต้อนรับสู่บ้านพี่เทคน้องเทค รุ่น 69 🎉 กติกาง่าย ๆ: พี่ดูแลน้องผ่านอวตาร น้องสะสมคะแนนเพื่อปลดคำใบ้ แล้วมาลุ้นกันวันเฉลย ห้ามบอกใครนะว่าเป็นพี่เทคของใคร 🤫', 9500),
  ('p02', 'fon',     'NORMAL',  'ตารางกิจกรรมสัปดาห์นี้ 📅 จันทร์ ซ้อมเชียร์ · พุธ กิจกรรมรวมรุ่น · ศุกร์ ปาร์ตี้เล็ก ๆ ที่ลานกิจกรรม', 8600),
  ('p03', 'fah',     'NORMAL',  'ร้านข้าวมันไก่หน้าคณะอร่อยมาก ใครยังไม่ลองต้องลอง! 🍗', 5700),
  ('p04', 'boss',    'NORMAL',  'มีใครมีสรุปบทที่ 3 วิชาเขียนโปรแกรมเว็บไหมครับ ผมจดไม่ทัน 🙏', 4800),
  ('p05', 'mind',    'NORMAL',  'ขอบคุณพี่นกฮูกยามดึกสำหรับขนมเมื่อเช้านะคะ ตื่นทันเรียน 8 โมงเพราะพี่เลย 🥹', 5500),
  ('p06', 'tarn',    'NORMAL',  'ใครรู้บ้างว่าพี่เทคใช้อวตารหลายตัวได้ไหม 🤔 วันนี้พี่เราพิมพ์ไม่เหมือนเดิมเลย', 4300),
  ('p07', 'ton',     'NORMAL',  'พรุ่งนี้ซ้อมเชียร์ 5 โมงเย็นที่สนาม ใส่เสื้อสีฟ้ากันนะทุกคน 💙', 2880),
  ('p08', 'prae',    'NORMAL',  'ตึกเรียนรวมแอร์เย็นมาก พกเสื้อคลุมกันด้วยนะน้อง ๆ 🧥', 1700),
  ('p09', 'namwan',  'NORMAL',  'พรุ่งนี้ต้องขึ้นร้องเพลงบนเวทีแล้ว ตื่นเต้นจนนอนไม่หลับ 😭', 1250),
  ('p10', 'captain', 'NORMAL',  'ใครอยากเล่นบอร์ดเกมเย็นนี้ ห้องชมรมว่างนะ 🎲', 1100),
  ('p11', 'pan',     'NORMAL',  'ป้ายเชียร์ของใครสวยสุดในงานเมื่อวาน โหวตกันหน่อย 🎨', 480),
  ('p12', 'sun',     'NORMAL',  'ซ้อมบอลวันนี้ร้อนมากกก ☀️', 200),
  ('p13', 'oat',     'NORMAL',  'สวัสดีครับ เพิ่งเข้าบ้านวันนี้ ฝากตัวด้วยนะครับ 🙇', 100),
  ('p14', 'noey',    'NORMAL',  'ใครเอาโกโก้หวานน้อยมาวางหน้าห้องหนู ขอบคุณมากกก 💕', 60),
  ('m1',  'mew',     'MISSION', 'คืนนี้พี่ติดซ้อมดนตรีถึงดึก กลัวน้องฟ้าเหงา ใครว่างช่วยคุยแทนหน่อย กดรับภารกิจแล้วส่งคำขอปลอมตัวมาได้เลย 🙏', 90),
  ('m2',  'ton',     'MISSION', 'ซันซ้อมบอลเสร็จประมาณ 6 โมงเย็น ใครอยู่แถวสนามช่วยเอาน้ำเย็นไปวางที่ม้านั่งข้างสนามให้หน่อย 🥤', 360),
  ('m3',  'ploy',    'MISSION', 'ช่วงพักเที่ยงพรุ่งนี้ ช่วยซื้อโกโก้หวานน้อยไปวางหน้าห้องเรียนน้องเนยให้หน่อย ☕', 1500),
  ('m4',  'prae',    'MISSION', 'พรุ่งนี้วันเกิดน้องตาล อยากได้คนลายมือสวยช่วยเขียนการ์ดอวยพร (พี่ลายมือไม่สวย 😅)', 4680),
  ('m5',  'jay',     'MISSION', 'พรุ่งนี้มายด์เรียน 8 โมง กลัวน้องไม่ได้กินข้าวเช้า ใครตื่นเช้าช่วยวางขนมไว้ที่โต๊ะให้หน่อย 🥐', 6250),
  ('m6',  'captain', 'MISSION', 'สัปดาห์หน้าพี่สอบหนักมาก อยากได้คนช่วยคุยกับน้องเฟิร์นแทนสักวันสองวัน ขอสิทธิ์สวมรอยมาได้เลย', 6000),
  ('m7',  'bitoey',  'MISSION', 'พรุ่งนี้น้องน้ำหวานร้องเพลงบนเวทีงานคณะ ใครมีกล้องช่วยถ่ายรูปสวย ๆ ให้หน่อย 📸', 1200),
  ('m8',  'new',     'MISSION', 'พยากรณ์บอกว่าฝนจะตกเย็นนี้ ใครผ่านตึกเรียนรวมช่วยเอาร่มไปฝากน้องแบมหน่อย ☂️', 3180),
  ('m9',  'poom',    'MISSION', 'น้องปั้นสีไม้หมด พี่อยากทำป้ายเชียร์ให้น้องด้วย ใครมีสีไม้ให้ยืมสักกล่องบ้าง 🎨', 180);

INSERT INTO posts (pool_id, author_id, kind, body, created_at)
SELECT pk.id, a.id, dp.kind, dp.body, UTC_TIMESTAMP(3) - INTERVAL dp.mins MINUTE
  FROM demo_posts dp
  JOIN demo_keys pk ON pk.k = 'pool'
  JOIN demo_keys a  ON a.k = CONCAT('m:', dp.author)
 ORDER BY dp.mins DESC;

INSERT INTO demo_keys (k, id)
SELECT CONCAT('post:', dp.k), p.id
  FROM demo_posts dp
  JOIN demo_keys pk ON pk.k = 'pool'
  JOIN posts p      ON p.pool_id = pk.id AND p.body = dp.body;

-- ภารกิจ 9 อัน ครบ 5 สถานะ × 3 แท็ก (เจ้าของภารกิจ = คนเขียนโพสต์)
CREATE TABLE demo_missions (
  k              VARCHAR(10) NOT NULL PRIMARY KEY,
  title          VARCHAR(80) NOT NULL,
  tag            VARCHAR(12) NOT NULL,
  status         VARCHAR(10) NOT NULL,
  doer           VARCHAR(20) NULL,
  accepted_mins  INT         NULL,
  submitted_mins INT         NULL,
  confirmed_mins INT         NULL,
  cancelled_mins INT         NULL,
  cancelled_by   VARCHAR(20) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

INSERT INTO demo_missions VALUES
  ('m1', 'หาคนสวมรอยคุยกับฟ้า',                      'IMPERSONATE', 'OPEN',      NULL,      NULL, NULL, NULL, NULL, NULL),  -- โชว์: พลอยรับสด → มิวตอบรับ → อนุญาตสวมรอย → ยืนยัน
  ('m2', 'ฝากน้ำเย็นให้น้องซันหลังซ้อมบอล',             'DELIVERY',    'OPEN',      NULL,      NULL, NULL, NULL, NULL, NULL),  -- โชว์: ต้นเลือกคนทำจาก 3 คน
  ('m3', 'ฝากโกโก้หวานน้อยให้น้องเนย',                  'DELIVERY',    'SUBMITTED', 'poom',    1400, 90,   NULL, NULL, NULL),  -- โชว์: พลอยกดยืนยัน
  ('m4', 'ช่วยเขียนการ์ดวันเกิดให้น้องตาล',              'OTHER',       'CONFIRMED', 'jay',     4560, 3120, 3000, NULL, NULL),
  ('m5', 'ฝากขนมไปวางที่โต๊ะน้องมายด์ก่อนเรียน 8 โมง',   'DELIVERY',    'CONFIRMED', 'prae',    6200, 5560, 5530, NULL, NULL),
  ('m6', 'ขอคนสวมรอยคุยกับน้องเฟิร์นช่วงสอบ',            'IMPERSONATE', 'CONFIRMED', 'aom',     5940, 5500, 5400, NULL, NULL),
  ('m7', 'หาคนช่วยถ่ายรูปน้องน้ำหวานตอนขึ้นเวที',         'OTHER',       'ACCEPTED',  'captain', 1000, NULL, NULL, NULL, NULL),
  ('m8', 'ฝากร่มให้น้องแบม ฝนน่าจะตกเย็นนี้',             'DELIVERY',    'CANCELLED', NULL,      NULL, NULL, NULL, 2940, 'new'),
  ('m9', 'ใครมีสีไม้ให้ยืมบ้าง จะทำป้ายเชียร์น้องปั้น',     'OTHER',       'OPEN',      NULL,      NULL, NULL, NULL, NULL, NULL);  -- โชว์: พี่คนไหนก็ได้กดสนใจ

INSERT INTO missions (post_id, title, tag, status, doer_id, accepted_at, submitted_at, confirmed_at, cancelled_at, cancelled_by_id)
SELECT p.id, dm.title, dm.tag, dm.status, d.id,
       UTC_TIMESTAMP(3) - INTERVAL dm.accepted_mins MINUTE,  -- ค่า NULL ลบเวลา = NULL (ยังไม่ถึงขั้นนั้น)
       UTC_TIMESTAMP(3) - INTERVAL dm.submitted_mins MINUTE,
       UTC_TIMESTAMP(3) - INTERVAL dm.confirmed_mins MINUTE,
       UTC_TIMESTAMP(3) - INTERVAL dm.cancelled_mins MINUTE,
       c.id
  FROM demo_missions dm
  JOIN demo_keys p      ON p.k = CONCAT('post:', dm.k)
  LEFT JOIN demo_keys d ON d.k = CONCAT('m:', dm.doer)
  LEFT JOIN demo_keys c ON c.k = CONCAT('m:', dm.cancelled_by);

INSERT INTO demo_keys (k, id)
SELECT CONCAT('mis:', dm.k), mi.id
  FROM demo_missions dm
  JOIN demo_keys p ON p.k = CONCAT('post:', dm.k)
  JOIN missions mi ON mi.post_id = p.id;

CREATE TABLE demo_interests (
  mission VARCHAR(10) NOT NULL,
  member  VARCHAR(20) NOT NULL,
  mins    INT         NOT NULL,
  PRIMARY KEY (mission, member)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

INSERT INTO demo_interests VALUES
  ('m2', 'jay', 330), ('m2', 'poom', 320), ('m2', 'bitoey', 300),
  ('m3', 'poom', 1470), ('m3', 'new', 1440), ('m4', 'jay', 4650), ('m4', 'aom', 4620),
  ('m5', 'prae', 6230), ('m6', 'aom', 5960), ('m7', 'captain', 1150), ('m7', 'new', 1100),
  ('m8', 'poom', 3150);

INSERT INTO mission_interests (mission_id, member_id, created_at)
SELECT mi.id, m.id, UTC_TIMESTAMP(3) - INTERVAL i.mins MINUTE
  FROM demo_interests i
  JOIN demo_keys mi ON mi.k = CONCAT('mis:', i.mission)
  JOIN demo_keys m  ON m.k = CONCAT('m:', i.member);

CREATE TABLE demo_likes (
  post   VARCHAR(10) NOT NULL,
  member VARCHAR(20) NOT NULL,
  PRIMARY KEY (post, member)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

INSERT INTO demo_likes VALUES
  ('p01','ton'),('p01','mew'),('p01','ploy'),('p01','prae'),('p01','jay'),('p01','poom'),('p01','bitoey'),('p01','captain'),('p01','new'),
  ('p01','aom'),('p01','fah'),('p01','boss'),('p01','noey'),('p01','kwang'),('p01','sun'),('p01','mind'),('p01','tarn'),('p01','fon'),
  ('p02','om'),('p02','ton'),('p02','fah'),('p02','noey'),('p02','sun'),('p02','pan'),('p02','namwan'),('p02','fern'),('p02','bam'),('p02','ice'),
  ('p03','boss'),('p03','kwang'),('p03','mind'),('p03','tarn'),('p03','mew'),('p03','poom'),('p03','sun'),
  ('p04','fah'),('p04','pan'),('p04','ice'),('p04','jay'),
  ('p05','jay'),('p05','prae'),('p05','tarn'),('p05','fah'),('p05','noey'),('p05','om'),
  ('p06','fah'),('p06','boss'),('p06','mind'),('p06','namwan'),('p06','new'),
  ('p07','om'),('p07','fon'),('p07','sun'),('p07','fah'),('p07','boss'),('p07','mew'),('p07','ploy'),('p07','captain'),('p07','pan'),
  ('p08','tarn'),('p08','kwang'),('p08','noey'),('p08','bitoey'),('p08','fern'),('p08','bam'),
  ('p09','bitoey'),('p09','fah'),('p09','noey'),('p09','kwang'),('p09','tarn'),('p09','captain'),('p09','fern'),('p09','om'),
  ('p10','aom'),('p10','jay'),('p10','poom'),('p10','new'),
  ('p11','poom'),('p11','sun'),('p11','ice'),('p11','bam'),
  ('p12','ton'),('p12','boss'),('p12','pan'),
  ('p13','om'),('p13','fon'),('p13','ton'),('p13','sun'),('p13','fah'),
  ('p14','ploy'),('p14','kwang'),('p14','fah'),('p14','tarn'),('p14','poom'),('p14','mind'),
  ('m1','ton'),('m2','jay'),('m2','poom'),('m4','jay'),('m6','aom'),('m7','captain');

-- เวลาไลก์ = หลังโพสต์ 5–124 นาที (คิดจากชื่อคนกด ให้กระจายแต่ได้ค่าเดิมทุกครั้ง) และไม่เลยเวลาปัจจุบัน
-- คิดจำนวนนาทีในตารางย่อยก่อน แล้วค่อยใช้ INTERVAL x.after_mins MINUTE
-- (ห้ามเขียน INTERVAL ตามด้วยวงเล็บ: TiDB อ่านเป็นฟังก์ชัน INTERVAL() คนละตัว แล้วขึ้น error 1064)
INSERT INTO post_likes (post_id, member_id, created_at)
SELECT x.post_id, x.member_id, LEAST(x.posted_at + INTERVAL x.after_mins MINUTE, UTC_TIMESTAMP(3))
  FROM (
    SELECT p.id AS post_id, m.id AS member_id, po.created_at AS posted_at,
           5 + CRC32(l.member) MOD 120 AS after_mins
      FROM demo_likes l
      JOIN demo_keys p ON p.k = CONCAT('post:', l.post)
      JOIN posts po    ON po.id = p.id
      JOIN demo_keys m ON m.k = CONCAT('m:', l.member)
  ) x;

-- ---------------------------------------------------------------------------
-- 5) สิทธิ์สวมรอย 7 อัน ครบทุกสถานะ
-- ---------------------------------------------------------------------------
CREATE TABLE demo_grants (
  k              VARCHAR(10) NOT NULL PRIMARY KEY,
  impersonator   VARCHAR(20) NOT NULL,
  pair           VARCHAR(20) NOT NULL, -- คู่ที่ขอสวมรอย (พี่เจ้าของ = พี่ของคู่นั้น)
  status         VARCHAR(10) NOT NULL,
  end_reason     VARCHAR(15) NULL,
  requested_mins INT         NOT NULL,
  responded_mins INT         NULL,
  accepted_mins  INT         NULL,     -- อายุสิทธิ์ 24 ชม. นับจากตอนอนุญาต
  ended_mins     INT         NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

INSERT INTO demo_grants VALUES
  ('g1', 'ploy',    'fah',     'ENDED',    'EXPIRED',      2900, 2860, 2860, 1420), -- พลอยเคยช่วยคุยแทนเมื่อ 2 วันก่อน หมดอายุแล้ว (เหลือแต่ป้ายในห้อง)
  ('g2', 'ton',     'boss',    'ACTIVE',   NULL,           4380, 4320, 4320, NULL), -- หมดเวลาแล้ว: แถวยัง ACTIVE แต่เลย 24 ชม. (ระบบตัดสินตอนอ่าน)
  ('g3', 'ton',     'pan',     'PENDING',  NULL,           40,   NULL, NULL, NULL), -- รอภูมิตอบ (ไม่อยู่ในบทโชว์)
  ('g4', 'jay',     'kwang',   'DECLINED', NULL,           3000, 2880, NULL, NULL), -- พลอยปฏิเสธ
  ('g5', 'new',     'tarn',    'ENDED',    'REVOKED',      4500, 4440, 4440, 4380), -- แพรกดยกเลิกกลางคัน
  ('g6', 'aom',     'fern',    'ENDED',    'STOPPED',      5880, 5820, 5820, 5520), -- ออมหยุดเอง (ภารกิจ m6)
  ('g7', 'captain', 'ice_old', 'ENDED',    'PAIR_CHANGED', 7500, 7440, 7440, 7200); -- จบเพราะผู้ดูแลย้ายคู่

INSERT INTO impersonation_grants
  (pool_id, pairing_id, impersonator_id, status, end_reason, active_pairing_id, requested_at, responded_at, accepted_at, expires_at, ended_at)
SELECT pk.id, p.id, i.id, g.status, g.end_reason,
       IF(g.status = 'ACTIVE', p.id, NULL), -- ล็อก "น้อง 1 คนมีคนสวมรอยได้ทีละคน"
       UTC_TIMESTAMP(3) - INTERVAL g.requested_mins MINUTE,
       UTC_TIMESTAMP(3) - INTERVAL g.responded_mins MINUTE,
       UTC_TIMESTAMP(3) - INTERVAL g.accepted_mins MINUTE,
       UTC_TIMESTAMP(3) - INTERVAL g.accepted_mins MINUTE + INTERVAL 24 HOUR,
       UTC_TIMESTAMP(3) - INTERVAL g.ended_mins MINUTE
  FROM demo_grants g
  JOIN demo_keys pk ON pk.k = 'pool'
  JOIN demo_keys p  ON p.k = CONCAT('p:', g.pair)
  JOIN demo_keys i  ON i.k = CONCAT('m:', g.impersonator)
 ORDER BY g.requested_mins DESC;

INSERT INTO demo_keys (k, id)
SELECT CONCAT('g:', g.k), ig.id
  FROM demo_grants g
  JOIN demo_keys p ON p.k = CONCAT('p:', g.pair)
  JOIN demo_keys i ON i.k = CONCAT('m:', g.impersonator)
  JOIN impersonation_grants ig ON ig.pairing_id = p.id AND ig.impersonator_id = i.id;

-- ---------------------------------------------------------------------------
-- 6) ข้อความ 179 ข้อความ (ห้องคู่ 123 + ห้องตัวจริง 56)
--    sender = ผู้ส่ง "จริง" เสมอ · grant_k มีค่า = ข้อความสวมรอย · whisper 1 = กระซิบ
--    MISSION_CARD + "ขอปลอมตัวคุยกับน้องให้นะ" = ข้อความอัตโนมัติตอนกดสนใจ (แบบเดียวกับ missions.js)
-- ---------------------------------------------------------------------------
CREATE TABLE demo_msgs (
  seq     INT          NOT NULL PRIMARY KEY,
  room    VARCHAR(30)  NOT NULL,
  sender  VARCHAR(20)  NOT NULL,
  grant_k VARCHAR(10)  NULL,
  whisper TINYINT      NOT NULL,
  kind    VARCHAR(15)  NOT NULL,
  mission VARCHAR(10)  NULL,
  body    TEXT         NOT NULL,
  mins    INT          NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

INSERT INTO demo_msgs VALUES
  -- ห้องคู่ ฟ้า ↔ เมฆน้อย (มิว) · 2 ข้อความแรกส่งก่อนกิจกรรมเริ่ม · กระซิบ 4 · พลอยเคยสวมรอย 6 (สิทธิ์หมดอายุแล้ว) · ฟ้าไม่มีข้อความใน 24 ชม.ล่าสุด จึงได้แต้มจากที่พิมพ์สดเต็มที่
  (1,   'fah', 'mew',  NULL, 0, 'TEXT', NULL, 'พรุ่งนี้กิจกรรมเริ่มแล้วนะ พี่ชื่อเมฆน้อย ฝากเนื้อฝากตัวด้วยน้า', 10260),
  (2,   'fah', 'fah',  NULL, 0, 'TEXT', NULL, 'สวัสดีค่ะพี่เมฆน้อย ตื่นเต้นมากเลยค่ะ 🥹', 10230),
  (3,   'fah', 'mew',  NULL, 0, 'TEXT', NULL, 'ปรับตัวกับคณะได้ไหม หลงตึกบ้างหรือเปล่า', 9000),
  (4,   'fah', 'fah',  NULL, 0, 'TEXT', NULL, 'หลงไปตึกวิศวะมาแล้วค่ะ 555 เกือบเข้าเรียนผิดห้อง', 8980),
  (5,   'fah', 'mew',  NULL, 0, 'TEXT', NULL, 'ปกติมาก พี่ตอนปีหนึ่งก็หลงทุกวัน เดี๋ยวก็ชิน', 8960),
  (6,   'fah', 'fah',  NULL, 0, 'TEXT', NULL, 'พี่เมฆน้อยชอบฟังเพลงแนวไหนคะ', 7300),
  (7,   'fah', 'mew',  NULL, 0, 'TEXT', NULL, 'ฟังได้หมดเลย แต่ช่วงนี้ติดเพลงอะคูสติก', 7280),
  (8,   'fah', 'fah',  NULL, 0, 'TEXT', NULL, 'เหมือนกันเลยค่ะ! หนูชอบเพลงร้องคลอกีตาร์', 7270),
  (9,   'fah', 'fah',  NULL, 1, 'TEXT', NULL, 'ช่วงนี้หนูเครียดเรื่องสอบมากเลย ไม่กล้าบอกใคร', 4400),
  (10,  'fah', 'mew',  NULL, 1, 'TEXT', NULL, 'เล่ามาได้ตลอดนะ ข้อความกระซิบมีแค่เราสองคนที่เห็น', 4380),
  (11,  'fah', 'fah',  NULL, 1, 'TEXT', NULL, 'ขอบคุณค่ะ ค่อยยังชั่วขึ้นเยอะเลย', 4370),
  (12,  'fah', 'mew',  NULL, 1, 'TEXT', NULL, 'สอบเสร็จเดี๋ยวพี่ส่งของหวานไปให้นะ', 4360),
  (13,  'fah', 'mew',  NULL, 0, 'TEXT', NULL, 'สอบเป็นยังไงบ้าง ทำได้ไหม', 2900),
  (14,  'fah', 'fah',  NULL, 0, 'TEXT', NULL, 'น่าจะผ่านค่ะ ข้อสุดท้ายเดาเอา 555', 2880),
  (15,  'fah', 'mew',  NULL, 0, 'TEXT', NULL, 'เก่งมาก พักผ่อนเยอะ ๆ นะ', 2870),
  (18,  'fah', 'ploy', 'g1', 0, 'TEXT', NULL, 'กินข้าวเย็นยังจ๊ะ วันนี้อากาศเย็นสบายเลย 😆', 2850),
  (19,  'fah', 'fah',  NULL, 0, 'TEXT', NULL, 'กินแล้วค่ะ วันนี้พี่ใช้อีโมจิเยอะผิดปกตินะคะ 🤔', 2845),
  (20,  'fah', 'ploy', 'g1', 0, 'TEXT', NULL, 'อารมณ์ดีน่ะ ซ้อมเสร็จเร็วกว่าที่คิด 😎', 2840),
  (21,  'fah', 'fah',  NULL, 0, 'TEXT', NULL, 'ดีจังค่ะ พรุ่งนี้หนูมีพรีเซนต์งานกลุ่ม', 2835),
  (22,  'fah', 'ploy', 'g1', 0, 'TEXT', NULL, 'สู้ ๆ นะ ไว้มีของอร่อยจะฝากไปให้ 🍰', 2830),
  (23,  'fah', 'ploy', 'g1', 0, 'TEXT', NULL, 'เตรียมสไลด์เสร็จยัง อยากได้กำลังใจเพิ่มไหม', 2820),
  (24,  'fah', 'fah',  NULL, 0, 'TEXT', NULL, 'เกือบเสร็จแล้วค่ะ ขอบคุณที่ถามนะคะ', 2815),
  (25,  'fah', 'ploy', 'g1', 0, 'TEXT', NULL, 'นอนเร็ว ๆ นะ พรุ่งนี้จะได้สดใส ✨', 2800),
  (26,  'fah', 'ploy', 'g1', 0, 'TEXT', NULL, 'ฝันดีจ้า 🌙', 2790),
  (181, 'fah', 'mew',  NULL, 0, 'TEXT', NULL, 'พรีเซนต์งานกลุ่มเป็นยังไงบ้าง', 1500),
  (182, 'fah', 'fah',  NULL, 0, 'TEXT', NULL, 'ผ่านไปด้วยดีค่ะ อาจารย์ชมสไลด์ด้วย 🎉', 1480),
  (16,  'fah', 'mew',  NULL, 0, 'TEXT', NULL, 'คืนนี้พี่ติดซ้อมดนตรีถึงดึกเลย ถ้าตอบช้าอย่าเพิ่งงอนนะ', 80),
  -- ห้องคู่ บอส ↔ เมฆน้อย (มิว) · ต้นเคยสวมรอย 3 ข้อความ (สิทธิ์หมดเวลาแล้ว)
  (27,  'boss', 'boss', NULL, 0, 'TEXT', NULL, 'สวัสดีครับพี่เมฆน้อย ผมบอสครับ', 8500),
  (28,  'boss', 'mew',  NULL, 0, 'TEXT', NULL, 'สวัสดีบอส ยินดีที่ได้ดูแลนะ มีอะไรถามได้ตลอด', 8480),
  (29,  'boss', 'boss', NULL, 0, 'TEXT', NULL, 'พี่ครับ พี่อยู่คณะเดียวกับผมไหม', 6000),
  (30,  'boss', 'mew',  NULL, 0, 'TEXT', NULL, 'ความลับจ้า ลองเดาจากคำใบ้ดูนะ', 5990),
  (31,  'boss', 'ton',  'g2', 0, 'TEXT', NULL, 'เมื่อวานเห็นเดินผ่านโรงอาหารนะ โบกมือให้ในใจแล้ว', 4300),
  (32,  'boss', 'boss', NULL, 0, 'TEXT', NULL, 'เฮ้ย พี่เห็นผมด้วย ตอนกี่โมงครับ', 4290),
  (33,  'boss', 'ton',  'g2', 0, 'TEXT', NULL, 'บอกเวลาก็รู้กันพอดีสิ 😏', 4280),
  (34,  'boss', 'boss', NULL, 0, 'TEXT', NULL, 'งั้นพี่ต้องนั่งโต๊ะใกล้ ๆ ผมแน่เลย', 4270),
  (35,  'boss', 'ton',  'g2', 0, 'TEXT', NULL, 'อาจจะใช่ อาจจะไม่ใช่ 555', 4260),
  (36,  'boss', 'mew',  NULL, 0, 'TEXT', NULL, 'สัปดาห์นี้งานเยอะไหม อย่าลืมพักด้วยนะ', 1500),
  (37,  'boss', 'boss', NULL, 0, 'TEXT', NULL, 'เยอะมากครับ แต่ไหวครับ', 1480),
  -- ห้องคู่ เนย ↔ ปิ่นโต (พลอย) · กระซิบ 2 · ได้โกโก้จากภารกิจ m3
  (38,  'noey', 'ploy', NULL, 0, 'TEXT', NULL, 'น้องเทคจ๋า ชอบชานมหรือโกโก้', 8700),
  (39,  'noey', 'noey', NULL, 0, 'TEXT', NULL, 'โกโก้ค่ะ หวานน้อย', 8680),
  (40,  'noey', 'ploy', NULL, 0, 'TEXT', NULL, 'รับทราบ จดไว้ในใจแล้ว 📝', 8670),
  (41,  'noey', 'noey', NULL, 0, 'TEXT', NULL, 'พี่ปิ่นโตคะ ทำไมใช้ชื่อปิ่นโตคะ', 5500),
  (42,  'noey', 'ploy', NULL, 0, 'TEXT', NULL, 'เพราะพี่ชอบทำกับข้าวใส่ปิ่นโตไปกินที่คณะ 🍱', 5480),
  (43,  'noey', 'noey', NULL, 1, 'TEXT', NULL, 'หนูทะเลาะกับเพื่อนในกลุ่มนิดหน่อย ไม่รู้จะทำยังไงดี', 3000),
  (44,  'noey', 'ploy', NULL, 1, 'TEXT', NULL, 'ลองคุยกันตรง ๆ ตอนใจเย็นแล้วนะ พี่เชื่อว่าเคลียร์กันได้', 2990),
  (45,  'noey', 'noey', NULL, 0, 'TEXT', NULL, 'เคลียร์กับเพื่อนได้แล้วนะคะ ขอบคุณพี่มาก ๆ', 1200),
  (46,  'noey', 'ploy', NULL, 0, 'TEXT', NULL, 'เย้ ดีใจด้วยนะ 🎉', 1190),
  (47,  'noey', 'noey', NULL, 0, 'TEXT', NULL, 'พี่ปิ่นโตคะ!! มีโกโก้หวานน้อยมาวางหน้าห้องหนู พี่ใช่ไหมคะ 🥹', 50),
  (48,  'noey', 'ploy', NULL, 0, 'TEXT', NULL, 'อร่อยไหม 😊', 45),
  -- ห้องคู่ กวาง ↔ ปิ่นโต (พลอย)
  (49,  'kwang', 'kwang', NULL, 0, 'TEXT', NULL, 'พี่ปิ่นโตคะ มีเทคนิคอ่านหนังสือสอบไหมคะ', 8000),
  (50,  'kwang', 'ploy',  NULL, 0, 'TEXT', NULL, 'อ่านทีละบท แล้วลองสอนเพื่อนดู จำได้ดีกว่ามาก', 7980),
  (51,  'kwang', 'kwang', NULL, 0, 'TEXT', NULL, 'ลองแล้วได้ผลจริงค่ะ เพื่อนชมด้วย 555', 4000),
  (52,  'kwang', 'ploy',  NULL, 0, 'TEXT', NULL, 'เก่งมาก เป็นติวเตอร์ประจำกลุ่มไปเลย', 3990),
  (53,  'kwang', 'kwang', NULL, 0, 'TEXT', NULL, 'พี่เป็นพี่เทคของเนยด้วยใช่ไหมคะ เนยบอกว่าพี่ชื่อปิ่นโตเหมือนกัน', 700),
  (54,  'kwang', 'ploy',  NULL, 0, 'TEXT', NULL, 'ใช่จ้า พี่ดูแลสองคนเลย ห้ามแย่งพี่กันนะ 😆', 690),
  -- ห้องคู่ ซัน ↔ ขนมปังปิ้ง (ต้น) · รอน้ำเย็นจากภารกิจ m2
  (55,  'sun', 'ton', NULL, 0, 'TEXT', NULL, 'ซันครับ พี่ขนมปังปิ้งเอง ยินดีที่ได้รู้จักนะ', 8800),
  (56,  'sun', 'sun', NULL, 0, 'TEXT', NULL, 'สวัสดีครับพี่ ชื่อน่ากินมากครับ 555', 8790),
  (57,  'sun', 'sun', NULL, 0, 'TEXT', NULL, 'พี่ครับ ผมติดทีมฟุตบอลคณะด้วย', 5000),
  (58,  'sun', 'ton', NULL, 0, 'TEXT', NULL, 'เจ๋ง! แข่งเมื่อไหร่บอกนะ จะไปเชียร์แบบลับ ๆ', 4990),
  (59,  'sun', 'sun', NULL, 0, 'TEXT', NULL, 'อาทิตย์นี้ซ้อมทุกเย็นเลยครับ เหนื่อยมาก', 1300),
  (60,  'sun', 'ton', NULL, 0, 'TEXT', NULL, 'ดื่มน้ำเยอะ ๆ นะ แดดช่วงนี้แรงมาก', 1290),
  (61,  'sun', 'ton', NULL, 0, 'TEXT', NULL, 'วันนี้ซ้อมเสร็จกี่โมง เดี๋ยวพี่ฝากอะไรไปให้', 340),
  (62,  'sun', 'sun', NULL, 0, 'TEXT', NULL, 'ประมาณ 6 โมงเย็นครับ อะไรเหรอครับ ตื่นเต้น 😳', 330),
  -- ห้องคู่ ตาล ↔ แพนด้าขี้เซา (แพร) · นิวเคยสวมรอย 2 ข้อความแล้วแพรกดยกเลิก · กระซิบ 2
  (63,  'tarn', 'prae', NULL, 0, 'TEXT', NULL, 'สวัสดีตาล พี่แพนด้าขี้เซาเอง นอนเยอะแต่ดูแลเก่งนะ 🐼', 9200),
  (64,  'tarn', 'tarn', NULL, 0, 'TEXT', NULL, 'สวัสดีค่ะพี่แพนด้า หนูก็ขี้เซาเหมือนกันค่ะ 555', 9190),
  (65,  'tarn', 'tarn', NULL, 0, 'TEXT', NULL, 'พี่คะ เรียนวิชาเลือกตัวไหนดีคะ', 6500),
  (66,  'tarn', 'prae', NULL, 0, 'TEXT', NULL, 'ถ้าชอบออกแบบ ลองวิชาออกแบบประสบการณ์ผู้ใช้ดู สนุกมาก', 6480),
  (67,  'tarn', 'new',  'g5', 0, 'TEXT', NULL, 'วันนี้ตาลใส่เสื้อสีเหลืองใช่ไหม น่ารักดี', 4420),
  (68,  'tarn', 'tarn', NULL, 0, 'TEXT', NULL, 'เอ๊ะ พี่เห็นหนูด้วยเหรอคะ วันนี้พี่พิมพ์แปลก ๆ นะ', 4410),
  (69,  'tarn', 'new',  'g5', 0, 'TEXT', NULL, 'ก็พี่เดินผ่านแถวนั้นพอดี 555', 4400),
  (70,  'tarn', 'tarn', NULL, 0, 'TEXT', NULL, 'พี่แพนด้าคะ ขอบคุณสำหรับการ์ดวันเกิดนะคะ น่ารักมาก 💛', 2950),
  (71,  'tarn', 'prae', NULL, 0, 'TEXT', NULL, 'สุขสันต์วันเกิดนะตาล 🎂', 2940),
  (72,  'tarn', 'tarn', NULL, 1, 'TEXT', NULL, 'หนูแอบชอบรุ่นพี่คนหนึ่งในชมรม อย่าบอกใครนะคะ 🙈', 2000),
  (73,  'tarn', 'prae', NULL, 1, 'TEXT', NULL, 'ความลับนี้ปลอดภัยแน่นอน คนสวมรอยก็มองไม่เห็นกระซิบนะ', 1990),
  (74,  'tarn', 'tarn', NULL, 0, 'TEXT', NULL, 'วันนี้หนูอ่านหนังสือทั้งวันเลยค่ะ', 500),
  (75,  'tarn', 'prae', NULL, 0, 'TEXT', NULL, 'เก่งมาก พักสายตาบ้างนะ', 490),
  -- ห้องคู่ มายด์ ↔ นกฮูกยามดึก (เจ) · ได้ขนมจากภารกิจ m5
  (76,  'mind', 'jay',  NULL, 0, 'TEXT', NULL, 'สวัสดีมายด์ พี่นกฮูกยามดึก ตอบแชทดึกหน่อยนะ 🦉', 9100),
  (77,  'mind', 'mind', NULL, 0, 'TEXT', NULL, 'สวัสดีค่ะพี่นกฮูก หนูก็นอนดึกค่ะ 555', 9090),
  (78,  'mind', 'mind', NULL, 0, 'TEXT', NULL, 'พรุ่งนี้หนูเรียน 8 โมง ตื่นไม่ไหวแน่เลยค่ะ 😭', 6300),
  (79,  'mind', 'jay',  NULL, 0, 'TEXT', NULL, 'สู้ ๆ เดี๋ยวพี่ส่งกำลังใจไปให้ตอนเช้า', 6290),
  (80,  'mind', 'mind', NULL, 0, 'TEXT', NULL, 'พี่นกฮูกคะ!! มีขนมวางอยู่บนโต๊ะหนูตอนเช้า พี่ใช่ไหมคะ 🥹', 5520),
  (81,  'mind', 'jay',  NULL, 0, 'TEXT', NULL, 'อร่อยไหม กินให้อิ่มก่อนเรียนนะ', 5510),
  (82,  'mind', 'mind', NULL, 0, 'TEXT', NULL, 'วันนี้หนูตื่นทันเรียน 8 โมงแล้วค่ะ ภูมิใจมาก', 800),
  (83,  'mind', 'jay',  NULL, 0, 'TEXT', NULL, 'ปรบมือรัว ๆ 👏', 790),
  -- ห้องคู่ ปั้น ↔ เสือยิ้ม (ภูมิ) · สีไม้หมด → ภารกิจ m9
  (84,  'pan', 'poom', NULL, 0, 'TEXT', NULL, 'หวัดดีปั้น พี่เสือยิ้มเอง ใจดีไม่ดุนะ 🐯', 8900),
  (85,  'pan', 'pan',  NULL, 0, 'TEXT', NULL, 'สวัสดีครับพี่เสือ ผมชอบทำงานศิลปะครับ', 8890),
  (86,  'pan', 'poom', NULL, 0, 'TEXT', NULL, 'งานป้ายเชียร์ของปั้นสวยมาก พี่เห็นแล้ว', 3500),
  (87,  'pan', 'pan',  NULL, 0, 'TEXT', NULL, 'ขอบคุณครับ! พี่เห็นที่ไหนครับ', 3490),
  (88,  'pan', 'poom', NULL, 0, 'TEXT', NULL, 'ความลับ 🤫', 3480),
  (89,  'pan', 'pan',  NULL, 0, 'TEXT', NULL, 'พี่ครับ ผมต้องทำป้ายเชียร์อีกอัน แต่สีไม้หมด 😢', 240),
  (90,  'pan', 'poom', NULL, 0, 'TEXT', NULL, 'เดี๋ยวพี่หาให้ รอแป๊บนะ', 230),
  -- ห้องคู่ น้ำหวาน ↔ กบกระโดด (ใบเตย) · จะขึ้นเวที → ภารกิจ m7
  (91,  'namwan', 'bitoey', NULL, 0, 'TEXT', NULL, 'สวัสดีน้ำหวาน พี่กบกระโดดเอง 🐸', 9300),
  (92,  'namwan', 'namwan', NULL, 0, 'TEXT', NULL, 'สวัสดีค่ะพี่กบ ชื่อน่ารักมากค่ะ', 9290),
  (93,  'namwan', 'namwan', NULL, 0, 'TEXT', NULL, 'พรุ่งนี้หนูต้องขึ้นร้องเพลงบนเวทีงานคณะ ตื่นเต้นมากค่ะ', 1300),
  (94,  'namwan', 'bitoey', NULL, 0, 'TEXT', NULL, 'เก่งมาก! พี่จะหาคนไปถ่ายรูปสวย ๆ ให้นะ 📸', 1290),
  (95,  'namwan', 'namwan', NULL, 0, 'TEXT', NULL, 'จริงเหรอคะ ขอบคุณมากค่ะพี่', 1280),
  (96,  'namwan', 'bitoey', NULL, 0, 'TEXT', NULL, 'ซ้อมเยอะ ๆ นะ เป็นกำลังใจให้', 1270),
  -- ห้องคู่ เฟิร์น ↔ หมึกแปดขา (กัปตัน) · ออมสวมรอย 4 ข้อความช่วงสอบ แล้วหยุดเอง
  (97,  'fern', 'captain', NULL, 0, 'TEXT', NULL, 'สวัสดีเฟิร์น พี่หมึกแปดขาเอง มีแปดแขนไว้ช่วยทุกเรื่อง 🐙', 9400),
  (98,  'fern', 'fern',    NULL, 0, 'TEXT', NULL, 'สวัสดีค่ะพี่หมึก 555 ชอบชื่อพี่มากค่ะ', 9390),
  (99,  'fern', 'captain', NULL, 0, 'TEXT', NULL, 'สัปดาห์หน้าพี่ติดสอบหนักมาก อาจตอบช้านะ', 6100),
  (100, 'fern', 'fern',    NULL, 0, 'TEXT', NULL, 'ไม่เป็นไรค่ะ สอบให้ผ่านนะคะพี่', 6090),
  (101, 'fern', 'aom',     'g6', 0, 'TEXT', NULL, 'วันนี้เป็นไงบ้าง กินข้าวยัง', 5800),
  (102, 'fern', 'fern',    NULL, 0, 'TEXT', NULL, 'กินแล้วค่ะ พี่สอบเสร็จแล้วเหรอคะ', 5790),
  (103, 'fern', 'aom',     'g6', 0, 'TEXT', NULL, 'ยังเลย แต่แวะมาทักก่อน คิดถึง 555', 5780),
  (104, 'fern', 'aom',     'g6', 0, 'TEXT', NULL, 'อ่านหนังสือไหวไหม เป็นกำลังใจให้นะ', 5600),
  (105, 'fern', 'fern',    NULL, 0, 'TEXT', NULL, 'ไหวค่ะ วันนี้พี่ใจดีเป็นพิเศษนะคะ', 5590),
  (106, 'fern', 'aom',     'g6', 0, 'TEXT', NULL, 'พี่ใจดีทุกวันแหละ 😌', 5580),
  (107, 'fern', 'captain', NULL, 0, 'TEXT', NULL, 'สอบเสร็จแล้ว! กลับมาตอบเองแล้วนะ', 3000),
  (108, 'fern', 'fern',    NULL, 0, 'TEXT', NULL, 'ยินดีด้วยค่ะพี่หมึก 🎉', 2990),
  -- ห้องคู่ แบม ↔ เพนกวินเดินช้า (นิว) · พี่ยังไม่เขียนคำใบ้
  (109, 'bam', 'new', NULL, 0, 'TEXT', NULL, 'สวัสดีแบม พี่เพนกวินเดินช้าเอง ตอบช้าแต่ตอบแน่นอน 🐧', 7000),
  (110, 'bam', 'bam', NULL, 0, 'TEXT', NULL, 'สวัสดีค่ะพี่เพนกวิน', 6900),
  (111, 'bam', 'bam', NULL, 0, 'TEXT', NULL, 'พี่คะ คำใบ้ของหนูยังไม่ขึ้นเลยค่ะ', 2000),
  (112, 'bam', 'new', NULL, 0, 'TEXT', NULL, 'อุ๊ย เดี๋ยวพี่เขียนให้นะ ขอคิดแป๊บ 😅', 1900),
  -- ห้องคู่เก่า ไอซ์ ↔ เพนกวินเดินช้า (นิว) · ปิดแล้ว อ่านได้อย่างเดียว · กัปตันสวมรอยอยู่ตอนย้ายคู่
  (113, 'ice_old', 'new',     NULL, 0, 'TEXT', NULL, 'สวัสดีไอซ์ พี่เพนกวินเดินช้าเอง ฝากตัวด้วยนะ', 9800),
  (114, 'ice_old', 'ice',     NULL, 0, 'TEXT', NULL, 'สวัสดีครับพี่เพนกวิน', 9790),
  (115, 'ice_old', 'captain', 'g7', 0, 'TEXT', NULL, 'ไอซ์ วันนี้เรียนหนักไหม', 7420),
  (116, 'ice_old', 'ice',     NULL, 0, 'TEXT', NULL, 'หนักมากครับพี่ วันนี้พี่ทักไวผิดปกตินะครับ 555', 7410),
  -- ห้องคู่ใหม่ ไอซ์ ↔ เต่าซิ่ง (ออม)
  (117, 'ice', 'aom', NULL, 0, 'TEXT', NULL, 'สวัสดีไอซ์ พี่เต่าซิ่งนะ ต่อจากนี้พี่ดูแลเองนะ 🐢', 7100),
  (118, 'ice', 'ice', NULL, 0, 'TEXT', NULL, 'สวัสดีครับพี่เต่าซิ่ง งงนิดหน่อยว่าทำไมเปลี่ยนพี่ครับ', 7090),
  (119, 'ice', 'aom', NULL, 0, 'TEXT', NULL, 'ผู้ดูแลบ้านจัดคู่ใหม่น่ะ ไม่ต้องห่วง ห้องเก่ายังเปิดอ่านได้อยู่', 7080),
  (120, 'ice', 'ice', NULL, 0, 'TEXT', NULL, 'พี่เต่าครับ สัปดาห์หน้ามีสอบย่อย ขอพรหน่อยครับ', 1600),
  (121, 'ice', 'aom', NULL, 0, 'TEXT', NULL, 'ขอให้ข้อสอบตรงกับที่อ่านทุกข้อ 🙏', 1590),
  (122, 'ice', 'ice', NULL, 0, 'TEXT', NULL, 'สาธุครับ 555', 1580),
  -- ห้องตัวจริง มิว ↔ พลอย · คุยกันก่อนลงภารกิจปลอมตัว m1 (การ์ดภารกิจจะโผล่ตอนพลอยกดรับสด)
  (123, 'mew-ploy', 'ploy', NULL, 0, 'TEXT', NULL, 'มิว ช่วงนี้ซ้อมดนตรีทุกคืนเลยเหรอ', 1600),
  (124, 'mew-ploy', 'mew',  NULL, 0, 'TEXT', NULL, 'ใช่ ใกล้งานแล้ว บางคืนไม่มีเวลาตอบน้องเลย', 1590),
  (125, 'mew-ploy', 'ploy', NULL, 0, 'TEXT', NULL, 'ถ้าอยากให้ช่วยคุยแทนอีก ลงภารกิจไว้ได้เลยนะ เดี๋ยวรับให้', 1580),
  (126, 'mew-ploy', 'mew',  NULL, 0, 'TEXT', NULL, 'ได้เลย ขอบคุณมาก 🙏', 1570),
  -- ห้องตัวจริง มิว ↔ ฟ้า (พี่ทักน้องด้วยตัวจริง ฟ้ายังไม่รู้ว่าคือเมฆน้อย)
  (178, 'mew-fah', 'mew', NULL, 0, 'TEXT', NULL, 'น้องฟ้าใช่ไหม พี่มิวนะ ฝากเอกสารค่ายอาสาไว้ที่ห้องกิจการนักศึกษา ว่าง ๆ แวะไปเอาได้เลย', 2000),
  (179, 'mew-fah', 'fah', NULL, 0, 'TEXT', NULL, 'ได้ค่ะพี่มิว เดี๋ยวพรุ่งนี้แวะไปเอานะคะ', 1990),
  (180, 'mew-fah', 'mew', NULL, 0, 'TEXT', NULL, 'โอเคจ้า ไม่ต้องรีบนะ', 1980),
  -- ห้องตัวจริง ต้น ↔ เจ / ภูมิ / ใบเตย · ภารกิจน้ำเย็น m2 (สนใจ 3 คน รอต้นเลือก)
  (129, 'ton-jay',    'jay',    NULL, 0, 'MISSION_CARD', 'm2', 'สนใจทำภารกิจ: ฝากน้ำเย็นให้น้องซันหลังซ้อมบอล', 330),
  (130, 'ton-jay',    'jay',    NULL, 0, 'TEXT',         NULL, 'ผมอยู่ใกล้สนามพอดีครับพี่', 325),
  (131, 'ton-poom',   'poom',   NULL, 0, 'MISSION_CARD', 'm2', 'สนใจทำภารกิจ: ฝากน้ำเย็นให้น้องซันหลังซ้อมบอล', 320),
  (132, 'ton-poom',   'poom',   NULL, 0, 'TEXT',         NULL, 'ผมมีกระติกน้ำเย็นอยู่แล้ว ส่งได้เลยครับ', 318),
  (133, 'ton-bitoey', 'bitoey', NULL, 0, 'MISSION_CARD', 'm2', 'สนใจทำภารกิจ: ฝากน้ำเย็นให้น้องซันหลังซ้อมบอล', 300),
  -- ห้องตัวจริง พลอย ↔ ภูมิ / นิว · ภารกิจโกโก้ m3 (ภูมิส่งงานแล้ว รอพลอยยืนยัน)
  (134, 'ploy-poom', 'poom', NULL, 0, 'MISSION_CARD', 'm3', 'สนใจทำภารกิจ: ฝากโกโก้หวานน้อยให้น้องเนย', 1470),
  (135, 'ploy-poom', 'ploy', NULL, 0, 'TEXT',         NULL, 'ฝากด้วยนะ เนยเลิกเรียนเที่ยงตรง', 1410),
  (136, 'ploy-poom', 'poom', NULL, 0, 'TEXT',         NULL, 'วางโกโก้ไว้หน้าห้องเรียบร้อย กดส่งงานแล้วนะครับ', 95),
  (137, 'ploy-poom', 'ploy', NULL, 0, 'TEXT',         NULL, 'ขอบคุณมาก เดี๋ยวกดยืนยันให้นะ', 40),
  (138, 'ploy-new',  'new',  NULL, 0, 'MISSION_CARD', 'm3', 'สนใจทำภารกิจ: ฝากโกโก้หวานน้อยให้น้องเนย', 1440),
  -- ห้องตัวจริง แพร ↔ เจ · ภารกิจขนม m5 + การ์ดวันเกิด m4 (สำเร็จทั้งคู่)
  (139, 'prae-jay', 'prae', NULL, 0, 'MISSION_CARD', 'm5', 'สนใจทำภารกิจ: ฝากขนมไปวางที่โต๊ะน้องมายด์ก่อนเรียน 8 โมง', 6230),
  (140, 'prae-jay', 'jay',  NULL, 0, 'TEXT',         NULL, 'ขอบคุณมากแพร พรุ่งนี้เช้าฝากด้วยนะ', 6210),
  (141, 'prae-jay', 'prae', NULL, 0, 'TEXT',         NULL, 'วางขนมให้มายด์แล้ว ส่งงานแล้วนะ', 5550),
  (142, 'prae-jay', 'jay',  NULL, 0, 'MISSION_CARD', 'm4', 'สนใจทำภารกิจ: ช่วยเขียนการ์ดวันเกิดให้น้องตาล', 4650),
  (143, 'prae-jay', 'prae', NULL, 0, 'TEXT',         NULL, 'เลือกเจนะ ลายมือสวยสุดในบ้าน 555', 4570),
  (144, 'prae-jay', 'jay',  NULL, 0, 'TEXT',         NULL, 'เขียนการ์ดเสร็จแล้ว ฝากไว้ที่ห้องชมรมนะ', 3110),
  (145, 'prae-aom', 'aom',  NULL, 0, 'MISSION_CARD', 'm4', 'สนใจทำภารกิจ: ช่วยเขียนการ์ดวันเกิดให้น้องตาล', 4620),
  -- ห้องตัวจริง กัปตัน ↔ ออม · ภารกิจปลอมตัว m6 (สำเร็จ)
  (146, 'captain-aom', 'aom',     NULL, 0, 'MISSION_CARD', 'm6', 'สนใจทำภารกิจ: ขอคนสวมรอยคุยกับน้องเฟิร์นช่วงสอบ', 5960),
  (147, 'captain-aom', 'aom',     NULL, 0, 'TEXT',         NULL, 'ขอปลอมตัวคุยกับน้องให้นะ', 5960),
  (148, 'captain-aom', 'captain', NULL, 0, 'TEXT',         NULL, 'ขอบคุณมาก ฝากเฟิร์นด้วย น้องชอบคุยเรื่องการ์ตูน', 5945),
  (149, 'captain-aom', 'aom',     NULL, 0, 'TEXT',         NULL, 'ภารกิจเสร็จแล้ว หยุดสวมรอยแล้วนะ กดส่งงานแล้ว', 5500),
  (150, 'captain-aom', 'captain', NULL, 0, 'TEXT',         NULL, 'ยืนยันแล้ว ขอบคุณมากออม 🙏', 5405),
  -- ห้องตัวจริง ใบเตย ↔ กัปตัน / นิว · ภารกิจถ่ายรูป m7 (กัปตันรับแล้ว)
  (151, 'bitoey-captain', 'captain', NULL, 0, 'MISSION_CARD', 'm7', 'สนใจทำภารกิจ: หาคนช่วยถ่ายรูปน้องน้ำหวานตอนขึ้นเวที', 1150),
  (152, 'bitoey-captain', 'bitoey',  NULL, 0, 'TEXT',         NULL, 'เลือกกัปตันนะ กล้องดีสุดในบ้าน 📸', 1010),
  (153, 'bitoey-captain', 'captain', NULL, 0, 'TEXT',         NULL, 'จัดไป พรุ่งนี้ไปจองที่หน้าเวทีเลย', 1000),
  (154, 'bitoey-new',     'new',     NULL, 0, 'MISSION_CARD', 'm7', 'สนใจทำภารกิจ: หาคนช่วยถ่ายรูปน้องน้ำหวานตอนขึ้นเวที', 1100),
  -- ห้องตัวจริง นิว ↔ ภูมิ · ภารกิจร่ม m8 (ยกเลิก)
  (155, 'new-poom', 'poom', NULL, 0, 'MISSION_CARD', 'm8', 'สนใจทำภารกิจ: ฝากร่มให้น้องแบม ฝนน่าจะตกเย็นนี้', 3150),
  (156, 'new-poom', 'new',  NULL, 0, 'TEXT',         NULL, 'ขอโทษนะภูมิ ฝนไม่ตกแล้ว เลยยกเลิกภารกิจไปนะ', 2945),
  (157, 'new-poom', 'poom', NULL, 0, 'TEXT',         NULL, 'ได้เลยครับพี่ ไม่เป็นไร', 2930),
  -- ห้องตัวจริง ฟ้า ↔ บอส (น้อง ↔ น้อง) · เพิ่งรู้ว่าพี่ชื่อเมฆน้อยเหมือนกัน
  (158, 'fah-boss', 'fah',  NULL, 0, 'TEXT', NULL, 'บอส พี่เทคของบอสชื่ออะไรเหรอ', 3600),
  (159, 'fah-boss', 'boss', NULL, 0, 'TEXT', NULL, 'เมฆน้อย! ของฟ้าล่ะ', 3590),
  (160, 'fah-boss', 'fah',  NULL, 0, 'TEXT', NULL, 'เมฆน้อยเหมือนกัน!! พี่คนเดียวกันเลย 😱', 3580),
  (161, 'fah-boss', 'boss', NULL, 0, 'TEXT', NULL, 'ผมว่าเป็นพี่ต้นแน่ ๆ วันนั้นพี่ต้นนั่งโต๊ะข้าง ๆ ผมที่โรงอาหารพอดี', 3570),
  (162, 'fah-boss', 'fah',  NULL, 0, 'TEXT', NULL, 'ไม่ใช่มั้ง เมฆน้อยชอบเพลงอะคูสติกนะ', 3560),
  (163, 'fah-boss', 'boss', NULL, 0, 'TEXT', NULL, 'ฟ้าเดาได้ยัง', 1460),
  (164, 'fah-boss', 'fah',  NULL, 0, 'TEXT', NULL, 'ยังเลย รอคำใบ้อยู่ อีกนิดเดียวก็ปลดแล้ว', 1450),
  -- ห้องตัวจริง เนย ↔ กวาง (น้อง ↔ น้อง) · ใครเอาโกโก้มาวาง
  (165, 'noey-kwang', 'noey',  NULL, 0, 'TEXT', NULL, 'กวาง!! มีคนเอาโกโก้มาวางหน้าห้องเรา ใครกันนะ', 55),
  (166, 'noey-kwang', 'kwang', NULL, 0, 'TEXT', NULL, 'พี่ปิ่นโตแน่เลย จำได้ว่าเนยชอบโกโก้หวานน้อย', 52),
  (167, 'noey-kwang', 'noey',  NULL, 0, 'TEXT', NULL, 'อิจฉาตัวเองมาก 555', 48),
  -- ห้องตัวจริง บอส → ต้น (น้องทักตัวจริงของพี่ที่สงสัย)
  (168, 'boss-ton', 'boss', NULL, 0, 'TEXT', NULL, 'พี่ต้นครับ ผมว่าพี่คือเมฆน้อยแน่ ๆ ใช่ไหมครับ', 3400),
  (169, 'boss-ton', 'ton',  NULL, 0, 'TEXT', NULL, 'ฮั่นแน่ เดาเก่งนะเรา 😏', 3390),
  (170, 'boss-ton', 'boss', NULL, 0, 'TEXT', NULL, 'ผมรู้แล้ว!! เดี๋ยวกดทายเลย', 3380),
  (171, 'boss-ton', 'ton',  NULL, 0, 'TEXT', NULL, 'รอดูวันเฉลยนะ 555', 3370),
  -- ห้องตัวจริง ต้น → ฟ้า (พี่ทักน้องด้วยตัวจริง)
  (172, 'ton-fah', 'ton', NULL, 0, 'TEXT', NULL, 'ฟ้า พี่ต้นนะ ฝากบอกเพื่อน ๆ ด้วยว่าพรุ่งนี้ซ้อมเชียร์ 5 โมงเย็นที่สนาม', 2500),
  (173, 'ton-fah', 'fah', NULL, 0, 'TEXT', NULL, 'ได้ค่ะพี่ต้น เดี๋ยวบอกในกลุ่มให้ค่ะ', 2490),
  -- ห้องตัวจริง ฝน ↔ โอม (ผู้สังเกตการณ์ทั้งคู่) · เตรียมงานวันเฉลย
  (174, 'fon-om', 'fon', NULL, 0, 'TEXT', NULL, 'โอม ของรางวัลวันเฉลยสั่งครบแล้วนะ', 4000),
  (175, 'fon-om', 'om',  NULL, 0, 'TEXT', NULL, 'เยี่ยม ขอบคุณฝน เดี๋ยวโอมจองลานกิจกรรมให้', 3990),
  (176, 'fon-om', 'fon', NULL, 0, 'TEXT', NULL, 'วันเฉลยเริ่ม 5 โมงเย็นใช่ไหม', 900),
  (177, 'fon-om', 'om',  NULL, 0, 'TEXT', NULL, 'ใช่ เดี๋ยวโอมประกาศในฟีดอีกรอบ', 890);

INSERT INTO messages (room_id, sender_id, grant_id, is_whisper, kind, mission_id, body, created_at)
SELECT r.id, s.id, g.id, dm.whisper, dm.kind, mi.id, dm.body, UTC_TIMESTAMP(3) - INTERVAL dm.mins MINUTE
  FROM demo_msgs dm
  JOIN demo_keys r       ON r.k = CONCAT('r:', dm.room)
  JOIN demo_keys s       ON s.k = CONCAT('m:', dm.sender)
  LEFT JOIN demo_keys g  ON g.k = CONCAT('g:', dm.grant_k)
  LEFT JOIN demo_keys mi ON mi.k = CONCAT('mis:', dm.mission)
 ORDER BY dm.mins DESC, dm.seq; -- เก่าก่อน → id เรียงตามเวลา

-- ข้อความแรกของสิทธิ์สวมรอย = เวลาที่ "ใช้สิทธิ์ครั้งแรก" (ได้แต้มสวมรอยครั้งเดียวต่อสิทธิ์)
UPDATE impersonation_grants ig
  JOIN (SELECT grant_id, MIN(created_at) AS first_at FROM messages WHERE grant_id IS NOT NULL GROUP BY grant_id) f
    ON f.grant_id = ig.id
   SET ig.first_used_at = f.first_at
 WHERE ig.pool_id = (SELECT id FROM demo_keys WHERE k = 'pool');

-- ---------------------------------------------------------------------------
-- 7) คำใบ้ 20 ข้อ (ระดับ 1 ปลดที่ 50 แต้ม · ระดับ 2 ที่ 100 แต้ม) + การทาย 6 คน
-- ---------------------------------------------------------------------------
CREATE TABLE demo_hints (
  pair  VARCHAR(20)  NOT NULL,
  level INT          NOT NULL,
  body  VARCHAR(500) NOT NULL,
  PRIMARY KEY (pair, level)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

INSERT INTO demo_hints VALUES
  ('fah',    1, 'พี่เล่นกีตาร์อยู่ในชมรมดนตรีของคณะ 🎸'),   ('fah',    2, 'พี่นั่งแถวหน้าสุดในวิชาสถิติเสมอ'),
  ('boss',   1, 'พี่ชอบฟังเพลงอะคูสติกมาก'),             ('boss',   2, 'พี่ถือแก้วน้ำสีฟ้าใบใหญ่ทุกวัน'),
  ('noey',   1, 'พี่ใส่แว่นกรอบกลมสีทอง'),               ('noey',   2, 'พี่เป็นคนวาดป้ายต้อนรับน้องใหม่ปีนี้'),
  ('kwang',  1, 'พี่จดสรุปเป็นสี ๆ ทุกวิชา'),
  ('sun',    1, 'พี่ตื่นเช้ามาวิ่งที่สนามกีฬาทุกวัน'),        ('sun',    2, 'พี่เป็นคนกล่าวเปิดกิจกรรมวันแรก'),
  ('tarn',   1, 'พี่ชอบงีบที่ห้องสมุดชั้น 3'),              ('tarn',   2, 'พี่เรียนวิชาออกแบบประสบการณ์ผู้ใช้อยู่'),
  ('mind',   1, 'พี่นอนดึก ตอบแชทตอนตีหนึ่งบ่อยมาก'),      ('mind',   2, 'พี่ใส่นาฬิกาสีดำเรือนใหญ่'),
  ('pan',    1, 'พี่เคยอยู่ทีมบาสของคณะ'),                ('pan',    2, 'พี่ขี่มอเตอร์ไซค์สีเขียวมาเรียน'),
  ('namwan', 1, 'พี่ชอบปลูกต้นไม้ที่หอ'),                  ('namwan', 2, 'พี่เป็นสตาฟฝ่ายเวทีงานคณะ'),
  ('fern',   1, 'พี่ชอบอ่านการ์ตูนญี่ปุ่น'),
  ('ice',    1, 'พี่ชอบกินชาไทยเย็นหวานน้อย'),             ('ice',    2, 'พี่เคยไปแข่งตอบปัญหาวิชาการ');
  -- แบม: พี่ (นิว) ยังไม่เขียน → หน้าเว็บขึ้น "พี่เทคยังไม่ได้เขียนคำใบ้นี้"

INSERT INTO hints (pairing_id, level, body, created_at, updated_at)
SELECT p.id, h.level, h.body, UTC_TIMESTAMP(3) - INTERVAL 6 DAY, UTC_TIMESTAMP(3) - INTERVAL 6 DAY
  FROM demo_hints h
  JOIN demo_keys p ON p.k = CONCAT('p:', h.pair);

CREATE TABLE demo_guesses (
  junior VARCHAR(20) NOT NULL PRIMARY KEY,
  senior VARCHAR(20) NOT NULL,
  mins   INT         NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- ถูก 3 (เนย ตาล ปั้น) · ผิด 3 (บอสทายต้นเพราะโดนสวมรอยหลอก · มายด์ · ไอซ์ทายพี่คนเก่า) · ฟ้ายังไม่ทาย (ทายสด)
INSERT INTO demo_guesses VALUES
  ('boss', 'ton', 3360), ('noey', 'ploy', 1100), ('tarn', 'prae', 2000),
  ('mind', 'poom', 1500), ('pan', 'poom', 200), ('ice', 'new', 6000);

INSERT INTO guesses (junior_id, guessed_senior_id, created_at, updated_at)
SELECT j.id, s.id, UTC_TIMESTAMP(3) - INTERVAL g.mins MINUTE, UTC_TIMESTAMP(3) - INTERVAL g.mins MINUTE
  FROM demo_guesses g
  JOIN demo_keys j ON j.k = CONCAT('m:', g.junior)
  JOIN demo_keys s ON s.k = CONCAT('m:', g.senior);

-- ---------------------------------------------------------------------------
-- 8) คะแนนวิบากกรรม: คำนวณจากข้อมูลจริงด้วยกฎเดียวกับ server/rules.js (KARMA_RULES)
--    วันตามเวลาไทย = DATE_FORMAT(เวลา UTC + 7 ชม.) · ได้แต้มเฉพาะหลังบ้านเริ่ม
-- ---------------------------------------------------------------------------

-- 8.1 แชท +1 ต่อข้อความ ไม่เกิน 10 ข้อความต่อวัน · กระซิบ การ์ดภารกิจ ข้อความอัตโนมัติ และข้อความก่อนเริ่มไม่นับ
--     ข้อความสวมรอยให้แต้มกับ "ผู้ส่งจริง" (คนสวมรอย)
INSERT INTO karma_events (pool_id, member_id, type, points, source_id, day_key, created_at)
SELECT x.pool_id, x.sender_id, 'MESSAGE', 1, x.id, x.day_key, x.created_at
  FROM (
    SELECT r.pool_id, m.sender_id, m.id, m.created_at,
           DATE_FORMAT(m.created_at + INTERVAL 7 HOUR, '%Y-%m-%d') AS day_key,
           ROW_NUMBER() OVER (PARTITION BY m.sender_id, DATE_FORMAT(m.created_at + INTERVAL 7 HOUR, '%Y-%m-%d')
                              ORDER BY m.id) AS nth
      FROM messages m
      JOIN chat_rooms r ON r.id = m.room_id
      JOIN pools p      ON p.id = r.pool_id
     WHERE p.id = (SELECT id FROM demo_keys WHERE k = 'pool')
       AND m.kind = 'TEXT' AND m.is_whisper = 0
       AND m.created_at >= p.start_at
       AND m.body <> 'ขอปลอมตัวคุยกับน้องให้นะ'
  ) x
 WHERE x.nth <= 10;

-- 8.2 โพสต์ +2 (ทั้งโพสต์ธรรมดาและโพสต์ภารกิจ) ไม่เกิน 3 โพสต์ต่อวัน
INSERT INTO karma_events (pool_id, member_id, type, points, source_id, day_key, created_at)
SELECT x.pool_id, x.author_id, 'POST', 2, x.id, x.day_key, x.created_at
  FROM (
    SELECT po.pool_id, po.author_id, po.id, po.created_at,
           DATE_FORMAT(po.created_at + INTERVAL 7 HOUR, '%Y-%m-%d') AS day_key,
           ROW_NUMBER() OVER (PARTITION BY po.author_id, DATE_FORMAT(po.created_at + INTERVAL 7 HOUR, '%Y-%m-%d')
                              ORDER BY po.id) AS nth
      FROM posts po
      JOIN pools p ON p.id = po.pool_id
     WHERE p.id = (SELECT id FROM demo_keys WHERE k = 'pool')
       AND po.created_at >= p.start_at
  ) x
 WHERE x.nth <= 3;

-- 8.3 ภารกิจที่ยืนยันแล้ว: เจ้าของ +25 (MISSION_GIVER) และคนทำ +25 (MISSION_DOER)
--     (ข้อมูลชุดนี้ไม่ชนเพดาน 2 ภารกิจ/วัน และไม่มีคู่เจ้าของ-คนทำเดิมซ้ำในวันเดียว)
INSERT INTO karma_events (pool_id, member_id, type, points, source_id, day_key, created_at)
SELECT po.pool_id, po.author_id, 'MISSION_GIVER', 25, mi.id,
       DATE_FORMAT(mi.confirmed_at + INTERVAL 7 HOUR, '%Y-%m-%d'), mi.confirmed_at
  FROM missions mi JOIN posts po ON po.id = mi.post_id
 WHERE po.pool_id = (SELECT id FROM demo_keys WHERE k = 'pool') AND mi.status = 'CONFIRMED'
UNION ALL
SELECT po.pool_id, mi.doer_id, 'MISSION_DOER', 25, mi.id,
       DATE_FORMAT(mi.confirmed_at + INTERVAL 7 HOUR, '%Y-%m-%d'), mi.confirmed_at
  FROM missions mi JOIN posts po ON po.id = mi.post_id
 WHERE po.pool_id = (SELECT id FROM demo_keys WHERE k = 'pool') AND mi.status = 'CONFIRMED';

-- 8.4 สวมรอย: ตอนส่งข้อความแรกของสิทธิ์ คนสวมรอย +10 (IMPERSONATOR) และพี่ที่อนุญาต +10 (GRANTER)
INSERT INTO karma_events (pool_id, member_id, type, points, source_id, day_key, created_at)
SELECT ig.pool_id, ig.impersonator_id, 'IMPERSONATOR', 10, ig.id,
       DATE_FORMAT(ig.first_used_at + INTERVAL 7 HOUR, '%Y-%m-%d'), ig.first_used_at
  FROM impersonation_grants ig
 WHERE ig.pool_id = (SELECT id FROM demo_keys WHERE k = 'pool') AND ig.first_used_at IS NOT NULL
UNION ALL
SELECT ig.pool_id, pr.senior_id, 'GRANTER', 10, ig.id,
       DATE_FORMAT(ig.first_used_at + INTERVAL 7 HOUR, '%Y-%m-%d'), ig.first_used_at
  FROM impersonation_grants ig JOIN pairings pr ON pr.id = ig.pairing_id
 WHERE ig.pool_id = (SELECT id FROM demo_keys WHERE k = 'pool') AND ig.first_used_at IS NOT NULL;

-- 8.5 แต้มย้อนหลัง (แบบเดียวกับ seed.js topUpScore): เติมเป็นแต้มแชทข้อความละ 1 ใน 1–7 วันก่อน
--     ไม่เกิน 10 ต่อวันรวมกับของจริง · ไม่เติมวันนี้ (ส่งข้อความสดตอนพรีเซนต์จะยังได้แต้ม)
--     source_id ติดลบ = ไม่ชนกับ id ข้อความจริง
CREATE TABLE demo_targets (
  member VARCHAR(20) NOT NULL PRIMARY KEY,
  target INT         NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

INSERT INTO demo_targets VALUES
  -- น้อง: ฟ้า 48 = ส่งอีก 2 ข้อความต่อหน้าอาจารย์ → ถึง 50 → ปลดคำใบ้ 1
  ('fah', 48), ('tarn', 66), ('noey', 55), ('mind', 41), ('boss', 37), ('sun', 33), ('pan', 30),
  ('namwan', 28), ('kwang', 24), ('ice', 22), ('fern', 19), ('bam', 15), ('oat', 2),
  -- พี่ (กระดานอันดับ): มิวอยู่อันดับ 3 → สวมรอยสด (+10) และยืนยันภารกิจ m1 (+25) แล้วขึ้นอันดับ 1 · พลอยขึ้นจาก 5 เป็น 3
  ('prae', 118), ('jay', 104), ('mew', 88), ('captain', 72), ('ploy', 70), ('aom', 66), ('poom', 62),
  ('ton', 58), ('bitoey', 44), ('new', 31),
  -- ผู้สังเกตการณ์ (ได้แต้มจากโพสต์และแชท ไม่ติดกระดานพี่)
  ('om', 12), ('fon', 9);

CREATE TABLE demo_n (i INT NOT NULL PRIMARY KEY) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
INSERT INTO demo_n VALUES (1), (2), (3), (4), (5), (6), (7), (8), (9), (10);

INSERT INTO karma_events (pool_id, member_id, type, points, source_id, day_key, created_at)
SELECT y.pool_id, y.member_id, 'MESSAGE', 1, -(y.member_id * 1000 + y.rn), y.day_key, y.at_time
  FROM (
    SELECT t.pool_id, t.member_id, t.need, s.day_key, s.at_time,
           ROW_NUMBER() OVER (PARTITION BY t.member_id ORDER BY s.d DESC, n.i) AS rn
      FROM (
        SELECT pk.id AS pool_id, mk.id AS member_id,
               dt.target - COALESCE((SELECT SUM(k.points) FROM karma_events k WHERE k.member_id = mk.id), 0) AS need
          FROM demo_targets dt
          JOIN demo_keys pk ON pk.k = 'pool'
          JOIN demo_keys mk ON mk.k = CONCAT('m:', dt.member)
      ) t
      CROSS JOIN (
        SELECT d.d,
               UTC_TIMESTAMP(3) - INTERVAL d.d DAY AS at_time,
               DATE_FORMAT(UTC_TIMESTAMP(3) - INTERVAL d.d DAY + INTERVAL 7 HOUR, '%Y-%m-%d') AS day_key,
               DATE(UTC_TIMESTAMP(3) - INTERVAL d.d DAY + INTERVAL 7 HOUR) AS bkk_day
          FROM (SELECT 1 AS d UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
                UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7) d
      ) s
      JOIN demo_n n ON n.i <= 10
      LEFT JOIN (
        SELECT member_id, day_key, COUNT(*) AS used FROM karma_events WHERE type = 'MESSAGE' GROUP BY member_id, day_key
      ) u ON u.member_id = t.member_id
         -- เทียบเป็น "วันที่" ไม่เทียบเป็นข้อความ: กัน error "Illegal mix of collations" ถ้า TiDB ไม่จำ SET NAMES ข้ามคำสั่ง
         AND CAST(u.day_key AS DATE) = s.bkk_day
     WHERE t.need > 0 AND n.i <= 10 - COALESCE(u.used, 0)
  ) y
 WHERE y.rn <= y.need;

-- ---------------------------------------------------------------------------
-- 8B) บ้านที่ 2 "รุ่น 70": มิวสร้าง สมาชิกเข้ามารอครบแล้ว ยังไม่จับคู่ → ใช้โชว์จับคู่สด
--     ยังไม่เริ่ม (เริ่มอีก 7 วัน) จึงสุ่ม จับมือ และยกเลิกคู่ซ้อมได้ · มีโพสต์เดียว · ไม่มีแต้ม (ได้แต้มเฉพาะช่วงกิจกรรมดำเนินอยู่)
--     อวตารตั้งคนละชื่อกับบ้านแรก ไม่งั้นน้องที่ถูกจับคู่ในบ้านนี้จะรู้ว่าใครคือพี่ในบ้านแรก
-- ---------------------------------------------------------------------------
INSERT INTO pools (name, description, start_at, end_at, created_by_id, created_at)
SELECT 'บ้านพี่เทคน้องเทค รุ่น 70',
       'บ้านใหม่ สมาชิกมารอกันครบแล้ว รอผู้ดูแลจับคู่ 🤝',
       DATE_FORMAT(UTC_TIMESTAMP() + INTERVAL 7 DAY, '%Y-%m-%d %H:00:00'),
       DATE_FORMAT(UTC_TIMESTAMP() + INTERVAL 21 DAY, '%Y-%m-%d %H:00:00'),
       u.id,
       UTC_TIMESTAMP(3) - INTERVAL 1 DAY
  FROM users u WHERE u.email = 'mew@demo.test';

INSERT INTO demo_keys (k, id)
SELECT 'pool2', p.id FROM pools p JOIN users u ON u.id = p.created_by_id
 WHERE p.name = 'บ้านพี่เทคน้องเทค รุ่น 70' AND u.email = 'mew@demo.test'
 ORDER BY p.id DESC LIMIT 1;

INSERT INTO join_codes (pool_id, role, code)
SELECT id, 'SENIOR', 'PTAKEP70' FROM demo_keys WHERE k = 'pool2'
UNION ALL
SELECT id, 'JUNIOR', 'PTAKEN70' FROM demo_keys WHERE k = 'pool2';

CREATE TABLE demo_h2 (
  slug        VARCHAR(20) NOT NULL PRIMARY KEY,
  role        VARCHAR(10) NOT NULL,
  is_admin    TINYINT     NOT NULL,
  avatar_name VARCHAR(40) NULL,
  avatar_key  VARCHAR(40) NULL,
  joined_mins INT         NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

INSERT INTO demo_h2 VALUES
  -- พี่ 5 คน
  ('mew',    'SENIOR', 1, 'ดาวตก',        'panda', 1440),
  ('ploy',   'SENIOR', 0, 'ลูกโป่ง',       'owl',   1300),
  ('jay',    'SENIOR', 0, 'ข้าวปั้น',       'bee',   1200),
  ('poom',   'SENIOR', 0, 'ไอติมกะทิ',     'frog',  1100),
  ('bitoey', 'SENIOR', 0, 'หมีนุ่ม',        'tiger', 1000),
  -- น้อง 6 คน
  ('fah',    'JUNIOR', 0, NULL, NULL, 900),
  ('fern',   'JUNIOR', 0, NULL, NULL, 800),
  ('bam',    'JUNIOR', 0, NULL, NULL, 700),
  ('ice',    'JUNIOR', 0, NULL, NULL, 600),
  ('namwan', 'JUNIOR', 0, NULL, NULL, 500),
  ('oat',    'JUNIOR', 0, NULL, NULL, 60);

INSERT INTO pool_members (pool_id, user_id, role, is_admin, status, avatar_name, avatar_key, joined_at)
SELECT pk.id, u.id, h.role, h.is_admin, 'ACTIVE', h.avatar_name, h.avatar_key,
       UTC_TIMESTAMP(3) - INTERVAL h.joined_mins MINUTE
  FROM demo_h2 h
  JOIN users u      ON u.email = CONCAT(h.slug, '@demo.test')
  JOIN demo_keys pk ON pk.k = 'pool2'
 ORDER BY h.joined_mins DESC;

INSERT INTO posts (pool_id, author_id, kind, body, created_at)
SELECT pk.id, m.id, 'NORMAL', 'ยินดีต้อนรับ', UTC_TIMESTAMP(3) - INTERVAL 30 MINUTE
  FROM demo_keys pk
  JOIN users u        ON u.email = 'mew@demo.test'
  JOIN pool_members m ON m.pool_id = pk.id AND m.user_id = u.id
 WHERE pk.k = 'pool2';

-- ---------------------------------------------------------------------------
-- 9) ตรวจผล แล้วลบตารางพัก
-- ---------------------------------------------------------------------------

-- 9.1 คะแนนทุกคนต้องตรงกับเป้า: คอลัมน์ ok ต้องเป็น 1 ทุกแถว
SELECT dt.member AS who, dt.target, COALESCE(SUM(k.points), 0) AS score,
       COALESCE(SUM(k.points), 0) = dt.target AS ok
  FROM demo_targets dt
  JOIN demo_keys mk ON mk.k = CONCAT('m:', dt.member)
  LEFT JOIN karma_events k ON k.member_id = mk.id
 GROUP BY dt.member, dt.target
 ORDER BY score DESC;

-- 9.2 จำนวนแถวของบ้านหลัก (ควรได้ 25 · 13 · 31 · 179 · 23 · 9 · 7 · 101)
SELECT
  (SELECT COUNT(*) FROM pool_members WHERE pool_id = pk.id) AS members,
  (SELECT COUNT(*) FROM pairings WHERE pool_id = pk.id) AS pairings,
  (SELECT COUNT(*) FROM chat_rooms WHERE pool_id = pk.id) AS rooms,
  (SELECT COUNT(*) FROM messages m JOIN chat_rooms r ON r.id = m.room_id WHERE r.pool_id = pk.id) AS messages,
  (SELECT COUNT(*) FROM posts WHERE pool_id = pk.id) AS posts,
  (SELECT COUNT(*) FROM missions mi JOIN posts po ON po.id = mi.post_id WHERE po.pool_id = pk.id) AS missions,
  (SELECT COUNT(*) FROM impersonation_grants WHERE pool_id = pk.id) AS grants,
  (SELECT COUNT(*) FROM post_likes l JOIN posts po ON po.id = l.post_id WHERE po.pool_id = pk.id) AS likes
  FROM demo_keys pk WHERE pk.k = 'pool';

-- 9.3 บ้านรอจับคู่ และจุดสำคัญของการโชว์: คอลัมน์ ok ต้องเป็น 1 ทุกแถว (ตรวจทันทีหลังรัน)
SELECT x.item, x.got, x.expected, x.got = x.expected AS ok
  FROM (
    SELECT 'house2: members' AS item,
           (SELECT COUNT(*) FROM pool_members m JOIN demo_keys k ON k.k = 'pool2' AND k.id = m.pool_id) AS got, 11 AS expected
    UNION ALL SELECT 'house2: juniors',
           (SELECT COUNT(*) FROM pool_members m JOIN demo_keys k ON k.k = 'pool2' AND k.id = m.pool_id WHERE m.role = 'JUNIOR'), 6
    UNION ALL SELECT 'house2: not started yet',
           (SELECT COUNT(*) FROM pools p JOIN demo_keys k ON k.k = 'pool2' AND k.id = p.id WHERE p.start_at > UTC_TIMESTAMP()), 1
    UNION ALL SELECT 'house2: pairings',
           (SELECT COUNT(*) FROM pairings t JOIN demo_keys k ON k.k = 'pool2' AND k.id = t.pool_id), 0
    UNION ALL SELECT 'house2: chat rooms',
           (SELECT COUNT(*) FROM chat_rooms t JOIN demo_keys k ON k.k = 'pool2' AND k.id = t.pool_id), 0
    UNION ALL SELECT 'house2: missions',
           (SELECT COUNT(*) FROM missions mi JOIN posts po ON po.id = mi.post_id JOIN demo_keys k ON k.k = 'pool2' AND k.id = po.pool_id), 0
    UNION ALL SELECT 'house2: grants',
           (SELECT COUNT(*) FROM impersonation_grants t JOIN demo_keys k ON k.k = 'pool2' AND k.id = t.pool_id), 0
    UNION ALL SELECT 'house2: guesses',
           (SELECT COUNT(*) FROM guesses g JOIN pool_members m ON m.id = g.junior_id JOIN demo_keys k ON k.k = 'pool2' AND k.id = m.pool_id), 0
    UNION ALL SELECT 'house2: posts',
           (SELECT COUNT(*) FROM posts t JOIN demo_keys k ON k.k = 'pool2' AND k.id = t.pool_id), 1
    UNION ALL SELECT 'house2: welcome post by mew',
           (SELECT COUNT(*) FROM posts po JOIN demo_keys k ON k.k = 'pool2' AND k.id = po.pool_id
              JOIN pool_members m ON m.id = po.author_id JOIN users u ON u.id = m.user_id
             WHERE u.email = 'mew@demo.test' AND po.body = 'ยินดีต้อนรับ'), 1
    UNION ALL SELECT 'house2: karma events',
           (SELECT COUNT(*) FROM karma_events t JOIN demo_keys k ON k.k = 'pool2' AND k.id = t.pool_id), 0
    UNION ALL SELECT 'house1: seniors without full avatar',
           (SELECT COUNT(*) FROM pool_members m JOIN demo_keys k ON k.k = 'pool' AND k.id = m.pool_id
             WHERE (m.role = 'SENIOR' OR (m.role = 'OBSERVER' AND COALESCE(m.base_role, 'SENIOR') = 'SENIOR'))
               AND (m.avatar_name IS NULL OR (m.avatar_key IS NULL AND m.avatar_url IS NULL))), 0
    UNION ALL SELECT 'house2: seniors without full avatar',
           (SELECT COUNT(*) FROM pool_members m JOIN demo_keys k ON k.k = 'pool2' AND k.id = m.pool_id
             WHERE (m.role = 'SENIOR' OR (m.role = 'OBSERVER' AND COALESCE(m.base_role, 'SENIOR') = 'SENIOR'))
               AND (m.avatar_name IS NULL OR (m.avatar_key IS NULL AND m.avatar_url IS NULL))), 0
    UNION ALL SELECT 'mew is admin in both houses',
           (SELECT COUNT(*) FROM pool_members m JOIN users u ON u.id = m.user_id JOIN demo_keys k ON k.k IN ('pool', 'pool2') AND k.id = m.pool_id
             WHERE u.email = 'mew@demo.test' AND m.is_admin = 1), 2
    UNION ALL SELECT 'fah score',
           (SELECT COALESCE(SUM(e.points), 0) FROM karma_events e JOIN demo_keys k ON k.k = 'm:fah' AND k.id = e.member_id), 48
    UNION ALL SELECT 'fah chat karma today',
           (SELECT COUNT(*) FROM karma_events e JOIN demo_keys k ON k.k = 'm:fah' AND k.id = e.member_id
             WHERE e.type = 'MESSAGE' AND CAST(e.day_key AS DATE) = DATE(UTC_TIMESTAMP() + INTERVAL 7 HOUR)), 0
    UNION ALL SELECT 'mew-fah paired',
           (SELECT COUNT(*) FROM pairings t JOIN demo_keys k ON k.k = 'p:fah' AND k.id = t.id
              JOIN demo_keys s ON s.k = 'm:mew' AND s.id = t.senior_id WHERE t.active_junior_id IS NOT NULL), 1
    UNION ALL SELECT 'mew-fah open grants',
           (SELECT COUNT(*) FROM impersonation_grants g JOIN demo_keys k ON k.k = 'p:fah' AND k.id = g.pairing_id
             WHERE g.status IN ('PENDING', 'ACTIVE') OR g.active_pairing_id IS NOT NULL), 0
    UNION ALL SELECT 'impersonate karma today (mew, ploy)',
           (SELECT COUNT(*) FROM karma_events e JOIN demo_keys k ON k.k IN ('m:mew', 'm:ploy') AND k.id = e.member_id
             WHERE e.type IN ('IMPERSONATOR', 'GRANTER') AND CAST(e.day_key AS DATE) = DATE(UTC_TIMESTAMP() + INTERVAL 7 HOUR)), 0
    UNION ALL SELECT 'mew mission open, nobody yet',
           (SELECT COUNT(*) FROM missions mi JOIN demo_keys k ON k.k = 'mis:m1' AND k.id = mi.id
             WHERE mi.status = 'OPEN' AND NOT EXISTS (SELECT 1 FROM mission_interests i WHERE i.mission_id = mi.id)), 1
    UNION ALL SELECT 'fah has not guessed',
           (SELECT COUNT(*) FROM guesses g JOIN demo_keys k ON k.k = 'm:fah' AND k.id = g.junior_id), 0
  ) x;

DROP TABLE IF EXISTS demo_keys, demo_people, demo_pairs, demo_dms, demo_posts, demo_missions,
  demo_interests, demo_likes, demo_grants, demo_msgs, demo_hints, demo_guesses, demo_targets, demo_n, demo_photos, demo_h2;
