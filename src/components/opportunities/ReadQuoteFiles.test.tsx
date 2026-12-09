import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Reading every PEO's quote files from the opportunity (ADR 0030): which files are offered for which PEO, one reading per PEO, and each PEO's quote recorded through the
// Record the quote form. The reading itself (merging, disagreements, files that are not quotes) is tested in read-quote-document.

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
const advisor = { readQuoteDocuments: vi.fn(), recordQuote: vi.fn(), attachQuoteDocument: vi.fn(), uploadQuoteDocument: vi.fn() };
vi.mock("@/lib/advisorApi", async () => ({ ...(await vi.importActual<object>("@/lib/advisorApi")), ...advisor }));

const { ReadQuoteFiles } = await import("./ReadQuoteFiles");

const request = (id: number, peo_name: string, status = "sent") => ({ id, peo_name, status, session_id: "s1" }) as never;
const message = (id: number, quote_request_id: number) => ({ id, quote_request_id }) as never;
const file = (id: number, message_id: number, file_name: string, status = "stored") => ({ id, message_id, file_name, status }) as never;

const detail = (over: Record<string, unknown> = {}) => ({
  quoteRequests: [request(7, "TriNet"), request(8, "Insperity"), request(9, "Justworks", "closed"), request(10, "Oasis")],
  quoteRequestMessages: [message(1, 7), message(2, 8), message(3, 9), message(4, 10)],
  quoteRequestMailAttachments: [
    file(61, 1, "trinet proposal.pdf"), file(62, 1, "trinet rates.pdf"),
    file(63, 2, "insperity quote.pdf"), file(64, 2, "infected.pdf", "blocked"),
    file(65, 3, "justworks quote.pdf"),
  ],
  ...over,
});

const proposed = (over: Record<string, unknown> = {}) => ({
  status: "proposed", message: null,
  draft: { adminFee: 85, adminFeeBasis: "per_employee_per_month", startOn: "2027-01-01" }, sources: { adminFee: "trinet proposal.pdf, Page 1", startOn: "trinet rates.pdf, Page 2" },
  conflicts: [], files: [{ attachmentId: 61, fileName: "trinet proposal.pdf", status: "extracted" }, { attachmentId: 62, fileName: "trinet rates.pdf", status: "extracted" }],
  ...over,
});

beforeEach(() => { for (const f of Object.values(advisor)) f.mockReset(); });
afterEach(cleanup);

const open = async (d = detail(), onRecorded = vi.fn()) => {
  render(<ReadQuoteFiles detail={d as never} onRecorded={onRecorded} />);
  await userEvent.click(screen.getByRole("button", { name: "Read quote files" }));
  return onRecorded;
};

