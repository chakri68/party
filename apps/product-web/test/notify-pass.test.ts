import { describe, expect, it } from "vitest";
import { notifyState, takeNotifyParam } from "../src/notify-pass.ts";

describe("email me when Host Pass opens", () => {
  it("asks a signed-out visitor to sign in, offers it to a free user, and hides it from a pass holder", () => {
    expect(notifyState(null)).toBe("sign-in");
    expect(notifyState({ email: null, tier: "free" })).toBe("sign-in");
    expect(notifyState({ email: "a@x.com", tier: "free" })).toBe("off");
    expect(notifyState({ email: "a@x.com", tier: "free", notifyPass: true })).toBe("on");
    expect(notifyState({ email: "a@x.com", tier: "pass" })).toBe("none");
  });

  it("takes ?notify=1 out of the address and keeps the rest", () => {
    const paths: string[] = [];
    expect(takeNotifyParam(new URL("https://c.com/pricing?notify=1&x=2#faq"), (p) => paths.push(p))).toBe(true);
    expect(paths).toEqual(["/pricing?x=2#faq"]);
    expect(takeNotifyParam(new URL("https://c.com/pricing"), (p) => paths.push(p))).toBe(false);
    expect(paths).toHaveLength(1);
  });
});
