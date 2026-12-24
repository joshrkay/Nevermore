import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { parsePeoCatalog } from "@/data/peoProfiles";
import type { Workspace } from "@/components/workspace/workspaceContext";

// The pre-check page (L-2.4), with the PEOs' rules and the firm's contracts faked at the modules that read them.
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { email: "gus@example.com" }, signOut: vi.fn() }) }));
const readPeoCatalog = vi.fn();
vi.mock("@/lib/peoCatalog", () => ({ readPeoCatalog: () => readPeoCatalog() }));
const loadFirmMarketContracts = vi.fn();
vi.mock("@/lib/marketApi", () => ({ loadFirmMarketContracts: (...a: unknown[]) => loadFirmMarketContracts(...a) }));

const { WorkspaceContext } = await import("@/components/workspace/workspaceContext");
const { default: PreCheckPage } = await import("./PreCheckPage");

const guide = { kind: "document", name: "Broker guide", checked_on: "2026-11-02" };
const catalog = parsePeoCatalog([
  { id: 1, name: "Alpha PEO", profile: { version: 1, min_headcount: 10, sources: { min_headcount: guide } } },
  { id: 2, name: "Harbor PEO", profile: { version: 1, min_headcount: 50, excluded_class_codes: ["5551"], sources: { min_headcount: guide, excluded_class_codes: guide } } },
  { id: 3, name: "New PEO", profile: null },
]);
const State = () => <pre data-testid="state">{JSON.stringify(useLocation().state)}</pre>;
const show = (over: Partial<Workspace> = {}) => render(
  <MemoryRouter initialEntries={["/pre-check"]}>
    <WorkspaceContext.Provider value={{ firm: { id: "f1", name: "Acme", address: "acme" }, role: "Agent", isOwner: false, isSupport: false, supportEndsAt: null, supportSessionId: null, isPlatformAdmin: false, person: "Gus", ...over }}>
      <Routes><Route path="/pre-check" element={<PreCheckPage />} /><Route path="/new-quote" element={<State />} /></Routes>
    </WorkspaceContext.Provider>
  </MemoryRouter>,
);
const said = (peoId: number, contracted: boolean) => ({ peoId, peoName: "", contracted, partnerCode: null, referralTool: null });

beforeEach(() => {
  readPeoCatalog.mockReset().mockResolvedValue(catalog);
  loadFirmMarketContracts.mockReset().mockResolvedValue({ canChange: false, contracts: [said(2, true)] });
});

describe("the pre-check", () => {
  // Catches: a PEO that fits lifted above a contracted one that doesn't (a ranking), or a rule checked against a census that isn't there.
  it("lists the firm's PEOs first and checks each as the answers are typed, ranking nothing", async () => {
    const user = userEvent.setup();
    show();
    const mine = await screen.findByRole("region", { name: "PEOs your firm has a contract with" });
    expect(screen.getByText("Enter anything you know about the business to see each PEO's checks.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Employees"), "20");
    await user.type(screen.getByLabelText("Workers' comp class codes"), "5551");
    const harbor = within(mine).getByRole("article", { name: "Harbor PEO" });
    expect(harbor).toHaveTextContent("Harbor PEO takes groups of 50 or more employees; this employer has 20.");
    expect(harbor).toHaveTextContent("Harbor PEO excludes class code 5551, which this employer has.");
    expect(harbor).not.toHaveTextContent("census");
    expect(screen.getAllByRole("article").map((a) => a.querySelector("h3")?.textContent)).toEqual(["Harbor PEO", "Alpha PEO", "New PEO"]);
  });

  // Catches: a PEO nobody has checked shown as fitting or not.
  it("says a PEO with no published profile has nothing to check against", async () => {
    show();
    expect(await screen.findByRole("article", { name: "New PEO" })).toHaveTextContent("New PEO's rules aren't checked yet, so there is nothing to check against.");
  });

  // Catches: the page read as a PEO's answer (the story's own line: it never says a PEO will quote).
  it("says it is a check against published rules and that nothing is saved", async () => {
    show();
    expect(await screen.findByText(/only the PEO decides whether it will quote. Nothing you type here is saved/)).toBeInTheDocument();
  });

  it("takes the answers into New quote, over this page", async () => {
    const user = userEvent.setup();
    show();
    await user.type(await screen.findByLabelText("Employees"), "45");
    await user.selectOptions(screen.getByLabelText("States it operates in"), "CA");
    await user.type(screen.getByLabelText("Industry"), "722511");
    await user.click(await screen.findByRole("button", { name: /722511/ }));
    await user.click(screen.getByRole("button", { name: "Start a quote" }));
    expect(JSON.parse(screen.getByTestId("state").textContent ?? "null")).toMatchObject({ backgroundLocation: { pathname: "/pre-check" }, preCheck: { employees: "45", states: ["CA"], naicsCode: "722511" } });
  });

  // Catches: one failed read of the contracts taking the whole check away, or passing as a firm with none.
  it("still checks when the contracts can't be read, and says so", async () => {
    loadFirmMarketContracts.mockRejectedValue(new Error("down"));
    show();
    expect(await screen.findByText(/We couldn't load which PEOs your firm has a contract with/)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Listed PEOs" })).toBeInTheDocument();
  });

  // Catches: a support session reading the firm's contracts, or offered a quote it would be refused (ADR 0024).
  it("reads no contracts and offers no quote on a support session", async () => {
    show({ isSupport: true, role: "Nevermore support" });
    expect(await screen.findByRole("region", { name: "Listed PEOs" })).toBeInTheDocument();
    expect(loadFirmMarketContracts).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Start a quote" })).toBeNull();
  });
});
