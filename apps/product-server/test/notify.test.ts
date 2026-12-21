import { describe, expect, it, vi } from "vitest";

vi.mock("partyserver", () => ({ Server: class {}, getServerByName: async () => ({}), routePartykitRequest: async () => null }));
import { handleAuth } from "../src/auth.ts";
import { newId, sha256Hex } from "../src/db.ts";
import type { ProductEnv } from "../src/env.ts";
import { handleNotify, NOTIFY_PATH, notifyPassCount } from "../src/notify.ts";
import { fakeD1 } from "./d1.ts";

const T0 = Date.parse("2027-01-15T10:00:00Z");
const ORIGIN = "https://couchpartygames.com";

function setup() {
  const db = fakeD1();
  const user = async () => {
    const id = newId();
    await db.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)").bind(id, `${id}@x.com`, T0).run();
    const token = newId();
    await db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").bind(await sha256Hex(token), id, T0 + 86_400_000).run();
    return `cp_session=${token}`;
  };
  const call = (method: string, cookie?: string) =>
    handleNotify(new Request(ORIGIN + NOTIFY_PATH, { method, headers: cookie ? { cookie } : {} }), db, T0);
  const me = async (cookie: string) => {
    const env = { DB: db } as unknown as ProductEnv;
    const res = await handleAuth(new Request(ORIGIN + "/api/me", { headers: { cookie } }), env, { now: () => T0 } as never);
    return (await res!.json()) as { notifyPass?: boolean };
  };
  return { db, user, call, me };
}

describe("email me when Host Pass opens", () => {
  it("turns on and off for a signed-in user, and /api/me says which", async () => {
    const s = setup();
    const a = await s.user();
    await s.user();
    expect((await s.me(a)).notifyPass).toBe(false);
    expect((await s.call("PUT", a))!.status).toBe(200);
    expect((await s.me(a)).notifyPass).toBe(true);
    expect(await notifyPassCount(s.db)).toBe(1);
    expect((await s.call("DELETE", a))!.status).toBe(200);
    expect((await s.me(a)).notifyPass).toBe(false);
    expect(await notifyPassCount(s.db)).toBe(0);
  });

  it("needs a sign-in, and only answers its own path", async () => {
    const s = setup();
    expect((await s.call("PUT"))!.status).toBe(401);
    expect((await s.call("POST", await s.user()))!.status).toBe(405);
    expect(await handleNotify(new Request(ORIGIN + "/api/me"), s.db, T0)).toBeNull();
  });
});
