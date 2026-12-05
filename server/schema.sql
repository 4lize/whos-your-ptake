-- ตารางทั้งหมดของ Who's Your P'take (MySQL: ใช้ได้ทั้ง MariaDB ในเครื่อง และ TiDB Cloud)
-- สร้างฐานใหม่ด้วยคำสั่งเดียว เช่น:  mysql -h <host> -P <port> -u <user> -p <database> < schema.sql
-- ตาราง sessions (ท้ายไฟล์) เป็นของ express-mysql-session: หน้าตาตามที่ library กำหนด ห้ามแก้ชื่อคอลัมน์
--
-- กติกาของไฟล์นี้
--  * utf8mb4_bin = เทียบตัวพิมพ์เล็ก/ใหญ่ต่างกัน (ค่าตั้งต้นของ TiDB และตรงกับของเดิม)
--  * เวลาเป็น DATETIME(3) เก็บแบบ UTC เสมอ
--  * คอลัมน์ "ล็อก" ที่ว่างได้แต่ห้ามซ้ำ (active_junior_id, active_pairing_id, pairing_id, dm_key):
--    MySQL ยอมให้ NULL ซ้ำได้หลายแถว จึงใช้บังคับ "มีของที่ยังใช้งานได้แค่ 1 อัน"
--  * ไม่พึ่ง ON DELETE CASCADE: จุดที่ลบจริง (ยกเลิกคู่ก่อนเริ่ม) โค้ดลบลูกเองตามลำดับ
--  * AUTO_ID_CACHE=1 (TiDB อ่าน, MariaDB ข้าม): ให้ id เรียงตามลำดับที่บันทึกจริง
--    สำคัญกับแชทซึ่งดึงข้อความใหม่ด้วย "id > ตัวล่าสุด"

