import { describe, expect, it, vi } from "vitest";

vi.mock("partyserver", () => ({ Server: class {}, getServerByName: async () => ({}), routePartykitRequest: async () => null }));
import { handleAdmin } from "../src/admin.ts";
import { countGame, dayOf, readCounts } from "../src/counts.ts";
import type { ProductEnv } from "../src/env.ts";
import { prune } from "../src/prune.ts";
import { recordRoom } from "../src/rooms.ts";
// @ts-expect-error plain .mjs script, no types
import { countsLines, parseArgs } from "../../../scripts/admin.mjs";
import { fakeD1 } from "./d1.ts";

// 2027-01-15T10:00:00Z
const T0 = Date.parse("2027-01-15T10:00:00Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ORIGIN = "https://couchpartygames.com";

const req = (ip: string, hostedBefore = false) =>
  new Request(ORIGIN + "/api/rooms", {
    method: "POST",
    headers: { "cf-connecting-ip": ip, ...(hostedBefore ? { "x-cp-hosted-before": "1" } : {}) },
  });

function setup() {
  const db = fakeD1();
  const clock = { t: T0 };
  const record = recordRoom(db, "test-ip-key", () => clock.t);
  const day = async (ms = clock.t) => (await readCounts(db, ms, 1))[0]?.counts ?? {};
  return { db, clock, record, day };
}

describe("daily counts", () => {
  it("counts rooms by tier, and a host once a day", async () => {
    const { clock, record, day } = setup();
    await record("AAAA", { tier: "free" }, req("1.1.1.1"));
    clock.t += HOUR;
    await record("BBBB", { tier: "free" }, req("1.1.1.1"));
    await record("CCCC", { tier: "pass" }, req("2.2.2.2"));
    expect(await day()).toEqual({ rooms: 3, "rooms:free": 2, "rooms:pass": 1, hosts: 2 });
  });

  it("counts a returning host when the browser says it hosted on an earlier day, once a day", async () => {
    const { clock, record, day } = setup();
    await record("AAAA", { tier: "free" }, req("1.1.1.1", true));
    clock.t += HOUR;
    await record("BBBB", { tier: "free" }, req("1.1.1.1", true));
    await record("CCCC", { tier: "free" }, req("2.2.2.2"));
    expect(await day()).toMatchObject({ hosts: 2, "hosts:returning": 1 });
  });

  it("a host from yesterday is new again today, and days stay apart", async () => {
    const { clock, record, day } = setup();
    await record("AAAA", { tier: "free" }, req("1.1.1.1"));
    clock.t += DAY;
    await record("BBBB", { tier: "free" }, req("1.1.1.1", true));
    expect(await day(T0)).toEqual({ rooms: 1, "rooms:free": 1, hosts: 1 });
    expect(await day()).toEqual({ rooms: 1, "rooms:free": 1, hosts: 1, "hosts:returning": 1 });
  });

  it("counts games by id", async () => {
    const { db, day } = setup();
    await countGame(db, T0, "sevens");
    await countGame(db, T0, "sevens");
    await countGame(db, T0, "rally");
    expect(await day()).toEqual({ games: 3, "game:sevens": 2, "game:rally": 1 });
  });

  it("reads the last N days, newest first, and prune keeps them", async () => {
    const { db } = setup();
    await countGame(db, T0 - 2 * DAY, "sevens");
    await countGame(db, T0, "rally");
    await prune(db, T0 + 30 * DAY);
    expect((await readCounts(db, T0, 3)).map((d) => d.day)).toEqual([dayOf(T0), dayOf(T0 - 2 * DAY)]);
    expect((await readCounts(db, T0, 2)).map((d) => d.day)).toEqual([dayOf(T0)]);
  });

  it("is an admin route, and an admin command", async () => {
    const { db } = setup();
    await countGame(db, T0, "sevens");
    const env = { DB: db, ADMIN_KEY: "k3y" } as unknown as ProductEnv;
    const get = (q: string, auth = "Bearer k3y") =>
      handleAdmin(new Request(`${ORIGIN}/api/admin/counts${q}`, { headers: { authorization: auth } }), env, () => T0);
    const ok = await get("?days=7");
    expect(await ok!.json()).toEqual({ counts: [{ day: "2027-01-15", counts: { games: 1, "game:sevens": 1 } }], waiting: 0 });
    expect((await get("?days=0"))!.status).toBe(400);
    expect((await get("", "Bearer nope"))!.status).toBe(401);

    expect(parseArgs(["counts"]).request).toEqual({ method: "GET", path: "/api/admin/counts?days=14" });
    expect(parseArgs(["counts", "--days", "30"]).request).toEqual({ method: "GET", path: "/api/admin/counts?days=30" });
    expect(countsLines([{ day: "2027-01-15", counts: { rooms: 3, "rooms:pass": 1, hosts: 2, "hosts:returning": 1, games: 4, "game:sevens": 1, "game:rally": 3 } }])).toEqual([
      "2027-01-15  rooms 3 (pass 1)  hosts 2 (returning 1)  games 4\n            rally 3, sevens 1",
    ]);
    expect(countsLines([])).toEqual(["No counts yet."]);
  });
});
