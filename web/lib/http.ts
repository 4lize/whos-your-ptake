import { ZodError } from "zod";

// ทุก route ใช้ตัวช่วยชุดนี้ให้หน้าตา error เหมือนกันหมด (spec §6)
// error: { "error": { "code": "GRANT_EXPIRED", "message": "...", "details"?: ... } }

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// ทางลัดสำหรับ status ที่ใช้บ่อย — ใช้ throw ได้ทุกที่ใน service/policy
export const badRequest = (message: string, code = "BAD_REQUEST", details?: unknown) =>
  new ApiError(400, code, message, details);
export const unauthorized = (message = "กรุณาเข้าสู่ระบบ", code = "UNAUTHORIZED") =>
  new ApiError(401, code, message);
export const forbidden = (message = "ไม่มีสิทธิ์ทำสิ่งนี้", code = "FORBIDDEN") =>
  new ApiError(403, code, message);
export const notFound = (message = "ไม่พบข้อมูล", code = "NOT_FOUND") =>
  new ApiError(404, code, message);
export const conflict = (message: string, code = "CONFLICT") =>
  new ApiError(409, code, message);

export type ErrorBody = {
  error: { code: string; message: string; details?: unknown };
};

export function json<T>(data: T, status = 200, init?: ResponseInit): Response {
  return Response.json(data, { ...init, status });
}

export function noContent(init?: ResponseInit): Response {
  return new Response(null, { ...init, status: 204 });
}

export function errorResponse(
  status: number,
  code: string,
  message: string,
  details?: unknown,
): Response {
  const body: ErrorBody = { error: { code, message, ...(details === undefined ? {} : { details }) } };
  return Response.json(body, { status });
}

// params ใน route handler ของ Next 15+ เป็น Promise
export type RouteContext<P extends Record<string, string> = Record<string, string>> = {
  params: Promise<P>;
};

type Handler<P extends Record<string, string>> = (
  req: Request,
  ctx: RouteContext<P>,
) => Promise<Response> | Response;

/**
 * ห่อ route handler: จับ error แล้วแปลงเป็น status code
 * - ApiError → status ที่ตั้งไว้
 * - ZodError → 400 พร้อมรายการช่องที่ผิด
 * - Prisma unique (P2002) ที่หลุดมา → 409 (กันกดพร้อมกัน)
 * - อื่นๆ → 500 ข้อความกลางๆ (ไม่รั่วรายละเอียดภายใน)
 */
export function handle<P extends Record<string, string> = Record<string, string>>(
  fn: Handler<P>,
): (req: Request, ctx: RouteContext<P>) => Promise<Response> {
  return async (req, ctx) => {
    try {
      return await fn(req, ctx);
    } catch (err) {
      return toErrorResponse(err);
    }
  };
}

export function toErrorResponse(err: unknown): Response {
  if (err instanceof ApiError) {
    return errorResponse(err.status, err.code, err.message, err.details);
  }
  if (err instanceof ZodError) {
    return errorResponse(
      400,
      "VALIDATION_ERROR",
      "ข้อมูลที่ส่งมาไม่ถูกต้อง",
      err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    );
  }
  if (isPrismaError(err, "P2002")) {
    return errorResponse(409, "CONFLICT", "ข้อมูลซ้ำหรือถูกใช้ไปแล้ว");
  }
  if (isPrismaError(err, "P2025")) {
    return errorResponse(404, "NOT_FOUND", "ไม่พบข้อมูล");
  }
  console.error("[api] unhandled error:", err instanceof Error ? err.message : err);
  return errorResponse(500, "INTERNAL", "เกิดข้อผิดพลาดภายในระบบ");
}

export function isPrismaError(err: unknown, code: string): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === code
  );
}

// อ่าน body เป็น JSON — body ว่าง/ไม่ใช่ JSON = 400 (ไม่ใช่ 500)
export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw badRequest("body ต้องเป็น JSON", "INVALID_JSON");
  }
}

// แปลง id จาก URL เป็นตัวเลข — ไม่ใช่ตัวเลข = 404 (ไม่บอกว่ามีอะไรอยู่)
export function parseId(value: string, label = "id"): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw notFound(`ไม่พบ ${label}`);
  return n;
}