CREATE TABLE IF NOT EXISTS users (
  id            INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  email         VARCHAR(255) NOT NULL,           -- ตัวพิมพ์เล็กเสมอ
  password_hash VARCHAR(100) NOT NULL,           -- bcrypt ห้ามส่งออกทาง API
  real_name     VARCHAR(100) NOT NULL,
  nickname      VARCHAR(50)  NOT NULL,
  photo_key     VARCHAR(40)  NULL,           -- รูปจากชุดที่มีให้
  photo_url     VARCHAR(500) NULL,           -- รูปที่อัปเอง (มีค่า = ใช้แทน photo_key)
  contact1      VARCHAR(100) NULL,
  contact2      VARCHAR(100) NULL,
  created_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

CREATE TABLE IF NOT EXISTS pools (
  id            INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(100) NOT NULL,
  description   VARCHAR(500) NOT NULL DEFAULT '',
  start_at      DATETIME(3)  NOT NULL,
  end_at        DATETIME(3)  NOT NULL,           -- ถึงเวลานี้ = เฉลยอัตโนมัติ (คิดตอนอ่าน)
  revealed_at   DATETIME(3)  NULL,               -- มีค่า = ผู้ดูแลกดเฉลยเอง
  created_by_id INT          NOT NULL,
  created_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  FOREIGN KEY (created_by_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

CREATE TABLE IF NOT EXISTS join_codes (
  id      INT                                  NOT NULL AUTO_INCREMENT PRIMARY KEY,
  pool_id INT                                  NOT NULL,
  role    ENUM('SENIOR', 'JUNIOR', 'OBSERVER') NOT NULL, -- ใช้จริงแค่ SENIOR, JUNIOR
  code    VARCHAR(40)                          NOT NULL,
  UNIQUE KEY uq_join_codes_code (code),
  UNIQUE KEY uq_join_codes_pool_role (pool_id, role),
  FOREIGN KEY (pool_id) REFERENCES pools (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

CREATE TABLE IF NOT EXISTS pool_members (
  id          INT                                  NOT NULL AUTO_INCREMENT PRIMARY KEY,
  pool_id     INT                                  NOT NULL,
  user_id     INT                                  NOT NULL,
  role        ENUM('SENIOR', 'JUNIOR', 'OBSERVER') NOT NULL,
  is_admin    BOOLEAN                              NOT NULL DEFAULT FALSE,
  status      ENUM('ACTIVE', 'LEFT')               NOT NULL DEFAULT 'ACTIVE',
  avatar_name VARCHAR(40)                          NULL, -- พี่เท่านั้น
  avatar_key  VARCHAR(40)                          NULL,
  avatar_url  VARCHAR(500)                         NULL, -- รูปอวตารที่อัปเอง (มีค่า = ใช้แทน avatar_key)
  -- role = กล่องที่อยู่ตอนนี้ · คนที่ถูกย้ายไป "ผู้สังเกตการณ์" จำบทบาทเดิมไว้ตรงนี้ จะได้ย้ายกลับถูก
  -- NULL = ไม่ได้เป็นผู้สังเกตการณ์ (หรือข้อมูลเก่า: ผู้สังเกตการณ์ที่ไม่มีค่า นับเป็นพี่)
  base_role   ENUM('SENIOR', 'JUNIOR')             NULL,
  kicked_at   DATETIME(3)                          NULL, -- ออกครั้งล่าสุดเพราะผู้ดูแลเตะ (เก็บเป็นประวัติ กลับเข้าได้)
  -- "Fox" กับ "fox" ต้องนับเป็นชื่อเดียวกัน: ฐานข้อมูลคำนวณตัวพิมพ์เล็กให้เอง แล้วกันซ้ำที่คอลัมน์นี้
  -- ไม่ใช้ collation _ci เพราะมันมองอีโมจิทุกตัวว่าเท่ากัน (🦊 = 🐱)
  avatar_name_lower VARCHAR(40) AS (LOWER(avatar_name)) VIRTUAL,
  joined_at   DATETIME(3)                          NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_members_pool_user (pool_id, user_id),       -- 1 คน 1 บทบาทต่อบ้าน
  UNIQUE KEY uq_members_pool_avatar (pool_id, avatar_name_lower), -- ชื่ออวตารห้ามซ้ำในบ้าน
  KEY ix_members_pool_role (pool_id, role),
  FOREIGN KEY (pool_id) REFERENCES pools (id),
  FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

CREATE TABLE IF NOT EXISTS pairings (
  id               INT         NOT NULL AUTO_INCREMENT PRIMARY KEY,
  pool_id          INT         NOT NULL,
  senior_id        INT         NOT NULL,
  junior_id        INT         NOT NULL,
  active_junior_id INT         NULL, -- = junior_id ตอนคู่ยังใช้งาน → น้องมีคู่ได้คู่เดียว
  created_at       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  ended_at         DATETIME(3) NULL,
  UNIQUE KEY uq_pairings_active_junior (active_junior_id),
  KEY ix_pairings_pool (pool_id),
  KEY ix_pairings_senior (senior_id),
  KEY ix_pairings_junior (junior_id),
  FOREIGN KEY (pool_id) REFERENCES pools (id),
  FOREIGN KEY (senior_id) REFERENCES pool_members (id),
  FOREIGN KEY (junior_id) REFERENCES pool_members (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

CREATE TABLE IF NOT EXISTS chat_rooms (
  id         INT                    NOT NULL AUTO_INCREMENT PRIMARY KEY,
  pool_id    INT                    NOT NULL,
  type       ENUM('PAIR', 'DIRECT') NOT NULL,
  pairing_id INT                    NULL, -- ห้อง PAIR: 1 คู่ = 1 ห้อง
  dm_key     VARCHAR(64)            NULL, -- ห้อง DIRECT: "<poolId>:<memberId เล็ก>:<memberId ใหญ่>"
  closed_at  DATETIME(3)            NULL, -- คู่เก่าหลังย้ายคู่: อ่านได้ ส่งไม่ได้
  created_at DATETIME(3)            NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_rooms_pairing (pairing_id),
  UNIQUE KEY uq_rooms_dm_key (dm_key),
  KEY ix_rooms_pool (pool_id),
  FOREIGN KEY (pool_id) REFERENCES pools (id),
  FOREIGN KEY (pairing_id) REFERENCES pairings (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

-- สมาชิกห้อง: คนสวมรอย "ไม่ใช่" สมาชิกห้อง เข้าได้ผ่านสิทธิ์สวมรอยเท่านั้น
CREATE TABLE IF NOT EXISTS chat_room_members (
  room_id              INT NOT NULL,
  member_id            INT NOT NULL,
  last_read_message_id INT NOT NULL DEFAULT 0,
  PRIMARY KEY (room_id, member_id),
  KEY ix_room_members_member (member_id),
  FOREIGN KEY (room_id) REFERENCES chat_rooms (id),
  FOREIGN KEY (member_id) REFERENCES pool_members (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS posts (
  id         INT                       NOT NULL AUTO_INCREMENT PRIMARY KEY,
  pool_id    INT                       NOT NULL,
  author_id  INT                       NOT NULL,
  kind       ENUM('NORMAL', 'MISSION') NOT NULL DEFAULT 'NORMAL',
  body       TEXT                      NOT NULL,
  image_url  VARCHAR(500)              NULL, -- รูปในโพสต์ (เห็นได้เท่ากับ body)
  created_at DATETIME(3)               NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  deleted_at DATETIME(3)               NULL,
  KEY ix_posts_pool_kind (pool_id, kind, created_at),
  FOREIGN KEY (pool_id) REFERENCES pools (id),
  FOREIGN KEY (author_id) REFERENCES pool_members (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

-- เจ้าของภารกิจ = posts.author_id
CREATE TABLE IF NOT EXISTS missions (
  id              INT         NOT NULL AUTO_INCREMENT PRIMARY KEY,
  post_id         INT         NOT NULL,
  title           VARCHAR(80) NOT NULL,
  tag             ENUM('DELIVERY', 'IMPERSONATE', 'OTHER') NOT NULL DEFAULT 'OTHER',
  status          ENUM('OPEN', 'ACCEPTED', 'SUBMITTED', 'CONFIRMED', 'CANCELLED') NOT NULL DEFAULT 'OPEN',
  doer_id         INT         NULL,
  accepted_at     DATETIME(3) NULL,
  submitted_at    DATETIME(3) NULL,
  confirmed_at    DATETIME(3) NULL,
  cancelled_at    DATETIME(3) NULL,
  cancelled_by_id INT         NULL,
  UNIQUE KEY uq_missions_post (post_id),
  KEY ix_missions_status (status),
  KEY ix_missions_doer (doer_id),
  FOREIGN KEY (post_id) REFERENCES posts (id),
  FOREIGN KEY (doer_id) REFERENCES pool_members (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

CREATE TABLE IF NOT EXISTS impersonation_grants (
  id                INT         NOT NULL AUTO_INCREMENT PRIMARY KEY,
  pool_id           INT         NOT NULL,
  pairing_id        INT         NOT NULL, -- พี่เจ้าของ = pairing.senior_id, น้อง = pairing.junior_id
  impersonator_id   INT         NOT NULL,
  status            ENUM('PENDING', 'ACTIVE', 'DECLINED', 'ENDED') NOT NULL DEFAULT 'PENDING',
  end_reason        ENUM('REVOKED', 'STOPPED', 'EXPIRED', 'REVEAL', 'PAIR_CHANGED') NULL,
  active_pairing_id INT         NULL,     -- = pairing_id ตอน ACTIVE → น้อง 1 คนมีคนสวมรอยได้ทีละคน
  mission_id        INT         NULL,
  requested_at      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  responded_at      DATETIME(3) NULL,
  accepted_at       DATETIME(3) NULL,
  expires_at        DATETIME(3) NULL,     -- accepted_at + 24 ชม.
  ended_at          DATETIME(3) NULL,
  first_used_at     DATETIME(3) NULL,     -- ส่งข้อความแรก → ให้แต้มสวมรอยครั้งเดียว
  UNIQUE KEY uq_grants_active_pairing (active_pairing_id),
  KEY ix_grants_pairing_status (pairing_id, status),
  KEY ix_grants_impersonator_status (impersonator_id, status),
  KEY ix_grants_pool (pool_id),
  FOREIGN KEY (pool_id) REFERENCES pools (id),
  FOREIGN KEY (pairing_id) REFERENCES pairings (id),
  FOREIGN KEY (impersonator_id) REFERENCES pool_members (id),
  FOREIGN KEY (mission_id) REFERENCES missions (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

CREATE TABLE IF NOT EXISTS messages (
  id         INT                          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  room_id    INT                          NOT NULL,
  sender_id  INT                          NOT NULL, -- ผู้ส่ง "จริง" เสมอ ต้องซ่อนจากน้องก่อนเฉลยที่ API
  grant_id   INT                          NULL,     -- มีค่า = ข้อความสวมรอย
  is_whisper BOOLEAN                      NOT NULL DEFAULT FALSE,
  kind       ENUM('TEXT', 'MISSION_CARD') NOT NULL DEFAULT 'TEXT',
  mission_id INT                          NULL,
  body       TEXT                         NOT NULL,
  created_at DATETIME(3)                  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_messages_room_id (room_id, id), -- polling: WHERE room_id = ? AND id > ? ORDER BY id
  KEY ix_messages_grant (grant_id),
  FOREIGN KEY (room_id) REFERENCES chat_rooms (id),
  FOREIGN KEY (sender_id) REFERENCES pool_members (id),
  FOREIGN KEY (grant_id) REFERENCES impersonation_grants (id),
  FOREIGN KEY (mission_id) REFERENCES missions (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

CREATE TABLE IF NOT EXISTS post_likes (
  post_id    INT         NOT NULL,
  member_id  INT         NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (post_id, member_id), -- ไลก์ซ้ำไม่ได้
  FOREIGN KEY (post_id) REFERENCES posts (id),
  FOREIGN KEY (member_id) REFERENCES pool_members (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS mission_interests (
  mission_id INT         NOT NULL,
  member_id  INT         NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (mission_id, member_id), -- กดสนใจซ้ำไม่ได้
  FOREIGN KEY (mission_id) REFERENCES missions (id),
  FOREIGN KEY (member_id) REFERENCES pool_members (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- สมุดแต้ม: เพิ่มอย่างเดียว ไม่แก้ ไม่ลบ · คะแนนรวม = SUM(points)
CREATE TABLE IF NOT EXISTS karma_events (
  id         INT         NOT NULL AUTO_INCREMENT PRIMARY KEY,
  pool_id    INT         NOT NULL,
  member_id  INT         NOT NULL,
  type       ENUM('MESSAGE', 'POST', 'MISSION_GIVER', 'MISSION_DOER', 'IMPERSONATOR', 'GRANTER') NOT NULL,
  points     INT         NOT NULL,
  source_id  INT         NOT NULL, -- id ของสิ่งที่ทำให้ได้แต้ม: message / post / mission / grant
  day_key    CHAR(10)    NOT NULL, -- วันที่ตามเวลาไทย "2026-12-04" ใช้นับเพดานต่อวัน
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_karma_once (member_id, type, source_id), -- เหตุการณ์เดียวกันให้แต้มซ้ำไม่ได้
  KEY ix_karma_member_day (member_id, type, day_key),
  KEY ix_karma_pool_member (pool_id, member_id),
  FOREIGN KEY (pool_id) REFERENCES pools (id),
  FOREIGN KEY (member_id) REFERENCES pool_members (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

-- คำใบ้ผูกกับ "คู่": ย้ายคู่แล้ว พี่ใหม่เขียนคำใบ้ใหม่
CREATE TABLE IF NOT EXISTS hints (
  id         INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  pairing_id INT          NOT NULL,
  level      INT          NOT NULL, -- 1 = ปลดที่ 50 แต้ม, 2 = ปลดที่ 100 แต้ม
  body       VARCHAR(500) NULL,     -- ต้องมี body หรือ image_url อย่างน้อยหนึ่ง (เช็กในโค้ด)
  image_url  VARCHAR(500) NULL,
  created_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_hints_pairing_level (pairing_id, level),
  FOREIGN KEY (pairing_id) REFERENCES pairings (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

-- น้อง 1 คนมีคำตอบ 1 อัน (แก้ได้จนวันเฉลย) · ถูก/ผิดคิดตอนอ่านหลังเฉลย
CREATE TABLE IF NOT EXISTS guesses (
  id                INT         NOT NULL AUTO_INCREMENT PRIMARY KEY,
  junior_id         INT         NOT NULL,
  guessed_senior_id INT         NOT NULL,
  created_at        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_guesses_junior (junior_id),
  FOREIGN KEY (junior_id) REFERENCES pool_members (id),
  FOREIGN KEY (guessed_senior_id) REFERENCES pool_members (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

-- รูปที่อัปโหลด: ใครอัป และเก็บไว้ที่ไหน (บันทึก url ได้เฉพาะรูปที่ตัวเองอัป · ไฟล์เดียวใช้หลายที่ได้)
CREATE TABLE IF NOT EXISTS uploads (
  id            INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id       INT          NOT NULL,
  url           VARCHAR(500) NOT NULL,
  content_type  VARCHAR(20)  NOT NULL,
  size          INT          NOT NULL,       -- ไบต์
  created_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_uploads_url (url),
  KEY idx_uploads_user_time (user_id, created_at),
  FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

-- เก็บ session ของคนที่ล็อกอินอยู่ (browser ถือแค่เลขบัตรใน cookie)
CREATE TABLE IF NOT EXISTS sessions (
  session_id VARCHAR(128)     NOT NULL PRIMARY KEY,
  expires    INT(11) UNSIGNED NOT NULL,
  data       MEDIUMTEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
