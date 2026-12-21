import { dominionManifest } from "@games/dominion/shared";
import { describe, expect, it } from "vitest";
import { games } from "../src/games.ts";
import { setOwnerKey } from "../src/identity.ts";
import { configure, overrideGameNames, shellConfig } from "../src/shell.ts";

describe("the shell seam", () => {
  it("defaults to the Party Games setup", () => {
    expect(shellConfig().homePath).toBe("/");
    expect(shellConfig().appTitle).toBe("Party Games");
    expect(shellConfig().brand).toEqual({ wordmark: "party games", homeHref: "/", label: "Party Games home" });
  });

  it("takes a host app's brand", () => {
    configure({ brand: { wordmark: "CouchParty", homeHref: "/", label: "CouchParty home" } });
    expect(shellConfig().brand.wordmark).toBe("CouchParty");
    configure({});
    expect(shellConfig().brand.wordmark).toBe("party games");
  });

  it("takes options over the defaults and ignores undefined ones", () => {
    configure({ homePath: "/play", appTitle: undefined });
    expect(shellConfig().homePath).toBe("/play");
    expect(shellConfig().appTitle).toBe("Party Games");
    configure({});
    expect(shellConfig().homePath).toBe("/");
  });

  it("renames a game without touching the shared manifest", () => {
    overrideGameNames({ dominion: "Frontier" });
    expect(games.dominion!.manifest.name).toBe("Frontier");
    expect(dominionManifest.name).toBe("Dominion");
    overrideGameNames({ dominion: "Dominion" });
  });

  it("takes a host app's game tag, and has none by default", () => {
    configure({});
    expect(shellConfig().gameTag("dominion")).toBeNull();
    configure({ gameTag: (id) => (id === "dominion" ? "Free for now" : null) });
    expect(shellConfig().gameTag("dominion")).toBe("Free for now");
    expect(shellConfig().gameTag("sevens")).toBeNull();
    configure({});
  });

  it("keeps the host app's party-over hook, and has none by default", () => {
    configure({});
    expect(shellConfig().partyOver).toBeUndefined();
    const hook = () => {};
    configure({ partyOver: hook });
    expect(shellConfig().partyOver).toBe(hook);
    configure({});
  });

  it("soundsAuth defaults to the owner key", () => {
    configure({});
    setOwnerKey(null);
    expect(shellConfig().soundsAuth()).toBeNull();
    setOwnerKey("abc");
    expect(shellConfig().soundsAuth()).toEqual({ authorization: "Bearer abc" });
    setOwnerKey(null);
    const own = () => ({});
    configure({ soundsAuth: own });
    expect(shellConfig().soundsAuth).toBe(own);
    configure({});
  });
});
