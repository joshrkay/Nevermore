import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a), functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));
const { broughtColumns, getBroughtQuotes, offerOf, readQuoteFile, saveBroughtQuote } = await import("./broughtQuotesApi");

const row = {
  id: 3, peo_name: "TriNet", kind: "estimate", received_on: null, expires_on: "2027-02-01", proposed_start_on: null, admin_fee: 0, admin_fee_basis: "percent_of_payroll", one_off_fees: null,
  workers_comp: [{ state: "OR", class_code: "8832", rate: 0.5 }], unemployment: null, medical: null, annual_premium: null, experience_mod: null, minimum_premium: null, note: null,
  file_names: ["trinet.pdf"], saved_by: "Dana Reyes", saved_at: "2026-12-24T10:00:00Z",
};
beforeEach(() => { rpc.mockReset(); invoke.mockReset(); });

describe("broughtQuotesApi", () => {
  // Catches: an area left out read as 0 or [], a waived fee lost, or a column that could be taken for a quote request's.
  it("reads the quotes as columns with no quote request, and gives the form back what each holds", async () => {
    rpc.mockResolvedValue({ data: { can_change: true, quotes: [row] }, error: null });
    const { canChange, quotes } = await getBroughtQuotes("f1", "o1");
    expect(canChange).toBe(true);
    expect(broughtColumns(quotes)[0]).toMatchObject({ quoteRequestId: null, broughtId: 3, peoName: "TriNet", quote: { adminFee: 0, medical: null, workersComp: [{ state: "OR", classCode: "8832", rate: 0.5 }] } });
    expect(offerOf(quotes[0].quote)).toMatchObject({ kind: "estimate", adminFee: 0, expiresOn: "2027-02-01", medical: null, workersComp: row.workers_comp });
  });

  // Catches: a bundled fee read back as a plain one, or an argument named to a database that has none (ADR 0038).
  it("keeps what the fee includes and what the medical rates are, and names neither when the quote doesn't say", async () => {
    rpc.mockResolvedValue({ data: { can_change: true, quotes: [{ ...row, fee_includes: ["medical"], medical_rates_are: "employee_share" }] }, error: null });
    const { quotes } = await getBroughtQuotes("f1", "o1");
    const offer = { ...offerOf(quotes[0].quote), kind: "estimate" as const };
    expect(offer).toMatchObject({ feeIncludes: ["medical"], medicalRatesAre: "employee_share" });
    rpc.mockResolvedValue({ data: 3, error: null });
    await saveBroughtQuote("f1", "o1", "TriNet", offer);
    expect(rpc.mock.lastCall![1]).toMatchObject({ p_fee_includes: ["medical"], p_medical_rates_are: "employee_share" });
    await saveBroughtQuote("f1", "o1", "TriNet", { kind: "estimate" });
    expect(Object.keys(rpc.mock.lastCall![1])).not.toEqual(expect.arrayContaining(["p_fee_includes"]));
  });

  it("refuses in the database's words, and in its own when the answer is no answer", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "22023", message: "Name who the quote is from, in up to 80 characters" } });
    await expect(saveBroughtQuote("f1", "o1", "", { kind: "estimate" })).rejects.toThrow("Name who the quote is from, in up to 80 characters");
    rpc.mockResolvedValue({ data: { nope: 1 }, error: null });
    await expect(getBroughtQuotes("f1", "o1")).rejects.toThrow("Couldn't load these quotes. Try again.");
  });

  it("sends a file with the opportunity it is for, and says the function's own refusal", async () => {
    invoke.mockResolvedValue({ data: { status: "proposed", proposal: { draft: { adminFee: 5 }, sources: {} }, about: { is_quote: true, peo_name: "TriNet" } }, error: null });
    expect(await readQuoteFile("f1", "o1", new File(["x"], "q.pdf"))).toEqual({ status: "proposed", proposal: { draft: { adminFee: 5 }, sources: {} }, peoNamed: "TriNet" });
    const form = invoke.mock.calls[0][1].body as FormData;
    expect([invoke.mock.calls[0][0], form.get("firm_id"), form.get("opportunity_id"), (form.get("file") as File).name]).toEqual(["read-quote-document", "f1", "o1", "q.pdf"]);
    invoke.mockResolvedValue({ data: null, error: { context: new Response(JSON.stringify({ error: "The file is over 10 MB." }), { status: 413 }) } });
    await expect(readQuoteFile("f1", "o1", new File(["x"], "q.pdf"))).rejects.toThrow("The file is over 10 MB.");
  });
});
