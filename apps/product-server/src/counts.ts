import type { Db } from "./db.ts";

// Daily totals that outlive the room notes (prune deletes those after a day).
// Counts only, so they can be kept: nothing here names a person, an IP or a room.

/** The UTC date of `ms`, as YYYY-MM-DD. */
export const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Midnight UTC at the start of `ms`'s day. */
export const dayStart = (ms: number): number => Date.parse(`${dayOf(ms)}T00:00:00Z`);

const BUMP = "INSERT INTO daily_counts (day, key, n) VALUES (?, ?, 1) ON CONFLICT (day, key) DO UPDATE SET n = n + 1";

/** One statement that adds 1 to `key` on `day`. */
export const bump = (db: Db, day: string, key: string) => db.prepare(BUMP).bind(day, key);

/**
 * One statement that adds 1 to `key` on `day`, only when this IP hash has no
 * room yet today. Batched before the room's own row, so the room doesn't count itself.
 */
export const bumpIfFirstToday = (db: Db, day: string, key: string, ipHash: string, since: number) =>
  db
    .prepare(
      `INSERT INTO daily_counts (day, key, n)
       SELECT ?, ?, 1 WHERE NOT EXISTS (SELECT 1 FROM rooms WHERE ip_hash = ? AND created_at >= ?)
       ON CONFLICT (day, key) DO UPDATE SET n = n + 1`,
    )
    .bind(day, key, ipHash, since);

/** A game was dealt in some room. */
export function countGame(db: Db, now: number, gameId: string): Promise<unknown> {
  const day = dayOf(now);
  return db.batch([bump(db, day, "games"), bump(db, day, `game:${gameId}`)]);
}

/** Totals for the last `days` days (today included), newest first. */
export async function readCounts(db: Db, now: number, days: number): Promise<{ day: string; counts: Record<string, number> }[]> {
  const since = dayOf(now - (days - 1) * 86_400_000);
  const rows = (
    await db.prepare("SELECT day, key, n FROM daily_counts WHERE day >= ? AND day <= ? ORDER BY day DESC, key").bind(since, dayOf(now)).all<{ day: string; key: string; n: number }>()
  ).results;
  const out: { day: string; counts: Record<string, number> }[] = [];
  for (const r of rows) {
    if (out.at(-1)?.day !== r.day) out.push({ day: r.day, counts: {} });
    out.at(-1)!.counts[r.key] = r.n;
  }
  return out;
}
