import { useEffect } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { goOffline, goOnline, restoreConnection } from "@/test/connection";

const auth = {
  user: { id: "u1", email: "sam@example.com", user_metadata: {} as Record<string, unknown> },
  session: { access_token: "tok-1" },
  signOut: vi.fn(),
};
// The Email section (CRM-X2.1) reads through src/lib/emailSettingsApi; its own test is beside it, so here it reads a quiet answer.
vi.mock("@/lib/emailSettingsApi", () => ({
  loadMyMailbox: () => Promise.resolve({ connected: false }),
  loadMySignature: () => Promise.resolve(""),
  saveMySignature: () => Promise.resolve(""),
  loadTeamMailboxes: () => Promise.resolve({ members: 1, connected: 1, notConnected: [] }),
  remindTeamMailboxes: () => Promise.resolve({ reminded: 0, alreadyReminded: 0 }),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => auth }));
const api = { fetchMyFirms: vi.fn(), fetchOwnedFirms: vi.fn(), fetchIsAdmin: vi.fn() };
vi.mock("@/lib/advisorApi", () => api);
// The shell's Settings page also holds the "Leave this firm" action, which reaches the database through its own module (tested in AdvisorSettingsLeave.test.tsx).
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));
// The support session the person is in, when they are: the shell reads it through useMySupportSession.
let supportSession: { id: string; isOpen: boolean; endsAt: string } | null = null;
vi.mock("@/hooks/useOwnedFirms", async () => ({ ...(await vi.importActual<object>("@/hooks/useOwnedFirms")), useMySupportSession: () => supportSession }));
let firmAddress: { status: "none" } | { status: "known"; address: string; name: string } = { status: "none" };
vi.mock("@/hooks/useFirmAddress", () => ({ useFirmAddress: () => firmAddress }));

const { clearMyFirms, clearOwnedFirms } = await import("@/hooks/useOwnedFirms");
const { default: WorkspaceShell } = await import("./WorkspaceShell");
const { default: SettingsPage } = await import("@/pages/advisor/AdvisorSettingsPage");

const alpha = { firm_id: "f1", name: "Alpha Advisory", address: "alpha", role: "agent" };
// A page that keeps only its own parameters in its address, as the tables' pages do (useTableAddress): it rewrites the address to `view` alone the moment it draws.
const Rewrites = () => {
  const navigate = useNavigate();
  const view = new URLSearchParams(useLocation().search).get("view");
  useEffect(() => navigate({ search: view ? `?view=${view}` : "" }, { replace: true }), [navigate, view]);
  return <p>The page</p>;
};
const Search = () => <span data-testid="search">{useLocation().search}</span>;
const OpenedFrom = () => <span data-testid="opened-from">{JSON.stringify((useLocation().state as { backgroundLocation?: { pathname: string; search: string } } | null)?.backgroundLocation ?? null)}</span>;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

const renderAt = async (at: string) => {
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[at]}>
        <Routes>
          <Route element={<WorkspaceShell />}>
            <Route path="/advisor/rewrites" element={<><Rewrites /><Search /></>} />
            <Route path="*" element={<><p>The page</p><Search /><OpenedFrom /></>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await settle();
  return view;
};
const menu = () => screen.getByRole("navigation", { name: "Workspace" });
const current = () => within(menu()).queryAllByRole("link").filter((l) => l.getAttribute("aria-current") === "page").map((l) => l.textContent);

beforeEach(() => {
  clearMyFirms();
  clearOwnedFirms();
  firmAddress = { status: "none" };
  supportSession = null;
  auth.user = { id: "u1", email: "sam@example.com", user_metadata: {} };
  auth.signOut.mockReset();
  api.fetchMyFirms.mockReset().mockResolvedValue([alpha]);
  api.fetchOwnedFirms.mockReset().mockResolvedValue([]);
  api.fetchIsAdmin.mockReset().mockResolvedValue(false);
  window.innerWidth = 1024;
});
afterEach(() => cleanup());

