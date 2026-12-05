-- เติมอวตารให้ "พี่ที่อยู่ในบ้านแล้ว" แต่อวตารยังไม่ครบ (เจ้าของ 2026-12-06)
-- พี่ = ยังอยู่ในบ้าน และอยู่กล่องพี่ หรืออยู่กล่องผู้สังเกตการณ์โดยเดิมเป็นพี่ (รวมผู้ดูแล)
-- ชื่อ = "พี่" + เลข 4 หลัก ไม่ซ้ำในบ้าน · รูป = สุ่มจากชุด · ช่องที่มีอยู่แล้วไม่ถูกแตะ
--
-- รันเมื่อไร: "หลัง" deploy โค้ดใหม่ (ถ้ารันก่อน โค้ดเก่ายังสร้างพี่ที่ไม่มีอวตารได้อีก) · ไม่ต้องแก้ตาราง
-- รันซ้ำได้: รอบสองไม่มีแถวไหนเข้าเงื่อนไข จึงไม่เปลี่ยนอะไร
-- ชื่อไม่ซ้ำเพราะ: แต่ละบ้านเอาเลข 1000-9999 ที่ "ยังไม่มีใครใช้" (รวมคนที่ออกไปแล้ว) มาสับลำดับ
--   แล้วแจกตัวที่ 1 ให้คนที่ 1 ตัวที่ 2 ให้คนที่ 2 ... สองคนจึงได้เลขเดียวกันไม่ได้
--   และ UNIQUE uq_members_pool_avatar กันอีกชั้น (ถ้ามีคนตั้งชื่อชนพอดีระหว่างรัน คำสั่งจะล้มทั้งคำสั่ง ให้รันใหม่)

SET NAMES utf8mb4;

-- 1) ชื่อ
UPDATE pool_members AS m
  JOIN (
    SELECT need.id, free.name
      FROM (
        SELECT id, pool_id, ROW_NUMBER() OVER (PARTITION BY pool_id ORDER BY id) AS seq
          FROM pool_members
         WHERE status = 'ACTIVE'
           AND (role = 'SENIOR' OR (role = 'OBSERVER' AND COALESCE(base_role, 'SENIOR') = 'SENIOR'))
           AND avatar_name IS NULL
      ) AS need
      JOIN (
        SELECT pool_id, name, ROW_NUMBER() OVER (PARTITION BY pool_id ORDER BY lottery) AS seq
          FROM (
            SELECT house.pool_id, CONCAT('พี่', 1000 + a.d * 1000 + b.d * 100 + c.d * 10 + e.d) AS name, RAND() AS lottery
              FROM (
                SELECT DISTINCT pool_id
                  FROM pool_members
                 WHERE status = 'ACTIVE'
                   AND (role = 'SENIOR' OR (role = 'OBSERVER' AND COALESCE(base_role, 'SENIOR') = 'SENIOR'))
                   AND avatar_name IS NULL
              ) AS house
             CROSS JOIN (SELECT 0 AS d UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
                         UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8) AS a
             CROSS JOIN (SELECT 0 AS d UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
                         UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) AS b
             CROSS JOIN (SELECT 0 AS d UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
                         UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) AS c
             CROSS JOIN (SELECT 0 AS d UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
                         UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) AS e
          ) AS candidate
         WHERE NOT EXISTS (
           SELECT 1 FROM pool_members t WHERE t.pool_id = candidate.pool_id AND t.avatar_name_lower = candidate.name
         )
      ) AS free ON free.pool_id = need.pool_id AND free.seq = need.seq
  ) AS pick ON pick.id = m.id
   SET m.avatar_name = pick.name;

-- 2) รูป (เฉพาะคนที่ไม่มีทั้งรูปชุดและรูปอัป) · รายการต้องตรงกับ AVATAR_PRESET_KEYS ใน rules.js
UPDATE pool_members
   SET avatar_key = ELT(1 + FLOOR(RAND() * 12),
         'fox', 'panda', 'tiger', 'frog', 'octopus', 'owl', 'whale', 'unicorn', 'bee', 'turtle', 'penguin', 'rabbit')
 WHERE status = 'ACTIVE'
   AND (role = 'SENIOR' OR (role = 'OBSERVER' AND COALESCE(base_role, 'SENIOR') = 'SENIOR'))
   AND avatar_key IS NULL
   AND avatar_url IS NULL;

-- 3) ตรวจ: ต้องได้ 0
SELECT COUNT(*) AS still_incomplete
  FROM pool_members
 WHERE status = 'ACTIVE'
   AND (role = 'SENIOR' OR (role = 'OBSERVER' AND COALESCE(base_role, 'SENIOR') = 'SENIOR'))
   AND (avatar_name IS NULL OR (avatar_key IS NULL AND avatar_url IS NULL));
