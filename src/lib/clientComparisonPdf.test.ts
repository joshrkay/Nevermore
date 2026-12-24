import { describe, expect, it } from "vitest";
import { inflatedPdf, blobBytes, pdfText } from "@/test/blob";
import type { ComparisonBasis } from "@/lib/annualTotal";
import type { ComparedQuote, ComparisonNote, QuoteComparison } from "@/lib/quoteComparisonApi";
import { buildClientComparisonPdf, clientComparisonFilename, type ClientComparisonInput } from "./clientComparisonPdf";

const ON = new Date(2026, 11, 24);
const quote = (over: Partial<ComparedQuote> = {}): ComparedQuote => ({
  id: 1, kind: "firm_offer", receivedOn: "2026-12-10", expiresOn: "2027-01-20", proposedStartOn: "2027-02-01", adminFee: 100, adminFeeBasis: "per_employee_per_month",
  oneOffFees: null, workersComp: null, unemployment: null, medical: null, note: "Rep hinted they would drop to $80", annualPremium: null, experienceMod: null, minimumPremium: null, ...over,
});
const note = (over: Partial<ComparisonNote>): ComparisonNote => ({ id: 1, quoteRequestId: null, area: null, visibility: "client", body: "", author: "Ada Broker", createdAt: "2026-12-20T10:00:00Z", ...over });
const basis: ComparisonBasis = {
  certifiedAt: "2026-12-01T10:00:00Z", employees: 10, contractors: 0, payroll: 500000, withoutSalary: 0, byClass: [],
  tiers: { EE: 10, "EE+SP": 0, "EE+CH": 0, FAM: 0, WAIVE: 0, unknown: 0 }, current: { carrier: null, medicalPlans: [], wcCarrier: null, wcAnnualPremium: null },
};
const comparison = (over: Partial<QuoteComparison> = {}): QuoteComparison => ({
  line: "peo", canAdd: true, basis,
  columns: [
    { quoteRequestId: 1, peoName: "Alder PEO", status: "quoted", quote: quote() },
    { quoteRequestId: 2, peoName: "Birch PEO", status: "quoted", quote: quote({ id: 2, kind: "estimate", adminFee: 50 }) },
    { quoteRequestId: 3, peoName: "Cedar PEO", status: "sent", quote: null },
  ],
  notes: [], ...over,
});
const make = (over: Partial<ClientComparisonInput> = {}) =>
  buildClientComparisonPdf({ comparison: comparison(), chosen: [1, 2], firmName: "Acme Brokers", logo: null, employer: "Reyes Bakery", ...over }, { generatedOn: ON, compress: false });
const text = async (over: Partial<ClientComparisonInput> = {}) => pdfText(make(over).blob);

