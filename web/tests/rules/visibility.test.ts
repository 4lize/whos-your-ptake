import { describe, expect, it } from "vitest";
import { canPost, canSeeMissions, canSeeScore, postKindFilter } from "@/lib/policies/visibility";

const m = (role: "SENIOR" | "JUNIOR" | "OBSERVER", status = "ACTIVE") => ({ id: 1, role, status });

describe("canSeeMissions", () => {
  it("only active seniors", () => {
    expect(canSeeMissions(m("SENIOR"))).toBe(true);
    expect(canSeeMissions(m("JUNIOR"))).toBe(false);
    expect(canSeeMissions(m("OBSERVER"))).toBe(false);
    expect(canSeeMissions(m("SENIOR", "LEFT"))).toBe(false);
  });
});

describe("postKindFilter", () => {
  it("seniors see everything, everyone else NORMAL only", () => {
    expect(postKindFilter(m("SENIOR"))).toEqual({});
    expect(postKindFilter(m("JUNIOR"))).toEqual({ kind: "NORMAL" });
    expect(postKindFilter(m("OBSERVER"))).toEqual({ kind: "NORMAL" });
  });
});

describe("canPost", () => {
  it("seniors post both kinds, juniors normal only, observers nothing", () => {
    expect(canPost(m("SENIOR"), "NORMAL")).toBe(true);
    expect(canPost(m("SENIOR"), "MISSION")).toBe(true);
    expect(canPost(m("JUNIOR"), "NORMAL")).toBe(true);
    expect(canPost(m("JUNIOR"), "MISSION")).toBe(false);
    expect(canPost(m("OBSERVER"), "NORMAL")).toBe(false);
    expect(canPost(m("OBSERVER"), "MISSION")).toBe(false);
  });
});

describe("canSeeScore (spec section 7)", () => {
  const junior = { id: 1, role: "JUNIOR" as const };
  const senior = { id: 2, role: "SENIOR" as const };
  const otherJunior = { id: 3, role: "JUNIOR" as const };
  it("you always see yourself", () => {
    expect(canSeeScore(junior, junior, false)).toBe(true);
    expect(canSeeScore(senior, senior, false)).toBe(true);
  });
  it("a junior can't see a senior's score before reveal, can after", () => {
    expect(canSeeScore(junior, senior, false)).toBe(false);
    expect(canSeeScore(junior, senior, true)).toBe(true);
  });
  it("juniors see juniors; seniors and observers see everyone", () => {
    expect(canSeeScore(junior, otherJunior, false)).toBe(true);
    expect(canSeeScore(senior, junior, false)).toBe(true);
    expect(canSeeScore({ id: 9, role: "OBSERVER" }, senior, false)).toBe(true);
  });
});
