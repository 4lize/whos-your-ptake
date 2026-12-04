import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ApiError, conflict, handle, parseId, readJson } from "@/lib/http";

const ctx = { params: Promise.resolve({}) };
const req = (body?: string) => new Request("http://x/api", { method: "POST", body });

describe("handle()", () => {
  it("passes a normal response through", async () => {
    const res = await handle(() => Response.json({ ok: true }))(req(), ctx);
    expect(res.status).toBe(200);
  });

  it("turns ApiError into its status + error body", async () => {
    const res = await handle(() => {
      throw conflict("น้องคนนี้มีคนสวมรอยอยู่แล้ว", "GRANT_ACTIVE");
    })(req(), ctx);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: { code: "GRANT_ACTIVE", message: "น้องคนนี้มีคนสวมรอยอยู่แล้ว" },
    });
  });

  it("turns ZodError into 400 with the failing fields", async () => {
    const res = await handle(() => {
      z.object({ email: z.string().email() }).parse({ email: "nope" });
      return Response.json({});
    })(req(), ctx);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details[0].path).toBe("email");
  });

  it("maps a leaked Prisma unique error (P2002) to 409", async () => {
    const res = await handle(() => {
      throw Object.assign(new Error("unique"), { code: "P2002" });
    })(req(), ctx);
    expect(res.status).toBe(409);
  });

  it("hides internals on unknown errors (500)", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await handle(() => {
      throw new Error("secret connection string postgres://...");
    })(req(), ctx);
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("postgres");
    spy.mockRestore();
  });
});

describe("helpers", () => {
  it("readJson rejects non-JSON with 400", async () => {
    await expect(readJson(req("not json"))).rejects.toMatchObject({ status: 400, code: "INVALID_JSON" });
  });
  it("parseId accepts positive ints and 404s the rest", () => {
    expect(parseId("12")).toBe(12);
    for (const bad of ["0", "-1", "abc", "1.5", ""]) {
      expect(() => parseId(bad)).toThrow(ApiError);
    }
  });
});
