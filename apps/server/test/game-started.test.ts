import { describe, expect, it } from "vitest";
import { join, send, World } from "./harness.ts";

describe("onGameStarted", () => {
  it("is told each deal, with the seat count, and not when a start is refused", async () => {
    const world = new World();
    const room = world.runtime();
    await room.claim();
    const a = await join(world, room, "Asha");
    await send(room, a, { type: "start-game" });
    expect(world.started).toEqual([]); // one player: Sevens refuses

    await join(world, room, "Ben");
    await send(room, a, { type: "start-game" });
    expect(world.started).toEqual([["sevens", 2]]);
  });

  it("a throwing listener is logged and the game still starts", async () => {
    const world = new World();
    const host = world.host();
    const { RoomRuntime } = await import("../src/runtime.ts");
    const { sevensGame } = await import("@games/sevens/server");
    const room = new RoomRuntime("K7DX", { ...host, onGameStarted: () => { throw new Error("count failed"); } }, { sevens: sevensGame }, "sevens");
    await room.claim();
    const a = await join(world, room, "Asha");
    await join(world, room, "Ben");
    await send(room, a, { type: "start-game" });
    expect(world.errors).toHaveLength(1);
    expect(a.last("update")!.room.phase).toBe("playing");
  });
});
