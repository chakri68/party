import { isValidRoomCode } from "@games/protocol";
import { json, type HostPolicy } from "@games/server/policy";
import { getServerByName } from "partyserver";
import { hmacHex, newId, type Db } from "./db.ts";
import type { ProductEnv } from "./env.ts";
import { clientIp } from "./http.ts";
import { userWithTier } from "./auth.ts";
import { productSoundOwner } from "./sounds.ts";
import { verifyTurnstile } from "./turnstile.ts";
import { bump, bumpIfFirstToday, dayOf, dayStart } from "./counts.ts";

const WINDOW_MS = 6 * 3_600_000;
const MAX_FREE_PER_IP = 5;
const MAX_FREE_TOTAL = 2000;
const TOO_MANY = "Too many rooms right now. Please try again later.";

/**
 * The IP as stored in `rooms`: keyed, so a leaked table can't be reversed by
 * hashing every IPv4. No key means no room, never an unkeyed hash.
 */
export function ipHash(key: string | undefined, ip: string): Promise<string> {
  if (!key) throw new Error("IP_HASH_KEY is not set (wrangler secret put IP_HASH_KEY)");
  return hmacHex(key, ip);
}

export interface RoomDeps {
  now(): number;
  verifyTurnstile(token: string, ip: string, env: ProductEnv): Promise<boolean>;
}

export const realRoomDeps: RoomDeps = {
  now: () => Date.now(),
  verifyTurnstile: (token, ip, env) => verifyTurnstile(env.TURNSTILE_SECRET, token, ip),
};

export function productPolicy(deps: Pick<RoomDeps, "now"> & { verifyTurnstile: (token: string, ip: string, env: ProductEnv) => Promise<boolean> }): HostPolicy {
  return {
    async canCreate(request, serverEnv) {
      const env = serverEnv as unknown as ProductEnv;
      const now = deps.now();
      const hostKey = newId();

      const user = await userWithTier(env.DB, request, now);
      if (user?.tier === "pass") {
        // No Turnstile and no caps for Host Pass, but a runaway script still gets slowed.
        if (!(await env.CREATE_LIMIT.limit({ key: `user:${user.id}` })).success) return { ok: false, response: json({ error: TOO_MANY }, 429) };
        // The room plays this account's sounds. createFetch drops it when SOUNDS isn't bound.
        return { ok: true, grant: { tier: "pass", hostKey, library: user.id }, extra: { hostKey } };
      }

      const ip = clientIp(request);
      const token = request.headers.get("x-turnstile-token") ?? "";
      // The counts only read, so they go out with the Turnstile check instead
      // of after it. The answers are still taken in the old order.
      const counts = freeCounts(env, ip, now - WINDOW_MS);
      counts.catch(() => {});
      if (!(await deps.verifyTurnstile(token, ip, env))) return { ok: false, response: json({ error: "Please try again." }, 403) };
      if (!(await env.CREATE_LIMIT.limit({ key: ip })).success) return { ok: false, response: json({ error: TOO_MANY }, 429) };
      const { mine, all } = await counts;
      if (mine >= MAX_FREE_PER_IP || all >= MAX_FREE_TOTAL) {
        return { ok: false, response: json({ error: TOO_MANY }, 429) };
      }
      // A free room never plays anyone's own sounds.
      return { ok: true, grant: { tier: "free", hostKey, library: null }, extra: { hostKey } };
    },
    soundOwner: (request, serverEnv) => productSoundOwner(request, serverEnv as unknown as ProductEnv, deps.now()),
  };
}

/** Free rooms made since `since`: from this IP, and in all. One query. */
async function freeCounts(env: ProductEnv, ip: string, since: number): Promise<{ mine: number; all: number }> {
  const row = await env.DB.prepare(
    "SELECT COALESCE(SUM(ip_hash = ?), 0) AS mine, COUNT(*) AS all_rooms FROM rooms WHERE tier = 'free' AND created_at > ?",
  )
    .bind(await ipHash(env.IP_HASH_KEY, ip), since)
    .first<{ mine: number; all_rooms: number }>();
  return { mine: row?.mine ?? 0, all: row?.all_rooms ?? 0 };
}

/** The browser's yes-or-no: this host started a room on an earlier day. */
export const HOSTED_BEFORE = "x-cp-hosted-before";

/**
 * The `onRoomCreated` hook: one row per room, for the abuse caps. Only a keyed
 * hash of the IP is kept. The day's totals go up in the same trip: a room, and
 * a host when this IP had no room yet today (returning, when the browser says
 * it hosted on an earlier day).
 */
export function recordRoom(db: Db, ipHashKey: string | undefined, now: () => number = Date.now) {
  return async (code: string, grant: { tier: string }, request: Request): Promise<void> => {
    const t = now();
    const hash = await ipHash(ipHashKey, clientIp(request));
    const day = dayOf(t);
    const firstToday = (key: string) => bumpIfFirstToday(db, day, key, hash, dayStart(t));
    await db.batch([
      firstToday("hosts"),
      ...(request.headers.get(HOSTED_BEFORE) === "1" ? [firstToday("hosts:returning")] : []),
      bump(db, day, "rooms"),
      bump(db, day, `rooms:${grant.tier}`),
      db.prepare("INSERT INTO rooms (code, tier, ip_hash, created_at) VALUES (?, ?, ?, ?)").bind(code, grant.tier, hash, t),
    ]);
  };
}

export interface UpgradeDeps {
  now(): number;
  getRoom(env: ProductEnv, code: string): Promise<{ upgrade(hostKey: string, library?: string | null): Promise<boolean> }>;
}

export const realUpgradeDeps: UpgradeDeps = {
  now: () => Date.now(),
  getRoom: (env, code) => getServerByName(env.Room as unknown as Parameters<typeof getServerByName>[0], code) as never,
};

/** `POST /api/rooms/:code/upgrade`. Null when the request is some other route. */
export async function handleUpgrade(request: Request, env: ProductEnv, deps: UpgradeDeps): Promise<Response | null> {
  const m = /^\/api\/rooms\/([^/]+)\/upgrade$/.exec(new URL(request.url).pathname);
  if (!m || request.method !== "POST") return null;
  const now = deps.now();
  const user = await userWithTier(env.DB, request, now);
  if (!user) return json({ error: "Sign in first." }, 401);
  if (user.tier !== "pass") return json({ error: "This needs Host Pass." }, 402);
  const code = m[1]!.toUpperCase();
  const body = (await request.json().catch(() => null)) as { hostKey?: unknown } | null;
  if (!isValidRoomCode(code) || typeof body?.hostKey !== "string" || !body.hostKey) return json({ error: "That room code is not valid." }, 400);
  const room = await deps.getRoom(env, code);
  // The lifted room plays this account's sounds from now on.
  if (!(await room.upgrade(body.hostKey, user.id))) return json({ error: "That is not your room." }, 403);
  await env.DB.prepare("UPDATE rooms SET tier = 'pass' WHERE code = ?").bind(code).run();
  return json({ ok: true });
}
