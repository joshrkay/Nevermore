import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// F-0.3: docs/ROUTE_ACCESS.md says who can open each route in src/App.tsx and which guards stand in front of it. These tests
// hold the doc to the route table, so a route added, removed or put behind another guard fails here until the doc says so.

const app = readFileSync("src/App.tsx", "utf8");
const doc = readFileSync("docs/ROUTE_ACCESS.md", "utf8");
const addressGate = readFileSync("src/components/FirmAddressGate.tsx", "utf8");

// The route guards. Gates that aren't about who may open a page (IntakeConsentGate's agreement, AuthRedirectGate's email
// links, FirmAddressGate around every route) are described in the doc but not counted here.
const GUARDS = ["RequireAuth", "RequireFirm", "RequirePlatformAdmin"];
const WORKSPACE_LAYOUT = "<Route element={<RequireFirm><WorkspaceShell /></RequireFirm>}>";

/** The guard a JSX tag names, with RequireFirm's owner mode, which lets in fewer people. */
const guardName = (name: string, attrs: string) => (name === "RequireFirm" && /\bas="owner"/.test(attrs) ? 'RequireFirm as="owner"' : name);

/** Each route in App.tsx with the guards in front of it, outermost first: the workspace layout's RequireFirm, then the route's own. */
function appRoutes(): Map<string, string[]> {
  const layoutStart = app.indexOf(WORKSPACE_LAYOUT);
  // The layout's children are self-closing, so the first closing tag after it is its own.
  const layoutEnd = app.indexOf("</Route>", layoutStart);
  const routes = new Map<string, string[]>();
  for (const match of app.matchAll(/<Route\s+path="([^"]+)"\s+element=\{(.*)\}\s*\/>/g)) {
    const [, path, element] = match;
    const inWorkspace = layoutStart !== -1 && match.index > layoutStart && match.index < layoutEnd;
    const own = [...element.matchAll(/<(\w+)([^>]*)>/g)].filter(([, name]) => GUARDS.includes(name)).map(([, name, attrs]) => guardName(name, attrs));
    routes.set(path, [...(inWorkspace ? ["RequireFirm"] : []), ...own]);
  }
  return routes;
}

/** The doc's route table: each row's route and the guards its Guard column names. */
function docRoutes(): { path: string; guards: string[] }[] {
  return doc
    .split("\n")
    .filter((line) => /^\|\s*`(\/|\*)/.test(line))
    .map((line) => {
      const cells = line.split("|").slice(1, -1).map((c) => c.trim());
      const path = /`([^`]+)`/.exec(cells[0])![1];
      const guards = [...(cells[2] ?? "").matchAll(/`([^`]+)`/g)].map(([, g]) => g).filter((g) => GUARDS.some((name) => g.startsWith(name)));
      return { path, guards };
    });
}

/** A string array constant of FirmAddressGate.tsx, read from its source (the gate keeps its lists private). */
const addressGateList = (name: string) =>
  [...(new RegExp(`const ${name}: readonly string\\[\\] = \\[([^\\]]*)\\]`).exec(addressGate)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map(([, p]) => p);

describe("docs/ROUTE_ACCESS.md", () => {
  const routes = appRoutes();

  it("reads every route of src/App.tsx (each on one line), and the workspace's layout route", () => {
    // A route split over several lines would be missed by the reader above: keep each on one line, or teach it.
    expect(routes.size).toBe([...app.matchAll(/<Route\s+path="/g)].length);
    expect(routes.size).toBeGreaterThan(40);
    expect(app.indexOf(WORKSPACE_LAYOUT), "the workspace's layout route changed: update WORKSPACE_LAYOUT").not.toBe(-1);
  });

  it("documents every route in src/App.tsx, once, and no route the app doesn't have", () => {
    const documented = docRoutes().map((r) => r.path);
    expect(new Set(documented).size, "a route is documented twice").toBe(documented.length);
    expect([...documented].sort()).toEqual([...routes.keys()].sort());
  });

  it("names the guards src/App.tsx puts in front of each route", () => {
    for (const { path, guards } of docRoutes()) {
      expect(guards, `${path}: the Guard column`).toEqual(routes.get(path));
    }
  });

  it("lists the pages a firm's address opens to someone who isn't its member", () => {
    const section = doc.slice(doc.indexOf("## At a firm's address"));
    expect(section.length, "the doc has no \"At a firm's address\" section").toBeLessThan(doc.length);
    const open = [...addressGateList("EMPLOYER_PAGES"), ...addressGateList("EMPLOYER_PAGE_PREFIXES")];
    expect(open.length).toBeGreaterThan(0);
    for (const path of open) expect(section, path).toContain(`\`${path}`);
  });
});
