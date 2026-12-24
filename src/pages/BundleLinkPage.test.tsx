// The page a PEO opens from the link in an advisor's send, /b/:token (slice 6.6b; ADR 0003; D-609). The edge function faked.
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AnswerRefused } from "@/data/linkAnswer";
import BundleLinkPage, { type BundleLinkApi } from "./BundleLinkPage";

const saved = vi.hoisted(() => [] as { name: string; size: number }[]);
vi.mock("@/lib/downloadFile", () => ({ downloadBlob: (blob: Blob, name: string) => saved.push({ name, size: blob.size }) }));

const TOKEN = "Abc123_-Abc123_-Abc123_-Abc123_-Abc123_-xyz";
const OPEN = {
  state: "open" as const,
  company_name: "Reyes Bakery LLC",
  file_id: "EAA-2026-0042",
  version: 3,
  peo: "Insperity",
  expires_at: "2026-12-16T15:00:00+00:00",
  files: [
    { n: 1, name: "EAA-2026-0042-packet-v3.pdf", what: "The packet, as certified, dates of birth masked" },
    { n: 2, name: "EAA-2026-0042-answers-v3.json", what: "The certified answers as JSON" },
  ],
  open_items: ["FEIN", "Workers' comp loss runs"],
};

function renderAt(api: BundleLinkApi, path = `/b/${TOKEN}`) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/b/:token" element={<BundleLinkPage api={api} />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("BundleLinkPage", () => {
  // Catches: a page that leaves out what ADR 0003 says it shows (the employer as certified, the File ID and version, the PEO, the day it stops
  // working, each file with its own download, the open items), or asks with anything but the token from the link.
  it("shows the employer, File ID and version, the PEO, the day it stops working, each file with its own Download, and the open items", async () => {
    const api: BundleLinkApi = { open: vi.fn(async () => OPEN), download: vi.fn() };
    renderAt(api);
    expect(await screen.findByRole("heading", { name: "Reyes Bakery LLC" })).toBeInTheDocument();
    expect(api.open).toHaveBeenCalledWith(TOKEN);
    expect(screen.getByText("File ID EAA-2026-0042, version 3, for Insperity")).toBeInTheDocument();
    expect(screen.getByText("This link stops working on December 16, 2026.")).toBeInTheDocument();
    expect(screen.getByText("EAA-2026-0042-packet-v3.pdf")).toBeInTheDocument();
    expect(screen.getByText("The certified answers as JSON")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Download/ })).toHaveLength(2);
    expect(screen.getByRole("list", { name: "Open items" })).toHaveTextContent("FEINWorkers' comp loss runs");
  });

  // Catches: an expired, revoked, unknown or malformed link that names the employer, says which of those it is, or shows a blank page.
  it("shows one page, naming no employer, when the link no longer works", async () => {
    const api: BundleLinkApi = { open: vi.fn(async () => null), download: vi.fn() };
    renderAt(api, "/b/not-a-token");
    expect(await screen.findByRole("heading", { name: "This link no longer works" })).toBeInTheDocument();
    expect(screen.getByText("Ask the person who sent it for a new one.")).toBeInTheDocument();
    expect(screen.queryByText(/Reyes/)).not.toBeInTheDocument();
  });

  // Catches: a Download that asks for the wrong file, saves it under another name, or fails silently when the link stopped working meanwhile.
  it("downloads one file by its number and saves it under its name; a link gone meanwhile says so", async () => {
    const download = vi.fn(async (_t: string, n: number) => (n === 2 ? new Blob(["{}"]) : null));
    renderAt({ open: vi.fn(async () => OPEN), download });
    await userEvent.click(await screen.findByRole("button", { name: "Download EAA-2026-0042-answers-v3.json" }));
    expect(download).toHaveBeenCalledWith(TOKEN, 2);
    expect(saved).toEqual([{ name: "EAA-2026-0042-answers-v3.json", size: 2 }]);
    await userEvent.click(screen.getByRole("button", { name: "Download EAA-2026-0042-packet-v3.pdf" }));
    expect(await screen.findByRole("heading", { name: "This link no longer works" })).toBeInTheDocument();
  });

  // Catches: a failure on our side shown as "This link no longer works", so a PEO holding a live link gives up on it.
  it("says to try again, not that the link is gone, when the page can't be loaded", async () => {
    renderAt({ open: vi.fn(async () => { throw new Error("500"); }), download: vi.fn() });
    expect(await screen.findByRole("heading", { name: "We couldn't load this page" })).toBeInTheDocument();
    expect(screen.queryByText("This link no longer works")).not.toBeInTheDocument();
  });
});

