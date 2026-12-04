import { db } from "@/lib/db";

const TABLES = [
  "KarmaEvent", "Guess", "Hint", "Message", "ChatRoomMember", "ChatRoom",
  "ImpersonationGrant", "MissionInterest", "Mission", "PostLike", "Post",
  "Pairing", "JoinCode", "PoolMember", "Pool", "User",
];

/** ล้างทุกตารางของเกม (ใช้ต้น/ท้ายชุด test ที่แตะฐานข้อมูล) */
export async function resetDb() {
  await db.$executeRawUnsafe(
    `TRUNCATE ${TABLES.map((t) => `"${t}"`).join(", ")} RESTART IDENTITY CASCADE`,
  );
}

/** ยิง route handler ตรงๆ (ไม่ต้องเปิด next dev) พร้อมเก็บ cookie ระหว่างคำขอ */
export class TestClient {
  cookie = "";
  async call(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    handler: (req: Request, ctx: { params: Promise<any> }) => Promise<Response>,
    opts: { method?: string; body?: unknown; params?: Record<string, string>; path?: string } = {},
  ) {
    const headers: Record<string, string> = {};
    if (this.cookie) headers.cookie = this.cookie;
    if (opts.body !== undefined) headers["content-type"] = "application/json";
    const req = new Request(`http://localhost/api${opts.path ?? "/x"}`, {
      method: opts.method ?? "GET",
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
    const res = await handler(req, { params: Promise.resolve(opts.params ?? {}) });
    const set = res.headers.get("set-cookie");
    if (set) this.cookie = set.split(";")[0].endsWith("=") ? "" : set.split(";")[0];
    const text = await res.text();
    return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
  }
}
