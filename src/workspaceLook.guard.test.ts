import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Nevermore has one grey-and-blue look on every page (D-41, D-2676), held in two files read as text: the colours in src/index.css and
// their names in tailwind.config.ts. What can't read them repeats them.
describe("Nevermore's colours", () => {
  const css = readFileSync("src/index.css", "utf8");
  const BLUE = "#1555E0";

  // Break caught: a page, or a dialog drawn outside it, goes back to another palette.
  it("are one palette, on :root, including the menu's", () => {
    const root = /:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    for (const token of ["--background", "--primary", "--highlight", "--warning", "--sidebar-background", "--sidebar-accent", "--sidebar-ring"]) expect(root, token).toContain(`${token}:`);
    expect(root).toContain("--primary: 221 83% 48%;");
    expect(css.match(/--primary:/g)).toHaveLength(1);
  });

  it("are known to tailwind as the sidebar's colours", () => {
    expect(readFileSync("tailwind.config.ts", "utf8")).toMatch(/sidebar:\s*\{[^}]*--sidebar-background/);
  });

  // Break caught: an email or the site's icon keeps the old red.
  it.each(["supabase/functions/dispatch-outbox/messages.ts", "public/favicon.svg"])("are repeated in %s", (file) => {
    expect(readFileSync(file, "utf8")).toContain(BLUE);
  });

  // Break caught: --secondary is a near-white fill, so words in it can't be read on a white card.
  it("never put words in the grey fill", () => {
    const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"));
    expect(files.filter((f) => /\btext-secondary(?!-)/.test(readFileSync(join("src", f), "utf8")))).toEqual([]);
  });
});
