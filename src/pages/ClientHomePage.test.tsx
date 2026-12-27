import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The client portal (D-2673, D-2674) over a faked database: what an employer is told to do next, for each place an intake can be, and that nothing of another person's is asked for.

const auth = vi.hoisted(() => ({ user: { id: "u1", email: "ada@example.com" } as { id: string; email: string } | null, loading: false, isAnonymous: false, signOut: vi.fn() }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => auth }));
const db = vi.hoisted(() => ({ rows: [] as unknown[], error: null as unknown, asked: [] as unknown[][], rpc: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => {
  const query = {
    select: () => query,
    eq: (...a: unknown[]) => { db.asked.push(["eq", ...a]); return query; },
    in: () => query,
    order: () => Promise.resolve({ data: db.rows, error: db.error }),
    maybeSingle: () => Promise.resolve({ data: { line: "peo" }, error: null }),
  };
  return { supabase: { from: () => query, rpc: (name: string) => Promise.resolve({ data: db.rpc[name] ?? null, error: null }) } };
});

const { default: ClientHomePage } = await import("./ClientHomePage");

const signed = { signer_name: "Ada Quill", signer_title: "Owner", signed_at: "2026-12-01T10:00:00Z", certified_at: "2026-12-01T10:00:00Z", file_id: "EAA-2026-0001" };
const row = (over: Record<string, unknown> = {}) => ({ id: "i1", file_id: null, status: "in_progress", chamber_data: { company_name: "Quillfeather Press" }, field_provenance: {}, submission: null, ...over });
const peo = (state: string) => ({ peo: "PEO A", state, signed_at: null, wording_version: null });
const Login = () => <p>Sign in, then back to {(useLocation().state as { from: { pathname: string } }).from.pathname}</p>;
const open = () => render(
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter initialEntries={["/client"]}>
      <Routes><Route path="/client" element={<ClientHomePage />} /><Route path="/login" element={<Login />} /></Routes>
    </MemoryRouter>
  </QueryClientProvider>,
);
const card = (name = "Quillfeather Press") => screen.findByRole("region", { name });

beforeEach(() => {
  auth.user = { id: "u1", email: "ada@example.com" };
  auth.isAnonymous = false;
  db.rows = [];
  db.error = null;
  db.asked = [];
  db.rpc = { my_intake_firms: [], peo_authorization_states: [peo("not_asked")] };
});

describe("ClientHomePage", () => {
  // Break caught: a returning client who is signed out gets a new guest session and an empty portal, instead of being asked to sign in.
  it("sends a signed-out visitor to sign in, and back here", () => {
    auth.user = null;
    open();
    expect(screen.getByText("Sign in, then back to /client")).toBeInTheDocument();
  });

  // Break caught: a member of a firm, whom row security also lets read the firm's intakes, sees other people's as their own.
  it("asks only for the person's own intakes", async () => {
    open();
    await screen.findByRole("heading", { name: "You have no intake yet" });
    expect(db.asked).toContainEqual(["eq", "user_id", "u1"]);
    expect(screen.getByRole("link", { name: "Start your intake" })).toHaveAttribute("href", "/start");
  });

  it("says what is still needed, who the client works with, and leads back into that intake", async () => {
    db.rows = [row()];
    db.rpc.my_intake_firms = [{ session_id: "i1", firm_name: "Acme Benefits", company: "Quillfeather Press", invited_by_name: "Dana Reyes", invited_at: null }];
    open();
    const c = await card();
    expect(within(c).getByText("You're working on this with Dana Reyes of Acme Benefits.")).toBeInTheDocument();
    expect(within(c).getByText("Still needed: States of operation, Pay frequency")).toBeInTheDocument();
    expect(within(c).getByRole("link", { name: "Continue your intake" })).toHaveAttribute("href", "/start?session=i1");
    expect(within(c).getByText("Answer the questions")).toHaveAttribute("aria-current", "step");
    // Nothing of a signed packet before there is one.
    expect(within(c).queryByRole("link", { name: "View your packet" })).not.toBeInTheDocument();
  });

  it("asks a client who has signed to choose who gets the packet, with the choice there", async () => {
    db.rows = [row({ status: "submitted", submission: signed, file_id: "EAA-2026-0001" })];
    db.rpc.prospect_submission_status = "under_review";
    open();
    const c = await card();
    expect(within(c).getByText(/^Choose below who may receive your packet/)).toBeInTheDocument();
    expect(await within(c).findByRole("checkbox", { name: "PEO A" })).not.toBeChecked();
    expect(await within(c).findByText("An advisor is reviewing your submission.")).toBeInTheDocument();
    expect(within(c).getByRole("link", { name: "View your packet" })).toHaveAttribute("href", "/manuscript/EAA-2026-0001");
  });

  // Break caught: a client who has done everything is told to do something, or quotes are claimed while the switch is off (my_quotes answers null).
  it("asks nothing of a client who has signed and chosen, and shows no quotes while they are off", async () => {
    db.rows = [row({ status: "submitted", submission: signed })];
    db.rpc.peo_authorization_states = [peo("authorized")];
    open();
    const c = await card();
    expect(await within(c).findByRole("checkbox", { name: "PEO A" })).toBeChecked();
    expect(within(c).queryByText(/^Choose below/)).not.toBeInTheDocument();
    expect(within(c).queryByText("Your quotes")).not.toBeInTheDocument();
    for (const step of within(within(c).getByRole("list", { name: "Progress" })).getAllByRole("listitem")) expect(step).toHaveTextContent("(done)");
  });

  it("puts the advisor's question first, in their words", async () => {
    db.rows = [row({ status: "submitted", submission: signed })];
    db.rpc.prospect_information_request = { message: "Please add the 2024 loss run.", fields: [], requested_at: "2026-12-05T10:00:00Z" };
    open();
    const c = await card();
    expect(within(c).getByText("Please add the 2024 loss run.")).toBeInTheDocument();
    expect(within(c).getByRole("link", { name: "Answer in your intake" })).toHaveAttribute("href", "/start?session=i1");
  });

  // Break caught: a withdrawn certification still offers its packet and its PEO choices as current.
  it("asks for the signature again when the answers changed after signing", async () => {
    db.rows = [row({ submission: signed })];
    open();
    const c = await card();
    expect(within(c).getByRole("link", { name: "Review and sign again" })).toBeInTheDocument();
    expect(within(c).queryByRole("link", { name: "View your packet" })).not.toBeInTheDocument();
  });

  it("says an expired intake can't be opened, and offers a new one", async () => {
    db.rows = [row({ status: "expired", chamber_data: {} })];
    open();
    expect(within(await card("Your company")).getByText(/expired before it was signed/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start your intake" })).toBeInTheDocument();
  });

  it("says a load that failed, with a way to try again, and never that there is no intake", async () => {
    db.error = { message: "down" };
    open();
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't load your intakes.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.queryByText("You have no intake yet")).not.toBeInTheDocument();
  });
});