describe("what the client's copy holds", () => {
  it("names the firm, the employer and each chosen quote, with its kind and a total worked out from the certified intake", async () => {
    const t = await text();
    for (const words of ["Acme Brokers", "Quote comparison for Reyes Bakery", "Prepared December 24, 2026", "Alder PEO", "Birch PEO", "Firm offer", "Estimate", "$12,000.00", "$6,000.00", "Not quoted"]) expect(t).toContain(words);
  });

  // Catches: the broker's private words, or a PEO they left out, handed to the client.
  it("never holds an internal note, a note's author, the quote's own note, or anything about a PEO left out", async () => {
    const t = await text({
      chosen: [1],
      comparison: comparison({ notes: [
        note({ id: 1, body: "Whole picture for you" }), note({ id: 2, body: "SECRET margin", visibility: "internal" }),
        note({ id: 3, body: "About Alder", quoteRequestId: 1, area: "admin_fee" }), note({ id: 4, body: "About Birch", quoteRequestId: 2 }),
      ] }),
    });
    expect(t).toContain("Whole picture for you");
    expect(t).toContain("About Alder");
    for (const words of ["SECRET", "Ada Broker", "Rep hinted", "Birch", "Cedar"]) expect(t).not.toContain(words);
  });

  // Catches: a quote that says little reading as the cheapest because its total is low.
  it("says which areas a total leaves out, the ones the quote does not give among them", async () => {
    const t = await text({ chosen: [1] });
    expect(t).toContain("The total leaves out");
    for (const words of ["One-off fees", "Workers' comp", "Unemployment tax", "Medical"]) expect(t.split(words).length).toBeGreaterThan(2);
  });

  // Catches: the client told a bundled fee leaves out what it holds, or a total that differs from the broker's screen because the bundled quote was not picked (ADR 0038).
  it("says what a bundled fee holds, and gives the totals the broker's screen has", async () => {
    const columns = comparison().columns.map((c) => (c.quoteRequestId === 1 ? { ...c, quote: quote({ adminFee: 20, adminFeeBasis: "percent_of_payroll", feeIncludes: ["payroll_taxes", "workers_comp"] }) } : c));
    const both = await text({ comparison: comparison({ columns }) });
    expect(both).toContain("In the fee: Employer payroll");
    expect(both).toContain("In the administrative fee");
    // Birch: 50 × 10 × 12, then 7.65% of 500,000 and 10 × 42.
    expect(both).toContain("$44,670.00");
    expect(await text({ chosen: [2], comparison: comparison({ columns }) })).toContain("$44,670.00");
  });

  it("marks an expired quote, and gives no total before the intake is certified", async () => {
    const t = await text({ chosen: [1], comparison: comparison({ basis: null, columns: [{ quoteRequestId: 1, peoName: "Alder PEO", status: "quoted", quote: quote({ expiresOn: "2026-12-23" }) }] }) });
    expect(t).toContain("Expired Dec 23, 2026");
    expect(t).toContain("Not worked out");
    expect(t).not.toContain("$12,000.00");
  });

  // Catches: a PEO that has since declined reading to the client as a firm offer that still stands.
  it.each([["declined", "Declined"], ["closed", "Closed"]])("says a %s PEO's quote no longer stands", async (status, words) => {
    const t = await text({ chosen: [1], comparison: comparison({ columns: [{ quoteRequestId: 1, peoName: "Alder PEO", status, quote: quote() }] }) });
    expect(t).toContain("Firm offer");
    expect(t).toContain(words);
  });

  it("says its wording is a draft", async () => {
    expect(await text()).toContain("Draft wording, not yet reviewed by counsel");
  });

  // Catches: a note about the whole comparison headed with the name of a quote that has no quote request.
  it("takes a quote the broker already had, and leaves a note about the whole comparison without a PEO's name", async () => {
    const brought = { quoteRequestId: null, broughtId: 7, peoName: "Dogwood PEO", status: "quoted", quote: quote() };
    const columns = [...comparison().columns, brought];
    const names = async (notes: ComparisonNote[]) => (await text({ chosen: ["brought-7"], comparison: comparison({ columns, notes }) })).split("Dogwood PEO").length;
    const t = await text({ chosen: ["brought-7"], comparison: comparison({ columns, notes: [note({ body: "Call us with questions" })] }) });
    expect(t).toContain("Dogwood PEO");
    expect(t).toContain("Call us with questions");
    expect(t).not.toContain("Alder PEO");
    expect(await names([note({ body: "Call us with questions" })])).toBe(await names([]));
  });

  it("refuses to make one with no quote in it", () => {
    expect(() => make({ chosen: [3] })).toThrow("Choose at least one quote.");
  });
});

describe("how it is laid out", () => {
  // Catches: a long quote cut off at the foot of the page.
  it("carries a long cost area over pages and loses none of it, with the PEO named again", async () => {
    const medical = Array.from({ length: 90 }, (_, i) => ({ plan: `Plan ${i + 1}`, tier: "family", monthly: 1000 + i }));
    const pdf = make({ chosen: [1], comparison: comparison({ columns: [{ quoteRequestId: 1, peoName: "Alder PEO", status: "quoted", quote: quote({ medical }) }] }) });
    const t = inflatedPdf(await blobBytes(pdf.blob));
    expect(pdf.pageCount).toBeGreaterThan(2);
    for (const m of medical) expect(t).toContain(`${m.plan},`);
    expect(t.split("(Alder PEO)").length).toBeGreaterThan(3);
  });

  it("puts every one of many quotes in, over more than one table", async () => {
    const columns = Array.from({ length: 9 }, (_, i) => ({ quoteRequestId: i + 1, peoName: `Market ${i + 1}`, status: "quoted", quote: quote({ id: i + 1 }) }));
    const t = await text({ chosen: columns.map((c) => c.quoteRequestId), comparison: comparison({ columns }) });
    for (const c of columns) expect(t).toContain(`(${c.peoName})`);
  });

  it("is named for the employer and the day", () => {
    expect(clientComparisonFilename("Reyes & Sons, Inc.", ON)).toBe("reyes-sons-inc-quote-comparison-2026-12-24.pdf");
  });
});
