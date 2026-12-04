import { db } from "@/lib/db";
import { handle, json, parseId } from "@/lib/http";
import { requireUser } from "@/lib/auth/require";
import { setLike } from "@/lib/services/posts";

// POST = กดไลก์ · DELETE = เลิกไลก์ → { likes } (มองไม่เห็นโพสต์ = 404)
const route = (liked: boolean) =>
  handle<{ postId: string }>(async (req, { params }) => {
    const postId = parseId((await params).postId);
    const user = await requireUser(req);
    return json(await setLike(db, user.id, postId, liked));
  });

export const POST = route(true);
export const DELETE = route(false);
