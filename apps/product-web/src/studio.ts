// The studio's signature, "made with care by things in theory", for the
// room's pages: the start page's footer and the slot after a party. The
// static pages get the same partial at build time (partials/footer.html).

import signature from "../partials/studio-signature.html?raw";

let made = 0;

/** A fresh copy, with its mask ids made unique so two on a page never share one. */
export function studioSignature(): HTMLElement {
  const n = ++made;
  const t = document.createElement("template");
  t.innerHTML = signature.replace(/<!--[\s\S]*?-->/g, "").replaceAll("studio-sig", `studio-sig-${n}`).trim();
  return t.content.firstElementChild as HTMLElement;
}
