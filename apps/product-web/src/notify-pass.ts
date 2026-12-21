// "Email me when it opens", in the "free for now" box while buying is shut.
// Signed out: a link to sign in, which comes back with ?notify=1 and turns it
// on. Signed in: a button that turns it on, then a line that says so and can
// turn it off. A signed-in pass holder sees nothing: they have it already.

import { h } from "@games/ui";
import { meOrNull, setNotifyPass, type Me } from "./api.ts";
import { swapIn } from "./motion.ts";

const ON = "We will email you once when it opens.";

/** Takes ?notify=1 out of the address. True when it was there. */
export function takeNotifyParam(
  url: URL,
  replace: (path: string) => void = (p) => history.replaceState(history.state, "", p),
): boolean {
  if (!url.searchParams.has("notify")) return false;
  const clean = new URL(url);
  clean.searchParams.delete("notify");
  replace(clean.pathname + clean.search + clean.hash);
  return true;
}

export type NotifyState = "sign-in" | "off" | "on" | "none";

export function notifyState(m: Me | null): NotifyState {
  if (!m || !m.email) return "sign-in";
  if (m.tier === "pass") return "none";
  return m.notifyPass ? "on" : "off";
}

/** Fills each `[data-soon]` box with the control. `wanted`: back from sign-in with ?notify=1. */
export async function mountNotifyPass(boxes: HTMLElement[], wanted: boolean): Promise<void> {
  if (boxes.length === 0) return;
  let state = notifyState(await meOrNull());
  if (wanted && state === "off" && (await setNotifyPass(true)).ok) state = "on";
  for (const box of boxes) {
    const slot = h("span", { class: "soon-notify" });
    box.append(slot);
    render(slot, state);
  }
}

function render(slot: HTMLElement, state: NotifyState): void {
  const error = (text: string) => h("span", { class: "soon-error", role: "alert" }, text);
  const toggle = (on: boolean, label: string) => {
    const btn = h("button", { type: "button", class: "link" }, label);
    btn.onclick = async () => {
      btn.disabled = true;
      const r = await setNotifyPass(on);
      if (r.ok) swapIn(slot, ...parts(on ? "on" : "off"));
      else {
        btn.disabled = false;
        slot.querySelector(".soon-error")?.remove();
        slot.append(error(r.error));
      }
    };
    return btn;
  };
  const parts = (s: NotifyState): HTMLElement[] => {
    switch (s) {
      case "sign-in": {
        const next = encodeURIComponent(`${location.pathname}?notify=1`);
        return [h("a", { href: `/account?next=${next}` }, "Sign in to get an email when it opens")];
      }
      case "off":
        return [toggle(true, "Email me when it opens")];
      case "on":
        return [h("span", { role: "status" }, ON), toggle(false, "Stop")];
      case "none":
        return [];
    }
  };
  slot.replaceChildren(...parts(state));
}
