import { handle, noContent } from "@/lib/http";
import { clearedSessionCookie } from "@/lib/auth/session";

// POST /api/auth/logout — ลบ cookie (ไม่ต้องล็อกอินก็เรียกได้ ไม่เสียหาย)
export const POST = handle(async () =>
  noContent({ headers: { "Set-Cookie": clearedSessionCookie() } }),
);
