// ขั้นตอนภารกิจ (state machine) — ฟังก์ชันล้วน (spec 5.6)
// ตารางเดียวบอกว่า "คำสั่งไหนทำได้จากสถานะไหน" และ "ใครกดได้" · service เรียกที่นี่แล้วค่อยแตะฐานข้อมูล

export const MISSION_STATUSES = ["OPEN", "ACCEPTED", "SUBMITTED", "CONFIRMED", "CANCELLED"] as const;
export type MissionStatus = (typeof MISSION_STATUSES)[number];

export const MISSION_COMMANDS = ["interest", "accept", "submit", "confirm", "cancel"] as const;
export type MissionCommand = (typeof MISSION_COMMANDS)[number];

/** OWNER = เจ้าของโพสต์ภารกิจ · DOER = คนที่ถูกเลือกทำ · OTHER = พี่คนอื่นในบ้าน */
export type MissionActor = "OWNER" | "DOER" | "OTHER";

// จากสถานะ → คำสั่ง → สถานะถัดไป (CONFIRMED / CANCELLED จบแล้ว ไม่มีทางไปต่อ)
const TRANSITIONS: Record<MissionStatus, Partial<Record<MissionCommand, MissionStatus>>> = {
  OPEN: { interest: "OPEN", accept: "ACCEPTED", cancel: "CANCELLED" },
  ACCEPTED: { submit: "SUBMITTED", cancel: "CANCELLED" },
  SUBMITTED: { confirm: "CONFIRMED", cancel: "CANCELLED" },
  CONFIRMED: {},
  CANCELLED: {},
};

const ALLOWED_ACTORS: Record<MissionCommand, readonly MissionActor[]> = {
  interest: ["OTHER"],
  accept: ["OWNER"],
  submit: ["DOER"],
  confirm: ["OWNER"],
  cancel: ["OWNER", "DOER"],
};

/** สถานะถัดไป หรือ null ถ้าสถานะนี้ทำคำสั่งนี้ไม่ได้ */
export function nextMissionStatus(status: MissionStatus, command: MissionCommand): MissionStatus | null {
  return TRANSITIONS[status][command] ?? null;
}

export function canIssue(command: MissionCommand, actor: MissionActor): boolean {
  return ALLOWED_ACTORS[command].includes(actor);
}
