import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ComparedQuote, QuoteComparison } from "@/lib/quoteComparisonApi";

const h = vi.hoisted(() => ({ read: vi.fn(), build: vi.fn(), save: vi.fn(), record: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/clientComparisonApi", () => ({ clientComparisonKey: (id: string) => ["c", id], getFirmClientComparison: h.read }));
vi.mock("@/lib/clientComparisonPdf", () => ({ buildClientComparisonPdf: h.build }));
vi.mock("@/lib/downloadFile", () => ({ downloadBlob: h.save }));
vi.mock("@/lib/advisorApi", () => ({ recordActivity: h.record }));
const { ClientComparison } = await import("./ClientComparison");

const quote = (over: Partial<ComparedQuote> = {}) => ({ id: 1, kind: "firm_offer", expiresOn: "2099-01-01", ...over }) as ComparedQuote;
const comparison: QuoteComparison = {
  line: "peo", canAdd: true, basis: null,
  columns: [
    { quoteRequestId: 1, peoName: "Alder PEO", status: "quoted", quote: quote() },
    { quoteRequestId: 2, peoName: "Birch PEO", status: "quoted", quote: quote({ expiresOn: "2020-01-01" }) },
    { quoteRequestId: 3, peoName: "Cedar PEO", status: "declined", quote: quote() },
    { quoteRequestId: 4, peoName: "Dogwood PEO", status: "sent", quote: null },
  ],
  notes: [],
};
const draw = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ClientComparison firmId="f1" firmName="Acme Brokers" employer="Reyes Bakery" submissionId="s1" comparison={comparison} />
  </QueryClientProvider>,
);
beforeEach(() => {
  Object.values(h).forEach((f) => f.mockReset());
  h.build.mockReturnValue({ blob: new Blob(), filename: "x.pdf", pageCount: 1 });
});

describe("the client's copy", () => {
  // Catches: an outside firm offered it before counsel has answered.
  it("is not offered to a firm that may not make one, or when that can't be read", async () => {
    h.read.mockResolvedValue({ allowed: false, logo: null });
    const { unmount } = draw();
    await waitFor(() => expect(h.read).toHaveBeenCalled());
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    unmount();
    h.read.mockRejectedValue(new Error("no such function"));
    draw();
    await waitFor(() => expect(h.read).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("starts with the quotes that still stand, and downloads exactly the ones ticked", async () => {
    h.read.mockResolvedValue({ allowed: true, logo: "data:logo" });
    draw();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Make the client's copy" }));
    expect(screen.getByRole("checkbox", { name: /Alder/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Birch.*Expired/ })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Cedar.*Declined/ })).not.toBeChecked();
    expect(screen.queryByRole("checkbox", { name: /Dogwood/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: /Birch/ }));
    await user.click(screen.getByRole("button", { name: "Download PDF" }));
    await waitFor(() => expect(h.save).toHaveBeenCalledWith(expect.any(Blob), "x.pdf"));
    expect(h.build).toHaveBeenCalledWith({ comparison, chosen: [1, 2], firmName: "Acme Brokers", logo: "data:logo", employer: "Reyes Bakery" });
    expect(h.record).toHaveBeenCalledWith("document_downloaded", "submission", "s1");
  });

  it("downloads nothing with no quote ticked, and says when the PDF couldn't be made", async () => {
    h.read.mockResolvedValue({ allowed: true, logo: null });
    h.build.mockImplementation(() => { throw new Error("boom"); });
    draw();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Make the client's copy" }));
    await user.click(screen.getByRole("button", { name: "Download PDF" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("couldn't be made");
    expect(h.save).not.toHaveBeenCalled();
    expect(h.record).not.toHaveBeenCalled();
    await user.click(screen.getByRole("checkbox", { name: /Alder/ }));
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeDisabled();
  });
});
