import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Quotes a broker already has (ADR 0037): chosen files sorted by PEO, each quote checked in the Record the quote form before it is saved, a quote typed in, changed and removed.
// Reading a file is tested in read-quote-document, putting files together in src/data/broughtQuotes.test.ts, and the refusals in supabase/tests/brought_quotes.sql.

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
const api = { readQuoteFile: vi.fn(), saveBroughtQuote: vi.fn(), removeBroughtQuote: vi.fn() };
vi.mock("@/lib/broughtQuotesApi", async () => ({ ...(await vi.importActual<object>("@/lib/broughtQuotesApi")), ...api }));
vi.mock("@/lib/peoCatalog", () => ({ readPeoCatalog: async () => [{ name: "TriNet" }, { name: "Insperity" }] }));

const { BroughtQuotes } = await import("./BroughtQuotes");

const saved = (id: number, peoName: string, over: object = {}) => ({
  id, peoName, fileNames: [], savedBy: null, savedAt: "2026-12-24T00:00:00Z",
  quote: { id, kind: "estimate", receivedOn: null, expiresOn: "2027-02-01", proposedStartOn: null, adminFee: 0, adminFeeBasis: "percent_of_payroll", oneOffFees: null, workersComp: null, unemployment: null, medical: null, note: null, annualPremium: null, experienceMod: null, minimumPremium: null, ...over },
});
const show = (props: Record<string, unknown> = {}) => {
  const onSaved = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BroughtQuotes firmId="f1" opportunityId="o1" line="peo" brought={{ canChange: true, quotes: [] }} error={null} onRetry={vi.fn()} canAdd onSaved={onSaved} {...(props as object)} />
    </QueryClientProvider>,
  );
  return onSaved;
};
const pdf = (name: string) => new File(["%PDF"], name);
const reads = (peoNamed: string | null, draft: object, over: object = {}) => ({ status: "proposed", peoNamed, proposal: { draft, sources: {} }, ...over });
const fee = (adminFee: number) => ({ kind: "estimate", adminFee, adminFeeBasis: "per_employee_per_month" });

beforeEach(() => { for (const f of Object.values(api)) f.mockReset().mockResolvedValue(undefined); });
afterEach(cleanup);

