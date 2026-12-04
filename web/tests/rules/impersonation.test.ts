import { describe, expect, it } from "vitest";
import {
  GRANT_DURATION_MS,
  PENDING_TTL_MS,
  grantComputedStatus,
  grantExpiresAt,
  isGrantActive,
  isPendingExpired,
} from "@/lib/rules/impersonation";
import type { PoolTimes } from "@/lib/rules/time";

const accepted = new Date("2026-12-05T03:00:00.000Z");
const expires = new Date(accepted.getTime() + GRANT_DURATION_MS);
const pool = (over: Partial<PoolTimes> = {}): PoolTimes => ({
  startAt: new Date("2026-12-04T01:00:00.000Z"),
  endAt: new Date("2026-12-20T01:00:00.000Z"),
  revealedAt: null,
  ...over,
});
const active = { status: "ACTIVE", expiresAt: expires };

describe("constants", () => {
  it("24 h and 48 h", () => {
    expect(GRANT_DURATION_MS).toBe(24 * 3600 * 1000);
    expect(PENDING_TTL_MS).toBe(48 * 3600 * 1000);
  });
  it("grantExpiresAt = acceptedAt + 24 h", () => {
    expect(grantExpiresAt(accepted)).toEqual(expires);
  });
});

describe("isGrantActive", () => {
  it("active 1 ms before 24 h, inactive exactly at 24 h", () => {
    expect(isGrantActive(active, pool(), new Date(expires.getTime() - 1))).toBe(true);
    expect(isGrantActive(active, pool(), expires)).toBe(false);
  });
  it("is inactive when the pool ends (auto reveal) before 24 h", () => {
    const p = pool({ endAt: new Date(accepted.getTime() + 3600_000) });
    expect(isGrantActive(active, p, new Date(accepted.getTime() + 3599_999))).toBe(true);
    expect(isGrantActive(active, p, new Date(accepted.getTime() + 3600_000))).toBe(false);
  });
  it("is inactive after a manual reveal before 24 h", () => {
    const now = new Date(accepted.getTime() + 3600_000);
    expect(isGrantActive(active, pool({ revealedAt: now }), now)).toBe(false);
  });
  it("only ACTIVE grants count", () => {
    for (const status of ["PENDING", "DECLINED", "ENDED"]) {
      expect(isGrantActive({ status, expiresAt: expires }, pool(), accepted)).toBe(false);
    }
  });
  it("ACTIVE without expiresAt is never active", () => {
    expect(isGrantActive({ status: "ACTIVE", expiresAt: null }, pool(), accepted)).toBe(false);
  });
});

describe("isPendingExpired", () => {
  const requestedAt = new Date("2026-12-05T00:00:00.000Z");
  const g = { status: "PENDING", requestedAt };
  it("boundary at 48 h", () => {
    expect(isPendingExpired(g, new Date(requestedAt.getTime() + PENDING_TTL_MS - 1))).toBe(false);
    expect(isPendingExpired(g, new Date(requestedAt.getTime() + PENDING_TTL_MS))).toBe(true);
  });
  it("non-PENDING is never 'pending expired'", () => {
    const late = new Date(requestedAt.getTime() + PENDING_TTL_MS * 2);
    expect(isPendingExpired({ status: "ACTIVE", requestedAt }, late)).toBe(false);
  });
});

describe("grantComputedStatus", () => {
  const requestedAt = new Date("2026-12-05T00:00:00.000Z");
  const base = { requestedAt, expiresAt: expires };
  it("passes through stored states", () => {
    expect(grantComputedStatus({ ...base, status: "DECLINED" }, pool(), accepted)).toBe("DECLINED");
    expect(grantComputedStatus({ ...base, status: "ENDED" }, pool(), accepted)).toBe("ENDED");
  });
  it("PENDING → PENDING, then EXPIRED after 48 h", () => {
    const g = { ...base, status: "PENDING", expiresAt: null };
    expect(grantComputedStatus(g, pool(), requestedAt)).toBe("PENDING");
    expect(grantComputedStatus(g, pool(), new Date(requestedAt.getTime() + PENDING_TTL_MS))).toBe("EXPIRED");
  });
  it("ACTIVE → ACTIVE, EXPIRED after 24 h, ENDED_BY_REVEAL after reveal", () => {
    const g = { ...base, status: "ACTIVE" };
    expect(grantComputedStatus(g, pool(), accepted)).toBe("ACTIVE");
    expect(grantComputedStatus(g, pool(), expires)).toBe("EXPIRED");
    const early = new Date(accepted.getTime() + 1000);
    expect(grantComputedStatus(g, pool({ revealedAt: early }), early)).toBe("ENDED_BY_REVEAL");
  });
  it("reveal wins over timeout when both passed", () => {
    const g = { ...base, status: "ACTIVE" };
    const late = new Date(expires.getTime() + 1000);
    expect(grantComputedStatus(g, pool({ endAt: expires }), late)).toBe("ENDED_BY_REVEAL");
  });
});