// R-1.1, R-1.2: the PEO answers where it reads.
describe("answering on the page", () => {
  const answering = (over: Partial<BundleLinkApi> = {}, open = {}) => {
    const answer = vi.fn(async (..._a: Parameters<NonNullable<BundleLinkApi["answer"]>>) => ({ blocked: 0 }) as { blocked: number } | null);
    renderAt({ open: vi.fn(async () => ({ ...OPEN, line: "peo", answers: true, ...open })), download: vi.fn(), answer, ...over });
    return answer;
  };
  const sendIt = () => userEvent.click(screen.getByRole("button", { name: "Send to the broker" }));

  // Catches: a form that takes what a PEO writes while receiving PEO mail is off, so the function refuses it after it was typed.
  it("offers no answer while answers are off, and no figures on a search that isn't for a PEO", async () => {
    answering({}, { answers: false });
    await screen.findByRole("heading", { name: "Reyes Bakery LLC" });
    expect(screen.queryByRole("button", { name: "Send to the broker" })).toBeNull();
  });
  it("asks for no figures on a search that isn't for a PEO", async () => {
    answering({}, { line: "workers_comp" });
    expect(await screen.findByLabelText("Message")).toBeInTheDocument();
    expect(screen.queryByLabelText("Fill in the quote's figures")).toBeNull();
  });

  it("sends a question with a file, says it arrived and which file was stopped", async () => {
    const answer = answering();
    answer.mockResolvedValueOnce({ blocked: 1 });
    await screen.findByLabelText("Message");
    await sendIt();
    expect(screen.getByRole("alert")).toHaveTextContent("Give the email address the broker can answer.");
    await userEvent.type(screen.getByLabelText("Your work email"), "rae@insperity.example");
    await sendIt();
    expect(screen.getByRole("alert")).toHaveTextContent("Write a question, attach a quote or fill in its figures.");
    expect(answer).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("Message"), "What is the renewal date?");
    const file = new File(["%PDF"], "quote.pdf", { type: "application/pdf" });
    await userEvent.upload(screen.getByLabelText("Attach files"), file);
    await sendIt();
    expect(await screen.findByRole("status")).toHaveTextContent("Your answer was sent");
    expect(screen.getByRole("status")).toHaveTextContent("The virus check stopped one file");
    expect(answer).toHaveBeenCalledWith(TOKEN, expect.objectContaining({ email: "rae@insperity.example", message: "What is the renewal date?", offer: null, files: [file] }));
  });

  // Catches: a retry recorded as a second answer, or what was typed lost with the failure.
  it("keeps what was typed after a refusal, says why, and sends again under the same id", async () => {
    const answer = answering();
    answer.mockRejectedValueOnce(new AnswerRefused("The files couldn't be checked for viruses just now. Try again in a minute."));
    await userEvent.type(await screen.findByLabelText("Your work email"), "rae@insperity.example");
    await userEvent.type(screen.getByLabelText("Message"), "Hello");
    await sendIt();
    expect(await screen.findByRole("alert")).toHaveTextContent("couldn't be checked for viruses");
    expect(screen.getByLabelText("Message")).toHaveValue("Hello");
    await sendIt();
    await screen.findByRole("status");
    expect(answer.mock.calls[1][1].id).toBe(answer.mock.calls[0][1].id);
  });

  // Catches: a correction made before trying again acknowledged as sent while the broker holds the first version (the database keeps the first answer under an id).
  it("sends an answer changed after a failure under an id of its own", async () => {
    const answer = answering();
    answer.mockRejectedValue(new Error("lost"));
    await userEvent.type(await screen.findByLabelText("Your work email"), "rae@insperity.example");
    await userEvent.type(screen.getByLabelText("Message"), "Hello");
    const attach = (text: string, lastModified: number) => userEvent.upload(screen.getByLabelText("Attach files"), new File([text], "quote.pdf", { type: "application/pdf", lastModified }));
    await attach("%PDF 95", 1);
    await sendIt();
    await screen.findByRole("alert");
    await attach("%PDF 90", 2);
    await sendIt();
    await screen.findByRole("alert");
    await userEvent.type(screen.getByLabelText("Message"), " again");
    await sendIt();
    await screen.findByRole("alert");
    await sendIt();
    const ids = answer.mock.calls.map(([, a]) => a.id);
    expect(new Set(ids.slice(0, 3)).size).toBe(3);
    expect(ids[3]).toBe(ids[2]);
  });

  // Catches: a figure the PEO left out sent as 0, or a half-filled line sent at all.
  it("sends the figures filled in, those left out as not quoted, and names a line with no number", async () => {
    const answer = answering();
    await userEvent.type(await screen.findByLabelText("Your work email"), "rae@insperity.example");
    await userEvent.click(screen.getByLabelText("Fill in the quote's figures"));
    await userEvent.selectOptions(screen.getByLabelText("Estimate or firm offer"), "estimate");
    await userEvent.type(screen.getByLabelText("Admin fee"), "95");
    await userEvent.selectOptions(screen.getByLabelText("Admin fee basis"), "per_employee_per_month");
    await userEvent.click(screen.getByRole("button", { name: "Add a one-off fee" }));
    await userEvent.type(screen.getByLabelText("One-off fee 1 name"), "Setup");
    await sendIt();
    expect(screen.getByRole("alert")).toHaveTextContent("One-off fee 1 has no amount");
    await userEvent.type(screen.getByLabelText("One-off fee 1 amount"), "500");
    await sendIt();
    await screen.findByRole("status");
    expect(answer.mock.calls[0][1].offer).toEqual({
      kind: "estimate", adminFee: 95, adminFeeBasis: "per_employee_per_month", expiresOn: null, startOn: null, oneOffFees: [{ name: "Setup", amount: 500 }], workersComp: null, unemployment: null, medical: null,
    });
  });

  it("shows the one gone page when the link stopped working meanwhile", async () => {
    const answer = answering();
    answer.mockResolvedValueOnce(null);
    await userEvent.type(await screen.findByLabelText("Your work email"), "rae@insperity.example");
    await userEvent.type(screen.getByLabelText("Message"), "Hello");
    await sendIt();
    expect(await screen.findByRole("heading", { name: "This link no longer works" })).toBeInTheDocument();
  });
});
