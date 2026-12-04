// ใครเห็นอะไรได้ — ที่เดียว ทุก service/route เรียกใช้ (spec 3, 5.6, 7)
// ฟังก์ชันล้วน รับรูปร่างสมาชิกแบบหลวมๆ จึงทดสอบได้โดยไม่ต้องมีฐานข้อมูล

type MemberLike = { role: "SENIOR" | "JUNIOR" | "OBSERVER" | string; status?: string };

/** โพสต์/ภารกิจ `MISSION` เห็นเฉพาะพี่ที่ยังอยู่ในบ้าน */
export function canSeeMissions(member: MemberLike): boolean {
  return member.role === "SENIOR" && (member.status ?? "ACTIVE") === "ACTIVE";
}

/** ใส่ใน `where` ของ query ฟีด: พี่เห็นทุกชนิด คนอื่นเห็นเฉพาะโพสต์ธรรมดา (กรองที่ฐานข้อมูล ไม่ใช่ซ่อนในหน้าเว็บ) */
export function postKindFilter(member: MemberLike): { kind?: "NORMAL" } {
  return canSeeMissions(member) ? {} : { kind: "NORMAL" };
}

/** พี่ลงได้ทั้งสองชนิด · น้องลงโพสต์ธรรมดา · ผู้ชมลงไม่ได้ */
export function canPost(member: MemberLike, kind: "NORMAL" | "MISSION"): boolean {
  if (member.role === "SENIOR") return true;
  if (member.role === "JUNIOR") return kind === "NORMAL";
  return false;
}

/** ตัวเองเห็นเสมอ · น้องดูคะแนนพี่ก่อนเฉลยไม่ได้ ("??") · นอกนั้นเห็น */
export function canSeeScore(
  viewer: { id: number; role: string },
  target: { id: number; role: string },
  revealed: boolean,
): boolean {
  if (viewer.id === target.id) return true;
  if (viewer.role === "JUNIOR" && target.role === "SENIOR") return revealed;
  return true;
}

/** กระดานอันดับคือคะแนนของพี่ จึงใช้หลักเดียวกับ canSeeScore: น้องดูได้หลังวันเฉลยเท่านั้น (spec 6.7) */
export function canSeeLeaderboard(viewer: { role: string }, revealed: boolean): boolean {
  return viewer.role !== "JUNIOR" || revealed;
}