describe("BroughtQuotes: files", () => {
  // Catches: files of two PEOs in one quote, one PEO's files as two quotes, or a file that is no quote dropped without a word.
  it("sorts the files by PEO, says which were left out, and saves a quote only once it was checked", async () => {
    api.readQuoteFile.mockImplementation(async (_f: string, _o: string, file: File) =>
      file.name === "census.csv" ? reads(null, {}, { status: "not_a_quote" })
        : file.name === "rates.pdf" ? reads("TriNet", { medical: [{ plan: "Gold", tier: "family", monthly: 1500 }] })
        : file.name === "trinet.pdf" ? reads("TriNet HR III, Inc.", fee(95)) : reads("Insperity", fee(110)));
    const onSaved = show();
    await screen.findByText(/No intake is needed/);
    await waitFor(() => expect(document.querySelectorAll("#brought-listed option")).toHaveLength(2));
    await userEvent.upload(screen.getByLabelText("Quote files"), [pdf("trinet.pdf"), pdf("insperity.pdf"), pdf("rates.pdf"), pdf("census.csv")]);
    const trinet = await screen.findByRole("region", { name: "TriNet's quote" });
    await waitFor(() => expect(trinet).toHaveTextContent("3 figures read from 2 files"));
    expect(screen.getByRole("region", { name: "Insperity's quote" })).toHaveTextContent("from 1 file");
    expect(screen.getByText("Left out: census.csv: it doesn't look like a quote")).toBeInTheDocument();
    expect(api.saveBroughtQuote).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Check and save TriNet's quote" }));
    const form = screen.getByRole("form", { name: "Record the quote from TriNet" });
    expect(within(form).getByLabelText("Admin fee")).toHaveValue(95);
    expect(within(form).queryByLabelText("Quote document")).toBeNull();
    await userEvent.click(within(form).getByRole("button", { name: "Save the quote" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.saveBroughtQuote).toHaveBeenCalledWith("f1", "o1", "TriNet", expect.objectContaining({ adminFee: 95, medical: [{ plan: "Gold", tier: "family", monthly: 1500 }] }), ["trinet.pdf", "rates.pdf"]);
    expect(screen.queryByRole("region", { name: "TriNet's quote" })).toBeNull();
    expect(screen.getByRole("region", { name: "Insperity's quote" })).toBeInTheDocument();
  });

  // Catches: a form opened on a PEO's first file and saved without the figures of its second, read meanwhile and then dropped as used.
  it("opens no quote to check while a file is still being read", async () => {
    let finish = (_: unknown) => {};
    api.readQuoteFile.mockImplementation((_f: string, _o: string, file: File) => (file.name === "rates.pdf" ? new Promise((resolve) => { finish = resolve; }) : Promise.resolve(reads("TriNet", fee(95)))));
    show();
    await userEvent.upload(screen.getByLabelText("Quote files"), [pdf("trinet.pdf"), pdf("rates.pdf")]);
    const trinet = await screen.findByRole("region", { name: "TriNet's quote" });
    expect(screen.queryByRole("button", { name: /Check and save/ })).toBeNull();
    expect(trinet).toHaveTextContent("once every file is read");
    finish(reads("TriNet", { medical: [{ plan: "Gold", tier: "family", monthly: 1500 }] }));
    await userEvent.click(await screen.findByRole("button", { name: "Check and save TriNet's quote" }));
    await userEvent.click(screen.getByRole("button", { name: "Save the quote" }));
    await waitFor(() => expect(api.saveBroughtQuote).toHaveBeenCalledWith("f1", "o1", "TriNet", expect.objectContaining({ adminFee: 95, medical: [{ plan: "Gold", tier: "family", monthly: 1500 }] }), ["trinet.pdf", "rates.pdf"]));
  });

  // Catches: a file with no PEO on it saved under nobody, or read again (and paid for again) when the broker names it.
  it("asks who a file is from when it doesn't say, and regroups without reading again", async () => {
    api.readQuoteFile.mockResolvedValue(reads(null, fee(95)));
    show();
    await userEvent.upload(screen.getByLabelText("Quote files"), [pdf("quote.pdf")]);
    expect(await screen.findByText("Say who each file is from to go on.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Check and save/ })).toBeNull();
    await userEvent.type(screen.getByLabelText("Who quote.pdf is from"), "Harbor PEO");
    expect(screen.getByRole("button", { name: "Check and save Harbor PEO's quote" })).toBeInTheDocument();
    expect(api.readQuoteFile).toHaveBeenCalledTimes(1);
  });

  // Catches: one refusal stopping the rest.
  it("says a refusal beside its own file and keeps the others", async () => {
    const { Refusal } = await import("@/lib/refusal");
    api.readQuoteFile.mockImplementation(async (_f: string, _o: string, file: File) => { if (file.name === "a.pdf") throw new Refusal("failed", "Today's document reading is used up."); return reads("Insperity", fee(110)); });
    show();
    await userEvent.upload(screen.getByLabelText("Quote files"), [pdf("a.pdf"), pdf("b.pdf")]);
    expect(await screen.findByText("Left out: a.pdf: Today's document reading is used up.")).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Insperity's quote" })).toBeInTheDocument();
  });
});

describe("BroughtQuotes: by hand", () => {
  it("types one in for a named PEO, and says when it replaces one already here", async () => {
    show({ brought: { canChange: true, quotes: [saved(4, "TriNet")] } });
    await userEvent.click(screen.getByRole("button", { name: "Type a quote in" }));
    await userEvent.type(screen.getByLabelText("Which PEO is it from?"), "trinet");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByText("Saving this replaces the quote from TriNet already here.")).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Estimate or firm offer"), "firm_offer");
    await userEvent.click(screen.getByRole("button", { name: "Save the quote" }));
    await waitFor(() => expect(api.saveBroughtQuote).toHaveBeenCalledWith("f1", "o1", "trinet", expect.objectContaining({ kind: "firm_offer", adminFee: null }), []));
  });

  // Catches: a change that drops the dates or the waived fee (0) of the quote it starts from.
  it("changes one starting from all it holds, and removes one only when asked twice", async () => {
    const onSaved = show({ brought: { canChange: true, quotes: [saved(4, "TriNet")] } });
    await userEvent.click(screen.getByRole("button", { name: "Change TriNet's quote" }));
    expect(screen.getByLabelText("Admin fee")).toHaveValue(0);
    expect(screen.getByLabelText("Expires on")).toHaveValue("2027-02-01");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(screen.getByRole("button", { name: "Remove TriNet's quote…" }));
    expect(api.removeBroughtQuote).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Remove TriNet's quote" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.removeBroughtQuote).toHaveBeenCalledWith("f1", "o1", 4);
  });

  // Catches: the PEO reader offered for a carrier's quote (it doesn't know one), or a control the database would refuse.
  it("offers no files on a workers' comp search, and nothing to change where the database takes nothing", () => {
    show({ line: "workers_comp" });
    expect(screen.queryByRole("button", { name: "Add quote files" })).toBeNull();
    expect(screen.getByRole("button", { name: "Type a quote in" })).toBeInTheDocument();
    cleanup();
    show({ brought: { canChange: false, quotes: [saved(4, "TriNet")] } });
    expect(screen.queryByRole("button")).toBeNull();
  });
});
