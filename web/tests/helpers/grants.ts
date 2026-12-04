import { GET as listRoute, POST as requestRoute } from "@/app/api/pools/[poolId]/grants/route";
import { POST as acceptRoute } from "@/app/api/grants/[grantId]/accept/route";
import { POST as declineRoute } from "@/app/api/grants/[grantId]/decline/route";
import { POST as endRoute } from "@/app/api/grants/[grantId]/end/route";
import type { TestClient } from "./db";
import { joinWith, signUp } from "./world";
import type { World } from "./chat";

type Who = { client: TestClient; memberId: number };

export const requestGrant = (who: Who, poolId: number, pairingId: number) =>
  who.client.call(requestRoute, { params: { poolId: String(poolId) }, method: "POST", body: { pairingId } });

export const listGrants = (who: Who, poolId: number, as?: string) =>
  who.client.call(listRoute, { params: { poolId: String(poolId) }, path: as ? `/x?as=${as}` : "/x" });

const act = (route: typeof acceptRoute) => (who: Who, grantId: number) =>
  who.client.call(route, { params: { grantId: String(grantId) }, method: "POST" });
export const acceptGrant = act(acceptRoute);
export const declineGrant = act(declineRoute);
export const endGrant = act(endRoute);

/** พี่เพิ่มอีกคน (เข้าบ้านด้วยรหัสพี่) */
export async function addSenior(w: World, nickname: string): Promise<Who> {
  const s = await signUp(nickname);
  const r = await joinWith(s.client, w.codes.senior);
  return { client: s.client, memberId: r.body.member.id as number };
}
