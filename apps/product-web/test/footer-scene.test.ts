import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const file = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");

describe("the couch scene under the footer", () => {
  it("is on the landing page only, under the footer, hidden from screen readers", () => {
    const index = file("index.html");
    expect(index).toMatch(/<!--site:footer-->\s*(<!--[\s\S]*?-->\s*)?<div class="scene" aria-hidden="true">/);
    for (const name of ["pricing", "account", "terms", "privacy", "refunds", "play", "404"]) {
      expect(file(`${name}.html`), name).not.toContain('class="scene"');
    }
    expect(file("partials/footer.html")).not.toContain('class="scene"');
  });

  it("has nothing a keyboard can reach inside it", () => {
    const scene = file("index.html").match(/<div class="scene"[\s\S]*?<\/div>\s*<\/div>\s*<script/)![0];
    expect(scene).not.toMatch(/<(a|button|input|select|textarea)\b|tabindex/);
  });
});
