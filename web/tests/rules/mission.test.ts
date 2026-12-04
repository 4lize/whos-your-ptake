import { describe, expect, it } from "vitest";
import {
  MISSION_COMMANDS,
  MISSION_STATUSES,
  canIssue,
  nextMissionStatus,
  type MissionCommand,
  type MissionStatus,
} from "@/lib/rules/mission";
import { MissionStatus as PrismaMissionStatus } from "@/lib/generated/prisma/enums";

describe("mission state machine", () => {
  it("statuses match the Prisma enum", () => {
    expect([...MISSION_STATUSES].sort()).toEqual(Object.values(PrismaMissionStatus).sort());
  });

  // every (status, command) pair: the whole table, written out
  const table: Record<MissionStatus, Partial<Record<MissionCommand, MissionStatus>>> = {
    OPEN: { interest: "OPEN", accept: "ACCEPTED", cancel: "CANCELLED" },
    ACCEPTED: { submit: "SUBMITTED", cancel: "CANCELLED" },
    SUBMITTED: { confirm: "CONFIRMED", cancel: "CANCELLED" },
    CONFIRMED: {},
    CANCELLED: {},
  };
  for (const status of MISSION_STATUSES) {
    for (const command of MISSION_COMMANDS) {
      const expected = table[status][command] ?? null;
      it(`${status} + ${command} → ${expected ?? "not allowed"}`, () => {
        expect(nextMissionStatus(status, command)).toBe(expected);
      });
    }
  }
});

describe("who may issue each command", () => {
  it("owner: accept, confirm, cancel · never interest/submit", () => {
    expect(canIssue("accept", "OWNER")).toBe(true);
    expect(canIssue("confirm", "OWNER")).toBe(true);
    expect(canIssue("cancel", "OWNER")).toBe(true);
    expect(canIssue("interest", "OWNER")).toBe(false);
    expect(canIssue("submit", "OWNER")).toBe(false);
  });
  it("doer: submit, cancel only", () => {
    expect(canIssue("submit", "DOER")).toBe(true);
    expect(canIssue("cancel", "DOER")).toBe(true);
    for (const c of ["interest", "accept", "confirm"] as const) expect(canIssue(c, "DOER")).toBe(false);
  });
  it("other senior: interest only", () => {
    expect(canIssue("interest", "OTHER")).toBe(true);
    for (const c of ["accept", "submit", "confirm", "cancel"] as const) expect(canIssue(c, "OTHER")).toBe(false);
  });
});