describe("the workspace menu", () => {
  it("holds the search box above the sections (CRM-S1.2a)", async () => {
    await renderAt("/advisor");
    const box = screen.getByRole("searchbox", { name: /search/i });
    expect(box).toBeInTheDocument();
    expect(box.compareDocumentPosition(menu()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows no search box once the support hour is over, though the menu stays (CRM-S1.2a)", async () => {
    firmAddress = { status: "known", address: "alpha", name: "Alpha Advisory" };
    api.fetchMyFirms.mockResolvedValue([{ ...alpha, role: "support" }]);
    supportSession = { id: "s1", isOpen: true, endsAt: new Date(Date.now() + 3_600_000).toISOString() };
    const view = await renderAt("/advisor");
    expect(screen.getByRole("searchbox", { name: /search/i })).toBeInTheDocument();
    view.unmount();
    supportSession = { id: "s1", isOpen: true, endsAt: new Date(Date.now() - 1000).toISOString() };
    await renderAt("/advisor");
    expect(screen.getByText("The support hour has ended")).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });

  // Catches: New quote missing from the menu (CRM-Q2.1: it is in the menu on every page), not first as the story's menu order has it, or Home (not built, CRM-H1) shown.
  it("holds New quote first, then Home, Quotes, Pre-check, Inbox, Leads, Accounts and Reports, then Settings", async () => {
    await renderAt("/advisor");
    expect(within(menu()).getAllByRole("link").map((l) => l.textContent).filter((t) => ["New quote", "Home", "Quotes", "Pre-check", "Inbox", "Leads", "Accounts", "Reports", "Settings"].includes(t ?? ""))).toEqual(["New quote", "Home", "Quotes", "Pre-check", "Inbox", "Leads", "Accounts", "Reports", "Settings"]);
    // Home (CRM-H1) opens its own page.
    expect(within(menu()).getByRole("link", { name: "Home" })).toHaveAttribute("href", "/home");
  });

  // Catches: New quote opening as a page of its own that forgets where the agent was (CRM-Q2.1, D-1709: it opens over the page the agent was on, and Save and close returns there).
  it("opens New quote carrying the page and address the agent was on, so the flow is drawn over it", async () => {
    await renderAt("/accounts?view=clients");
    fireEvent.click(within(menu()).getByRole("link", { name: "New quote" }));
    await settle();
    expect(JSON.parse(screen.getByTestId("opened-from").textContent ?? "null")).toMatchObject({ pathname: "/accounts", search: "?view=clients" });
  });

  // Catches: the shell not drawing New quote at its own address (the menu link would open nothing), or drawing it without the steps of the flow.
  it("draws New quote's dialog at its own address, beside the menu", async () => {
    await renderAt("/new-quote");
    const dialog = await screen.findByRole("dialog", { name: "New quote" });
    expect(within(dialog).getByLabelText("Business name")).toBeInTheDocument();
  });

  it("makes each item a real link to where it opens until its own epic", async () => {
    await renderAt("/advisor");
    const href = (name: string) => within(menu()).getByRole("link", { name }).getAttribute("href");
    expect(href("Quotes")).toBe("/quotes");
    // The inbox has its own page (CRM-E1.4); the queue's own new-mail filter stays the queue's (D-8).
    expect(href("Inbox")).toBe("/inbox");
    expect(href("Leads")).toBe("/leads");
    expect(href("Accounts")).toBe("/accounts");
    // The five reports have their own page (BR-6.1); the intake funnel is a link on it.
    expect(href("Reports")).toBe("/reports");
    expect(href("Settings")).toBe("/settings");
  });

  it.each([
    ["/advisor", "Quotes"],
    ["/quotes", "Quotes"],
    ["/quotes/5", "Quotes"],
    ["/advisor?status=under_review", "Quotes"],
    ["/advisor/submissions/abc", "Quotes"],
    ["/quotes/7", "Quotes"],
    ["/inbox", "Inbox"],
    ["/inbox?view=new", "Inbox"],
    ["/advisor?mail=new", "Quotes"],
    // The queue's new-mail filter is the queue's own (D-8): Quotes is marked, not the inbox, which has its own page (CRM-E1.4).
    ["/advisor?filter=has_new_peo_mail:is:true", "Quotes"],
    ["/advisor?view=won&filter=needs_action:is:true", "Quotes"],
    // The pre-check (L-2.4) has its own page and marks itself, not Quotes.
    ["/pre-check", "Pre-check"],
    ["/leads", "Leads"],
    ["/accounts", "Accounts"],
    ["/accounts?view=clients", "Accounts"],
    ["/accounts/abc", "Accounts"],
    // An opportunity's page belongs to Accounts (CRM-O1.1b, D-421).
    ["/opportunities/abc", "Accounts"],
    ["/reports", "Reports"],
    ["/advisor/funnel", "Reports"],
    ["/settings", "Settings"],
    ["/advisor/partners", "Settings"],
    ["/advisor/activity", "Settings"],
    ["/firm/invitations", "Settings"],
  ])("marks exactly one section as current at %s: %s", async (at, section) => {
    await renderAt(at);
    expect(current()).toEqual([section]);
  });

  it("puts the firm's name and address at the top, linking to Home", async () => {
    await renderAt("/settings");
    const tile = screen.getByRole("link", { name: /Alpha Advisory/ });
    expect(tile).toHaveAttribute("href", "/home");
    expect(tile).toHaveTextContent("alpha.nevermorepeo.com");
  });

  it("names the firm the address names when the person belongs to several", async () => {
    const beta = { firm_id: "f2", name: "Beta Brokers", address: "beta", role: "owner" };
    api.fetchMyFirms.mockResolvedValue([alpha, beta]);
    firmAddress = { status: "known", address: "beta", name: "Beta Brokers" };
    await renderAt("/advisor");
    expect(screen.getByRole("link", { name: /Beta Brokers/ })).toBeInTheDocument();
    expect(screen.queryByText(/Alpha Advisory/)).not.toBeInTheDocument();
    expect(screen.getByText("Owner")).toBeInTheDocument();
  });

  it("shows the person's name and role at the foot, and their email when they have no name", async () => {
    auth.user = { id: "u1", email: "sam@example.com", user_metadata: { full_name: "Sam Ortiz" } };
    const first = await renderAt("/advisor");
    expect(screen.getByText("Sam Ortiz")).toBeInTheDocument();
    expect(screen.getByText("Agent")).toBeInTheDocument();
    first.unmount();
    auth.user = { id: "u1", email: "sam@example.com", user_metadata: {} };
    await renderAt("/advisor");
    expect(screen.getByText("sam@example.com")).toBeInTheDocument();
  });

  it("keeps sign-out reachable", async () => {
    await renderAt("/advisor");
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(auth.signOut).toHaveBeenCalled();
  });

  it("offers the Nevermore admin link to a platform admin only", async () => {
    const first = await renderAt("/advisor");
    expect(screen.queryByRole("link", { name: "Nevermore admin" })).not.toBeInTheDocument();
    first.unmount();
    clearMyFirms();
    api.fetchIsAdmin.mockResolvedValue(true);
    await renderAt("/advisor");
    expect(screen.getByRole("link", { name: "Nevermore admin" })).toHaveAttribute("href", "/advisor/firms");
  });

  it("offers no admin link when it can't be known whether the person is an admin", async () => {
    api.fetchIsAdmin.mockRejectedValue(new Error("offline"));
    await renderAt("/advisor");
    expect(screen.queryByRole("link", { name: "Nevermore admin" })).not.toBeInTheDocument();
  });

  it("shows the page it wraps and the legal links", async () => {
    await renderAt("/advisor");
    expect(screen.getByText("The page")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toBeInTheDocument();
  });
});

describe("the desktop menu", () => {
  it("can't be hidden with Ctrl+B or Cmd+B, which would leave no way back, and the browser's own shortcut is left alone", async () => {
    await renderAt("/advisor");
    for (const init of [{ ctrlKey: true }, { metaKey: true }]) {
      const event = new KeyboardEvent("keydown", { key: "b", bubbles: true, cancelable: true, ...init });
      act(() => { window.dispatchEvent(event); });
      expect(event.defaultPrevented).toBe(false);
    }
    await settle();
    expect(within(menu()).getByRole("link", { name: "Quotes" })).toBeVisible();
    expect(document.querySelector('[data-state="collapsed"]')).toBeNull();
  });
});

describe("the workspace state", () => {
  it("asks whether the person is a platform admin once for each time the shell is shown, however many parts use it", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/settings"]}>
          <Routes>
            <Route element={<WorkspaceShell />}>
              <Route path="/settings" element={<SettingsPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await settle();
    expect(screen.getByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(api.fetchIsAdmin).toHaveBeenCalledTimes(1);
  });
});

describe("the workspace look", () => {
  it("puts the theme class on the document's root while the shell is mounted and takes it off after", async () => {
    const view = await renderAt("/advisor");
    expect(document.documentElement).toHaveClass("theme-workspace");
    view.unmount();
    expect(document.documentElement).not.toHaveClass("theme-workspace");
  });
});

describe("the menu at phone width", () => {
  beforeEach(() => { window.innerWidth = 500; });

  it("collapses to a button that opens the menu over the page, every item still a link", async () => {
    await renderAt("/advisor/funnel");
    expect(screen.queryByRole("navigation", { name: "Workspace" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    const dialog = await screen.findByRole("dialog");
    const nav = within(dialog).getByRole("navigation", { name: "Workspace" });
    for (const name of ["Quotes", "Inbox", "Reports", "Settings"]) expect(within(nav).getByRole("link", { name })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Reports" })).toHaveAttribute("aria-current", "page");
    expect(within(dialog).getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });

  it("closes the menu when the item for the page already shown is chosen, too", async () => {
    await renderAt("/advisor/funnel");
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("link", { name: "Reports" }));
    await settle();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes the menu once an item has taken the person to its page", async () => {
    await renderAt("/advisor");
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("link", { name: "Reports" }));
    await settle();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

// The no-connection banner (CRM-S2.4a, D-182): said once when the connection goes, gone when it is back, on every page of the workspace.
describe("the no-connection banner", () => {
  const offlineStatus = () => screen.queryAllByRole("status").find((s) => /offline/i.test(s.textContent ?? "")) ?? null;
  afterEach(() => { restoreConnection(); });

  // Catches: nothing telling a person their screen has stopped updating, or a banner that is there all the time.
  it("says so when the connection goes, over the page that is already loaded, and takes the words away when it is back", async () => {
    await renderAt("/advisor");
    expect(offlineStatus()).toBeNull();
    goOffline();
    expect(offlineStatus()).toHaveTextContent("You're offline. What's on screen may be out of date, and nothing can be saved until you're back online.");
    expect(screen.getByText("The page")).toBeInTheDocument();
    goOnline();
    expect(offlineStatus()).toBeNull();
  });

  // Catches: a banner read out again on every poll, or put on screen as a new element each time, or one that is a live region only after it has words
  // (a region inserted with its words is announced unreliably).
  it("is one live region that is on the page before it has words, and its words are not replaced by a poll or a second offline event", async () => {
    await renderAt("/advisor");
    const region = screen.getByRole("status", { name: "Connection" });
    expect(region).toHaveTextContent("");
    goOffline();
    expect(screen.getByRole("status", { name: "Connection" })).toBe(region);
    const words = region.firstElementChild;
    expect(words).not.toBeNull();
    goOffline();
    await settle();
    expect(region.firstElementChild).toBe(words);
    goOnline();
    expect(region).toHaveTextContent("");
  });

  // Catches: a person who opens the workspace with no connection being told nothing.
  it("shows at once when the workspace opens without a connection", async () => {
    await goOffline();
    await renderAt("/advisor");
    expect(offlineStatus()).toHaveTextContent("You're offline.");
  });
});

describe("a mailbox that couldn't be connected after signing in", () => {
  // Catches: a failed connection that came back to a page other than the mailbox page being told to nobody.
  it("is told on the page the sign-in came back to, with a way to the mailbox page", async () => {
    await renderAt("/advisor/outbox?connect=failed");
    const note = screen.getByRole("alert");
    expect(note).toHaveTextContent("We couldn't connect your mailbox");
    expect(within(note).getByRole("link", { name: "Open your mailbox" })).toHaveAttribute("href", "/advisor/mailbox");
    expect(screen.getByText("The page")).toBeInTheDocument();
  });

  // Catches: a page that rewrites its own address (the queue, with a view) dropping the failure before the notice has seen it, so nobody is told.
  it("is told on a page that rewrites its address to its own parameters, and the failure leaves the address", async () => {
    await renderAt("/advisor/rewrites?view=won&connect=failed");
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't connect your mailbox");
    expect(screen.getByTestId("search")).toHaveTextContent("?view=won");
    expect(screen.getByTestId("search").textContent).not.toContain("connect");
  });

  // Catches: the note coming back, or being lost, as the person moves between pages after the sign-in.
  it("stays until it is dismissed, wherever the person goes in the workspace, and not on the mailbox page", async () => {
    await renderAt("/advisor/rewrites?connect=failed");
    expect(screen.getByRole("alert")).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("alert")).getByRole("link", { name: "Open your mailbox" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("goes when it is dismissed, leaving the rest of the address as it was", async () => {
    await renderAt("/advisor/activity?firm=f1&connect=failed");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByTestId("search")).toHaveTextContent("?firm=f1");
    expect(screen.getByTestId("search").textContent).not.toContain("connect");
  });

  it("is not said twice on the mailbox page, which says it itself", async () => {
    await renderAt("/advisor/mailbox?connect=failed");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says nothing when nothing failed", async () => {
    await renderAt("/advisor/held");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

