import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PortalHome } from "@/lib/peoPortalApi";

const auth = vi.hoisted(() => ({ user: null as { id: string; email: string } | null, isAnonymous: false }));
const api = vi.hoisted(() => ({ loadPortalHome: vi.fn(), joinPortal: vi.fn(), openPortalSubmission: vi.fn(), downloadPortalFile: vi.fn() }));
const downloadBlob = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ ...auth, loading: false, signOut: vi.fn(), requestSignInCode: vi.fn(), verifySignInCode: vi.fn() }) }));
vi.mock("@/lib/peoPortalApi", () => api);
vi.mock("@/lib/downloadFile", () => ({ downloadBlob }));
import PeoPortalPage from "./PeoPortalPage";

const home = (over: Partial<PortalHome> = {}): PortalHome => ({ terms_version: "v", invitations: [], submissions: [], ...over });
const REYES = { quote_request_id: 11, company_name: "Reyes Bakery", file_id: "EAA-2026-0042", version: 2, peo_name: "Insperity", firm_name: "Acme Brokers", sent_on: "2026-12-20" };
const show = (at = "/portal") => render(<MemoryRouter initialEntries={[at]}><PeoPortalPage /></MemoryRouter>);

beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(auth, { user: { id: "u1", email: "dana@peo.test" }, isAnonymous: false });
  api.loadPortalHome.mockResolvedValue(home());
});

describe("the PEO portal", () => {
  // Catches: a guest session (an intake begun in this browser) taken for an underwriter's sign-in.
  it.each([["nobody", null, false], ["a guest", { id: "g", email: "" }, true]])("asks %s to sign in with a code", (_who, user, isAnonymous) => {
    Object.assign(auth, { user, isAnonymous });
    show();
    expect(screen.getByLabelText("The email address you were invited at")).toBeInTheDocument();
    expect(api.loadPortalHome).not.toHaveBeenCalled();
  });

  it("shows the terms first, and the submissions once they agree", async () => {
    api.loadPortalHome.mockResolvedValueOnce(home({ invitations: [{ firm_name: "Acme Brokers", peo_name: "Insperity" }] })).mockResolvedValue(home({ submissions: [REYES] }));
    api.joinPortal.mockResolvedValue(undefined);
    show();
    fireEvent.click(await screen.findByRole("button", { name: "I agree" }));
    expect(await screen.findByText("Reyes Bakery")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "I agree" })).toBeNull();
  });

  it("says when the terms are out of date, and lets them try again", async () => {
    api.loadPortalHome.mockResolvedValue(home({ invitations: [{ firm_name: "Acme Brokers", peo_name: "Insperity" }] }));
    api.joinPortal.mockRejectedValue(new Error("These terms are out of date."));
    show();
    fireEvent.click(await screen.findByRole("button", { name: "I agree" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("These terms are out of date.");
    expect(screen.getByRole("button", { name: "I agree" })).toBeEnabled();
  });

  // Catches: opening a submission (which is logged) for merely listing it; a download that names the wrong file.
  it("opens a submission only when asked, and downloads its files", async () => {
    api.loadPortalHome.mockResolvedValue(home({ submissions: [REYES] }));
    api.openPortalSubmission.mockResolvedValue({ ...REYES, files: [{ n: 1, name: "packet.pdf", what: "The packet" }, { n: 2, name: "census.xlsx", what: "The census" }], open_items: ["Loss runs"] });
    const bytes = new Blob(["x"]);
    api.downloadPortalFile.mockResolvedValue(bytes);
    show();
    const open = await screen.findByRole("button", { name: "Open Reyes Bakery" });
    expect(api.openPortalSubmission).not.toHaveBeenCalled();
    fireEvent.click(open);
    fireEvent.click(await screen.findByRole("button", { name: "Download census.xlsx" }));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledWith(bytes, "census.xlsx"));
    expect(api.downloadPortalFile).toHaveBeenCalledWith(11, 2);
    expect(screen.getByText("Loss runs")).toBeInTheDocument();
  });

  it("says when a submission is no longer open to them", async () => {
    api.openPortalSubmission.mockRejectedValue(new Error("This submission isn't open to you."));
    show("/portal?submission=11");
    expect(await screen.findByRole("alert")).toHaveTextContent("This submission isn't open to you.");
  });

  it("says when nothing is open, which is also what it says while the portal is off", async () => {
    show();
    expect(await screen.findByText(/Nothing is open to you now/)).toBeInTheDocument();
  });
});
