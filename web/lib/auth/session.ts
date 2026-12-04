import { SignJWT, jwtVerify } from "jose";

// Session = JWT ที่ลงชื่อด้วย SESSION_SECRET เก็บใน cookie "session" แบบ httpOnly
// (JavaScript ในหน้าเว็บอ่านไม่ได้ → กันขโมย token) ไม่ต้องมีตาราง session
export const SESSION_COOKIE = "session";
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60; // 7 วัน

function secretKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET is missing or shorter than 32 characters");
  }
  return new TextEncoder().encode(secret);
}

export async function signSession(userId: number, now: Date = new Date()): Promise<string> {
  const iat = Math.floor(now.getTime() / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(userId))
    .setIssuedAt(iat)
    .setExpirationTime(iat + SESSION_MAX_AGE_SECONDS)
    .sign(secretKey());
}

/** คืน userId ถ้า token ถูกต้องและยังไม่หมดอายุ ไม่งั้น null (ไม่ throw) */
export async function verifySession(token: string, now: Date = new Date()): Promise<number | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey(), {
      algorithms: ["HS256"],
      currentDate: now,
    });
    const id = Number(payload.sub);
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

/** อ่านค่า cookie ชื่อ name จาก header `Cookie` */
export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

export async function readSession(req: Request, now: Date = new Date()): Promise<number | null> {
  const token = readCookie(req, SESSION_COOKIE);
  return token ? verifySession(token, now) : null;
}

const baseAttrs = () =>
  ["Path=/", "HttpOnly", "SameSite=Lax", process.env.NODE_ENV === "production" ? "Secure" : ""]
    .filter(Boolean)
    .join("; ");

export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${token}; ${baseAttrs()}; Max-Age=${SESSION_MAX_AGE_SECONDS}`;
}

export function clearedSessionCookie(): string {
  return `${SESSION_COOKIE}=; ${baseAttrs()}; Max-Age=0`;
}
