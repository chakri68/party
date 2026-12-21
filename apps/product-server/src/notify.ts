// "Email me when Host Pass opens", for signed-in users while buying is shut.
// PUT turns it on, DELETE turns it off. /api/me says which it is. Nobody is
// emailed by this code: when buying opens, the list is read once and mailed
// by hand (docs/couchparty.md).

import { userFromRequest } from "./auth.ts";
import type { Db } from "./db.ts";
import { json } from "./http.ts";

export const NOTIFY_PATH = "/api/account/notify-pass";

export async function handleNotify(request: Request, db: Db, now: number): Promise<Response | null> {
  if (new URL(request.url).pathname !== NOTIFY_PATH) return null;
  if (request.method !== "PUT" && request.method !== "DELETE") return json({ error: "Not allowed." }, 405);
  const user = await userFromRequest(db, request, now);
  if (!user) return json({ error: "Sign in first." }, 401);
  await db
    .prepare("UPDATE users SET notify_pass_at = ? WHERE id = ?")
    .bind(request.method === "PUT" ? now : null, user.id)
    .run();
  return json({ ok: true });
}

export async function notifyPassOn(db: Db, userId: string): Promise<boolean> {
  const row = await db.prepare("SELECT notify_pass_at AS at FROM users WHERE id = ?").bind(userId).first<{ at: number | null }>();
  return row?.at != null;
}

/** How many people asked: a number only, for `pnpm admin counts`. */
export async function notifyPassCount(db: Db): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM users WHERE notify_pass_at IS NOT NULL").first<{ n: number }>();
  return row?.n ?? 0;
}