describe("ReadQuoteFiles: which files", () => {
  // Catches: a closed PEO's files offered, a blocked file offered, or a PEO with nothing to read listed; or reading on opening (each file spends AI budget).
  it("offers each open PEO's stored files under its name, all ticked, and reads nothing until asked", async () => {
    await open();
    const trinet = screen.getByRole("group", { name: "TriNet's files" });
    expect(within(trinet).getAllByRole("checkbox").map((b) => b.closest("label")?.textContent)).toEqual(["trinet proposal.pdf", "trinet rates.pdf"]);
    const insperity = screen.getByRole("group", { name: "Insperity's files" });
    expect(within(insperity).getAllByRole("checkbox").map((b) => b.closest("label")?.textContent)).toEqual(["insperity quote.pdf"]);
    expect(screen.queryByRole("group", { name: "Justworks's files" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Oasis's files" })).toBeNull();
    for (const b of screen.getAllByRole("checkbox")) expect(b).toBeChecked();
    expect(advisor.readQuoteDocuments).not.toHaveBeenCalled();
  });

  // Catches: offering the button where there is nothing to read (a dead control).
  it("is not offered when no open PEO has a stored file", () => {
    render(<ReadQuoteFiles detail={detail({ quoteRequestMailAttachments: [file(64, 2, "infected.pdf", "blocked"), file(65, 3, "justworks quote.pdf")] }) as never} onRecorded={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Read quote files" })).toBeNull();
  });
});

describe("ReadQuoteFiles: reading", () => {
  // Catches: one PEO's files read with another's (their figures merged into the wrong quote), or a PEO left unticked still read.
  it("reads each PEO's ticked files as its own quote, one PEO at a time, and skips a PEO with none ticked", async () => {
    await open();
    await userEvent.click(within(screen.getByRole("group", { name: "Insperity's files" })).getByRole("checkbox"));
    advisor.readQuoteDocuments.mockResolvedValue(proposed());
    await userEvent.click(screen.getByRole("button", { name: "Read the ticked files" }));
    await waitFor(() => expect(advisor.readQuoteDocuments).toHaveBeenCalledTimes(1));
    expect(advisor.readQuoteDocuments).toHaveBeenCalledWith(7, [61, 62]);
  });

  // Catches: each PEO's outcome not said, a disagreement or a left-out file hidden, or one PEO's refusal stopping the others.
  it("says what was read for each PEO, what its files disagree on and leave out, and a refusal in its own words without stopping the others", async () => {
    await open();
    const { AdvisorApiError } = await import("@/lib/advisorApi");
    advisor.readQuoteDocuments.mockImplementation(async (id: number) => {
      if (id === 8) throw new AdvisorApiError("Today's document reading is used up. Try again tomorrow.");
      return proposed({
        conflicts: [{ figure: "expiresOn", line: null, values: [{ value: { expiresOn: "2027-01-31" }, source: "trinet proposal.pdf, Page 1" }, { value: { expiresOn: "2027-02-28" }, source: "trinet rates.pdf, Page 1" }] }],
        files: [{ attachmentId: 61, fileName: "trinet proposal.pdf", status: "extracted" }, { attachmentId: 62, fileName: "trinet rates.pdf", status: "another_peo", peoNamed: "Insperity" }],
      });
    });
    await userEvent.click(screen.getByRole("button", { name: "Read the ticked files" }));
    const trinet = await screen.findByRole("region", { name: "TriNet" });
    expect(trinet).toHaveTextContent("2 figures read");
    expect(trinet).toHaveTextContent("Expires on: Jan 31, 2027 (trinet proposal.pdf, Page 1) or Feb 28, 2027 (trinet rates.pdf, Page 1)");
    expect(trinet).toHaveTextContent("trinet rates.pdf: it is a quote from Insperity");
    expect(within(trinet).getByRole("button", { name: "Record TriNet's quote" })).toBeInTheDocument();
    const insperity = screen.getByRole("region", { name: "Insperity" });
    expect(insperity).toHaveTextContent("Today's document reading is used up. Try again tomorrow.");
    expect(within(insperity).queryByRole("button", { name: /Record/ })).toBeNull();
  });

  // Catches: a reading that found nothing offered as a quote to record.
  it("says when nothing could be read from a PEO's files and offers nothing to record", async () => {
    await open();
    advisor.readQuoteDocuments.mockResolvedValue(proposed({ status: "nothing_found", draft: {}, sources: {}, files: [] }));
    await userEvent.click(screen.getByRole("button", { name: "Read the ticked files" }));
    const trinet = await screen.findByRole("region", { name: "TriNet" });
    expect(trinet).toHaveTextContent("Nothing could be read from these files.");
    expect(within(trinet).queryByRole("button", { name: /Record/ })).toBeNull();
  });
});

describe("ReadQuoteFiles: recording", () => {
  // Catches: a reading recorded without the broker's check, or recorded on the wrong quote request, or the page not refreshed after.
  it("opens the Record the quote form for that PEO filled with what was read, and records only on save", async () => {
    const onRecorded = await open();
    advisor.readQuoteDocuments.mockImplementation(async (id: number) => (id === 7 ? proposed() : proposed({ status: "nothing_found", draft: {}, sources: {}, files: [] })));
    advisor.recordQuote.mockResolvedValue({ id: 30 });
    advisor.attachQuoteDocument.mockResolvedValue({});
    await userEvent.click(screen.getByRole("button", { name: "Read the ticked files" }));
    await userEvent.click(await screen.findByRole("button", { name: "Record TriNet's quote" }));
    const form = screen.getByRole("form", { name: "Record the quote from TriNet" });
    expect(within(form).getByLabelText("Admin fee")).toHaveValue(85);
    expect(within(form).getByLabelText("Admin fee")).toHaveAccessibleDescription("Suggested, from trinet proposal.pdf, Page 1");
    expect(advisor.recordQuote).not.toHaveBeenCalled();
    await userEvent.selectOptions(within(form).getByLabelText("Estimate or firm offer"), "estimate");
    await userEvent.click(within(form).getByRole("button", { name: "Save the quote" }));
    await waitFor(() => expect(advisor.recordQuote).toHaveBeenCalledWith(7, expect.objectContaining({ kind: "estimate", adminFee: 85, startOn: "2027-01-01" })));
    await waitFor(() => expect(advisor.attachQuoteDocument).toHaveBeenCalledWith(30, 61));
    expect(onRecorded).toHaveBeenCalled();
    expect(await screen.findByRole("region", { name: "TriNet" })).toHaveTextContent("Recorded");
  });
});
